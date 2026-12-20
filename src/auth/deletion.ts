// auth/deletion.ts — 회원 탈퇴(DELETE /v1/auth/me) 상태 영속화·204 유실 복구·로컬 전체 정리 오케스트레이션.
// 1) 확인한 userId + session epoch 를 전 구간에 바인딩해 다른 계정 삭제/세션 덮어쓰기를 방지한다.
// 2) 요청 전 pending 상태를 저장해, 네트워크 오류로 204 응답이 유실된 뒤 401/invalid_refresh_token 이
//    나거나 앱이 재시작돼도 로컬 전체 정리를 빠짐없이 완결한다.
// 3) SecureStore·DB·활동 이벤트·AI 동의·스캔 임시 파일 중 하나라도 삭제에 실패하면 cleanup 상태로 남겨
//    다음 실행 시 자동으로 재시도한다.
import { storage } from '../data/storage';
import { db } from '../data/db';
import { clearEvents } from '../analytics/events';
import { clearAiConsent } from '../legal/aiConsent';
import { AuthError } from './errors';
import type { AuthErrorCode } from './errors';
import {
  clearSession,
  deleteAccountSession,
  getSession,
  getSessionEpoch,
  getSessionSnapshot,
  loadMe,
  restoreSession,
} from './session';
import type { DeleteAccountTarget } from './session';
import { clearStoredSessionStrict, loadStoredSession } from './storage';
import { clearTrackedTempFiles, deleteTempFiles, getTrackedTempFiles } from './tempFiles';

const PENDING_DELETION_KEY = 'bu:pending-account-deletion:v1';

// 서버에서 계정이 삭제된 뒤 후속 요청/복구 시 돌아오는 인증 무효 코드들
const CONFIRMS_DELETED_CODES: AuthErrorCode[] = [
  'invalid_access_token',
  'invalid_refresh_token',
  'missing_access_token',
  'user_unavailable',
];

export interface PendingDeletionRecord {
  userId: string;
  accountId: string;
  stage: 'requesting' | 'cleanup';
  hadUncertainDeleteAttempt: boolean;
  fileUris: string[];
  startedAt: number;
}

export interface AccountCleanupResult {
  complete: boolean;
  clearedActiveSession: boolean;
  error: unknown;
}

export interface RunAccountDeletionResult {
  deletedUserId: string;
  clearedActiveSession: boolean;
  cleanupComplete: boolean;
}

export type PendingDeletionRecoveryResult =
  | { status: 'none' }
  | { status: 'cleaned'; userId: string; cleanupComplete: boolean }
  | { status: 'cleaned_other'; userId: string; cleanupComplete: boolean }
  | { status: 'still_active'; userId: string }
  | { status: 'deferred'; userId: string };

export async function loadPendingDeletion(): Promise<PendingDeletionRecord | null> {
  try {
    const raw = await storage.getItem(PENDING_DELETION_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<PendingDeletionRecord> | null;
    if (!p || typeof p.userId !== 'string' || !p.userId || typeof p.accountId !== 'string' || !p.accountId) return null;
    if (p.stage !== 'requesting' && p.stage !== 'cleanup') return null;
    return {
      userId: p.userId,
      accountId: p.accountId,
      stage: p.stage,
      hadUncertainDeleteAttempt: p.hadUncertainDeleteAttempt === true,
      fileUris: Array.isArray(p.fileUris) ? p.fileUris.filter((u): u is string => typeof u === 'string') : [],
      startedAt: typeof p.startedAt === 'number' ? p.startedAt : 0,
    };
  } catch {
    return null;
  }
}

async function savePendingDeletion(record: PendingDeletionRecord): Promise<void> {
  try {
    await storage.setItem(PENDING_DELETION_KEY, JSON.stringify(record));
  } catch {
    /* 저장소 장애 시에도 진행 중인 탈퇴/정리를 막지 않는다 */
  }
}

export async function clearPendingDeletion(): Promise<void> {
  try {
    await storage.removeItem(PENDING_DELETION_KEY);
  } catch {
    /* noop */
  }
}

const mergeUris = (...lists: Array<string[] | undefined>): string[] => {
  const out = new Set<string>();
  for (const list of lists) {
    if (!list) continue;
    for (const u of list) if (typeof u === 'string' && u.trim()) out.add(u.trim());
  }
  return [...out];
};

// 탈퇴 실패 오류에 따라 화면에 보여 줄 후속 액션(503=재시도, 500 설정 오류=고객센터 문의, 그 외=안내만).
export type DeleteAccountErrorAction = 'retry' | 'support' | 'none';

export function deleteAccountErrorAction(e: unknown): DeleteAccountErrorAction {
  if (!(e instanceof AuthError)) return 'none';
  if (e.code === 'provider_revoke_failed') return 'retry';
  if (e.code === 'provider_revoke_misconfigured') return 'support';
  return 'none';
}

// 강제 로그아웃 핸들러와 재시도 경로가 동시에 cleanup 을 실행해도 충돌하지 않도록 직렬화한다.
let cleanupInFlight: Promise<AccountCleanupResult> | null = null;

// 탈퇴가 서버에서 확정된 뒤 기기의 모든 관련 데이터를 엄격하게 정리한다.
// 어느 한 단계라도 실패하면 stage='cleanup' 을 유지해 다음 앱 실행 때 재시도한다.
export async function finalizeAccountCleanup(
  record: PendingDeletionRecord,
  opts?: { targetEpoch?: number },
): Promise<AccountCleanupResult> {
  if (cleanupInFlight) return cleanupInFlight;
  const run = (async (): Promise<AccountCleanupResult> => {
    const errors: unknown[] = [];
    let clearedActiveSession = false;

    // 1) 인증 토큰(SecureStore) — 삭제 대상 계정의 세션일 때만 지운다(다른 계정으로 전환됐으면 건드리지 않음)
    try {
      const active = getSession();
      if (active && active.user.id === record.userId) {
        if (opts?.targetEpoch === undefined || getSessionEpoch() === opts.targetEpoch) {
          clearedActiveSession = await clearSession({
            strict: true,
            expectedUserId: record.userId,
            expectedEpoch: opts?.targetEpoch,
          });
        }
      } else if (!active) {
        const stored = await loadStoredSession();
        if (stored && stored.user.id === record.userId) {
          await clearStoredSessionStrict();
        }
      }
    } catch (e) {
      errors.push(e);
    }

    // 2) 로컬 DB(프로필·시음 기록·동기화 큐·추천 피드백)
    try {
      await db.clearAccountData(record.accountId);
    } catch (e) {
      errors.push(e);
    }

    // 3) 활동 이벤트 저장소
    try {
      await clearEvents({ strict: true });
    } catch (e) {
      errors.push(e);
    }

    // 4) 외부 AI 전송 동의 상태
    try {
      await clearAiConsent({ strict: true });
    } catch (e) {
      errors.push(e);
    }

    // 5) 앱이 만든 임시 파일(촬영·선택 사진)
    const urisToDelete = mergeUris(record.fileUris, getTrackedTempFiles());
    const fileOut = await deleteTempFiles(urisToDelete);
    if (fileOut.firstError) errors.push(fileOut.firstError);

    if (errors.length === 0 && fileOut.failedUris.length === 0) {
      clearTrackedTempFiles(urisToDelete);
      await clearPendingDeletion();
      return { complete: true, clearedActiveSession, error: null };
    }

    // 하나라도 실패하면 cleanup 미완료 상태를 남겨 다음 실행에서 마저 정리한다.
    await savePendingDeletion({
      ...record,
      stage: 'cleanup',
      hadUncertainDeleteAttempt: true,
      fileUris: fileOut.failedUris,
    });
    return { complete: false, clearedActiveSession, error: errors[0] ?? fileOut.firstError };
  })();
  cleanupInFlight = run;
  const release = () => { if (cleanupInFlight === run) cleanupInFlight = null; };
  run.then(release, release);
  return run;
}

// 사용자가 탈퇴를 확인했을 때 실행하는 전체 탈퇴 파이프라인.
export async function runAccountDeletion(
  target?: DeleteAccountTarget,
  opts?: { accountId?: string; extraFileUris?: string[] },
): Promise<RunAccountDeletionResult> {
  const snap = getSessionSnapshot();
  if (!snap) throw new AuthError('missing_access_token', 'no session');

  const targetUserId = target?.userId ?? snap.userId;
  const targetEpoch = target?.epoch ?? snap.epoch;
  if (snap.userId !== targetUserId || snap.epoch !== targetEpoch) {
    throw new AuthError('session_changed', 'session changed before account deletion');
  }

  const targetAccountId = opts?.accountId || targetUserId;
  const existing = await loadPendingDeletion();
  const samePending = existing && existing.userId === targetUserId ? existing : null;
  const priorUncertain = !!samePending && (samePending.stage === 'cleanup' || samePending.hadUncertainDeleteAttempt);
  const fileUris = mergeUris(samePending?.fileUris, getTrackedTempFiles(), opts?.extraFileUris);

  // 이전 시도의 서버 삭제가 이미 확정된 상태(cleanup)였다면 서버 재호출 없이 로컬 정리만 마저 수행한다.
  if (samePending && samePending.stage === 'cleanup') {
    const clean = await finalizeAccountCleanup({ ...samePending, fileUris }, { targetEpoch });
    return {
      deletedUserId: targetUserId,
      clearedActiveSession: clean.clearedActiveSession,
      cleanupComplete: clean.complete,
    };
  }

  const pending: PendingDeletionRecord = {
    userId: targetUserId,
    accountId: targetAccountId,
    stage: 'requesting',
    hadUncertainDeleteAttempt: priorUncertain,
    fileUris,
    startedAt: samePending?.startedAt ?? Date.now(),
  };
  await savePendingDeletion(pending);

  try {
    await deleteAccountSession({ userId: targetUserId, epoch: targetEpoch }, { skipLocalClear: true });
  } catch (e) {
    const code: AuthErrorCode = e instanceof AuthError ? e.code : 'unknown';

    if (code === 'session_changed') {
      if (!priorUncertain) await clearPendingDeletion();
      throw e;
    }

    if (code === 'network_error') {
      // 서버가 204 를 보냈지만 응답이 유실됐을 수 있다 — 다음 재시도나 앱 재시작에서 판별하도록 유지한다.
      await savePendingDeletion({ ...pending, stage: 'requesting', hadUncertainDeleteAttempt: true });
      throw e;
    }

    // 이전 시도에서 네트워크 오류가 났고, 이번 재시도에서 401/invalid_refresh_token/user_unavailable 이면
    // 서버에서 이미 탈퇴 처리돼 토큰이 폐기된 상태이므로 로컬 전체 정리를 완료한다.
    if (priorUncertain && CONFIRMS_DELETED_CODES.includes(code)) {
      const cleanupRec: PendingDeletionRecord = { ...pending, stage: 'cleanup', hadUncertainDeleteAttempt: true };
      await savePendingDeletion(cleanupRec);
      const clean = await finalizeAccountCleanup(cleanupRec);
      return {
        deletedUserId: targetUserId,
        clearedActiveSession: true,
        cleanupComplete: clean.complete,
      };
    }

    // 503 provider_revoke_failed 등 서버가 명시적으로 삭제를 거부한 경우 — pending 해제, 세션 유지
    if (!priorUncertain) await clearPendingDeletion();
    throw e;
  }

  // 서버 204 확정 → cleanup 단계로 전이 후 로컬 전체 정리
  const cleanupRec: PendingDeletionRecord = { ...pending, stage: 'cleanup', hadUncertainDeleteAttempt: true };
  await savePendingDeletion(cleanupRec);
  const clean = await finalizeAccountCleanup(cleanupRec, { targetEpoch });
  return {
    deletedUserId: targetUserId,
    clearedActiveSession: clean.clearedActiveSession,
    cleanupComplete: clean.complete,
  };
}

// 강제 로그아웃(401 invalid_refresh_token / 403 user_unavailable)이 발생했을 때,
// 진행 중이던 탈퇴(pending)가 있으면 단순 프로필 삭제가 아니라 로컬 전체 정리를 완결한다.
export async function handleForcedLogoutDuringPendingDeletion(userId?: string): Promise<boolean> {
  const pending = await loadPendingDeletion();
  if (!pending) return false;
  if (userId && pending.userId !== userId) return false;
  if (pending.stage !== 'cleanup' && !pending.hadUncertainDeleteAttempt) return false;

  const cleanupRec: PendingDeletionRecord = { ...pending, stage: 'cleanup', hadUncertainDeleteAttempt: true };
  await savePendingDeletion(cleanupRec);
  await finalizeAccountCleanup(cleanupRec);
  return true;
}

// 앱 시작 시 미완료된 탈퇴(204 유실 또는 저장소 삭제 실패)를 이어서 처리한다.
export async function recoverPendingDeletion(): Promise<PendingDeletionRecoveryResult> {
  const pending = await loadPendingDeletion();
  if (!pending) return { status: 'none' };

  if (pending.stage === 'cleanup') {
    const stored = await loadStoredSession();
    const otherUser = !!stored && stored.user.id !== pending.userId;
    const clean = await finalizeAccountCleanup(pending);
    return { status: otherUser ? 'cleaned_other' : 'cleaned', userId: pending.userId, cleanupComplete: clean.complete };
  }

  // stage === 'requesting' (이전 요청이 네트워크 오류나 강제 종료로 결과가 불확실한 상태)
  const stored = await loadStoredSession();
  if (!stored) {
    // 세션이 이미 사라졌으면(강제 로그아웃 등) 남은 로컬 데이터를 모두 정리한다.
    const cleanupRec: PendingDeletionRecord = { ...pending, stage: 'cleanup', hadUncertainDeleteAttempt: true };
    await savePendingDeletion(cleanupRec);
    const clean = await finalizeAccountCleanup(cleanupRec);
    return { status: 'cleaned', userId: pending.userId, cleanupComplete: clean.complete };
  }

  if (stored.user.id !== pending.userId) {
    // 이미 다른 계정이 로그인된 상태 — 새 계정의 세션·프로필은 보존하고 이전 탈퇴 계정의 데이터만 정리한다.
    const cleanupRec: PendingDeletionRecord = { ...pending, stage: 'cleanup', hadUncertainDeleteAttempt: true };
    await savePendingDeletion(cleanupRec);
    const clean = await finalizeAccountCleanup(cleanupRec);
    return { status: 'cleaned_other', userId: pending.userId, cleanupComplete: clean.complete };
  }

  // 같은 계정의 세션이 남아 있으면 /v1/auth/me 로 서버 생존 여부를 확인한다.
  await restoreSession();
  try {
    await loadMe();
    // 서버에 계정이 살아 있음 → 이전 DELETE 가 서버에 반영되지 않았으므로 pending 만 해제하고 정상 세션 유지
    await clearPendingDeletion();
    return { status: 'still_active', userId: pending.userId };
  } catch (e) {
    const code: AuthErrorCode = e instanceof AuthError ? e.code : 'unknown';
    if (CONFIRMS_DELETED_CODES.includes(code)) {
      const cleanupRec: PendingDeletionRecord = { ...pending, stage: 'cleanup', hadUncertainDeleteAttempt: true };
      await savePendingDeletion(cleanupRec);
      const clean = await finalizeAccountCleanup(cleanupRec);
      return { status: 'cleaned', userId: pending.userId, cleanupComplete: clean.complete };
    }
    // 오프라인/5xx 등 판별 불가 — 다음 실행에서 다시 확인하도록 pending 유지
    return { status: 'deferred', userId: pending.userId };
  }
}
