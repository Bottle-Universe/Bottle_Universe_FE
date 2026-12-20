// auth/deletion.ts — 회원 탈퇴(DELETE /v1/auth/me) 상태 영속화·정확히 204 기반 로컬 정리 오케스트레이션.
// 원칙:
// 1) 확인한 userId + session epoch 를 전 구간에 바인딩한다.
// 2) 탈퇴 진행 상태 저장에 실패하면 DELETE 를 보내지 않고 storage_error 를 반환한다.
// 3) 로컬 전체 정리는 서버가 정확히 HTTP 204 를 돌려줬을 때(또는 이미 204 가 확정된 cleanup 미완료 재시도)만 실행한다.
//    401/403 등 인증 오류나 네트워크 오류는 절대 "삭제 완료"로 추정하지 않고 로컬 데이터를 보존한다.
// 4) 늦게 도착한 204 는 해당 계정 소유 데이터만 정리하며, 이미 다른 계정으로 전환된 경우
//    새 계정의 세션·화면·공용 자원(활동 이벤트 등)을 절대 건드리지 않는다.
import { storage } from '../data/storage';
import { db } from '../data/db';
import { clearEvents } from '../analytics/events';
import { clearAiConsent } from '../legal/aiConsent';
import { AuthError } from './errors';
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
import { deleteTempFilesForAccount } from './tempFiles';

const PENDING_DELETION_KEY = 'bu:pending-account-deletion:v1';

export interface PendingDeletionRecord {
  userId: string;
  accountId: string;
  // unconfirmed: DELETE 요청을 시작했으나 204 를 아직 확인하지 못함(로컬 데이터 보존)
  // cleanup: 서버 204 확정 후 로컬 정리 진행 중(일부 저장소 삭제 실패 시 다음 실행에서 재시도)
  stage: 'unconfirmed' | 'cleanup';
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
  | { status: 'unconfirmed'; userId: string };

export type DeleteAccountErrorAction = 'retry' | 'support' | 'unconfirmed' | 'none';

export function deleteAccountErrorAction(e: unknown): DeleteAccountErrorAction {
  if (!(e instanceof AuthError)) return 'none';
  if (e.code === 'provider_revoke_failed') return 'retry';
  if (e.code === 'provider_revoke_misconfigured') return 'support';
  if (e.code === 'deletion_unconfirmed') return 'unconfirmed';
  return 'none';
}

export async function loadPendingDeletion(): Promise<PendingDeletionRecord | null> {
  try {
    const raw = await storage.getItem(PENDING_DELETION_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<PendingDeletionRecord> | null;
    if (!p || typeof p.userId !== 'string' || !p.userId || typeof p.accountId !== 'string' || !p.accountId) return null;
    if (p.stage !== 'unconfirmed' && p.stage !== 'cleanup') return null;
    return {
      userId: p.userId,
      accountId: p.accountId,
      stage: p.stage,
      startedAt: typeof p.startedAt === 'number' ? p.startedAt : 0,
    };
  } catch {
    return null;
  }
}

async function savePendingDeletionStrict(record: PendingDeletionRecord): Promise<void> {
  await storage.setItem(PENDING_DELETION_KEY, JSON.stringify(record));
}

export async function clearPendingDeletion(): Promise<void> {
  try {
    await storage.removeItem(PENDING_DELETION_KEY);
  } catch {
    /* noop */
  }
}

// 같은 계정으로 다시 로그인되거나 /v1/auth/me 가 성공하면 서버 계정이 살아 있으므로 unconfirmed 상태를 해제한다.
export async function clearUnconfirmedDeletionForUser(userId: string): Promise<boolean> {
  const pending = await loadPendingDeletion();
  if (!pending || pending.stage !== 'unconfirmed' || pending.userId !== userId) return false;
  await clearPendingDeletion();
  return true;
}

// 동시 cleanup 호출이 충돌하지 않도록 직렬화한다.
let cleanupInFlight: Promise<AccountCleanupResult> | null = null;

// 서버 204 확정(또는 사용자가 직접 기기 데이터 삭제를 선택한 경우) 뒤 해당 계정 데이터를 엄격하게 정리한다.
// 현재 세션이 다른 계정으로 전환된 상태라면 해당 삭제 계정의 소유 데이터(DB·AI 동의·임시 파일)만 지우고,
// 다른 계정의 세션·화면·공용 자원(활동 이벤트)은 건드리지 않는다.
export async function finalizeAccountCleanup(
  record: PendingDeletionRecord,
  opts?: { targetEpoch?: number; extraFileUris?: string[] },
): Promise<AccountCleanupResult> {
  if (cleanupInFlight) return cleanupInFlight;
  const run = (async (): Promise<AccountCleanupResult> => {
    const errors: unknown[] = [];
    let clearedActiveSession = false;

    const isStillTargetSession = (): boolean => {
      const cur = getSession();
      if (!cur || cur.user.id !== record.userId) return false;
      if (opts?.targetEpoch !== undefined && getSessionEpoch() !== opts.targetEpoch) return false;
      return true;
    };
    const isOtherUserNow = async (): Promise<boolean> => {
      const cur = getSession();
      if (cur) return cur.user.id !== record.userId || (opts?.targetEpoch !== undefined && getSessionEpoch() !== opts.targetEpoch);
      const s = await loadStoredSession();
      return !!s && s.user.id !== record.userId;
    };

    // 1) 인증 토큰(SecureStore) — 지우기 직전 활성 세션을 확인해 삭제 대상 계정일 때만 삭제한다.
    try {
      if (isStillTargetSession()) {
        clearedActiveSession = await clearSession({
          strict: true,
          expectedUserId: record.userId,
          expectedEpoch: opts?.targetEpoch,
        });
      } else if (!getSession()) {
        const stored = await loadStoredSession();
        if (stored && stored.user.id === record.userId) {
          await clearStoredSessionStrict();
        }
      }
    } catch (e) {
      errors.push(e);
    }

    // 2) 삭제 대상 계정의 로컬 DB(타 계정 프로필은 건드리지 않음)
    try {
      await db.clearAccountData(record.accountId);
    } catch (e) {
      errors.push(e);
    }

    // 3) 삭제 대상 계정의 AI 동의 상태(사용자별 키)
    try {
      await clearAiConsent(record.userId, { strict: true });
    } catch (e) {
      errors.push(e);
    }

    // 4) 삭제 대상 계정 소유의 임시 파일(계정별 영속 목록)
    const otherBeforeFiles = await isOtherUserNow();
    const fileOut = await deleteTempFilesForAccount(record.accountId, otherBeforeFiles ? [] : (opts?.extraFileUris ?? []));
    if (fileOut.firstError) errors.push(fileOut.firstError);

    // 5) 공용 활동 이벤트 저장소 — 지우기 직전에 활성/저장 세션을 다시 확인해 다른 계정이 로그인했으면 건너뛴다.
    const otherBeforeEvents = await isOtherUserNow();
    if (!otherBeforeEvents) {
      try {
        await clearEvents({ strict: true });
      } catch (e) {
        errors.push(e);
      }
    }

    // 정리 도중 다른 계정이 새로 로그인했다면 호출부가 새 계정의 화면을 초기화하지 않도록 false 를 돌려준다.
    const otherAtEnd = await isOtherUserNow();
    const finalClearedActive = clearedActiveSession && !otherAtEnd && !getSession();

    if (errors.length === 0 && fileOut.failedUris.length === 0) {
      await clearPendingDeletion();
      return { complete: true, clearedActiveSession: finalClearedActive, error: null };
    }

    // 하나라도 실패하면 cleanup 미완료 상태를 남겨 다음 실행에서 마저 정리한다.
    try {
      await savePendingDeletionStrict({ ...record, stage: 'cleanup' });
    } catch {
      /* noop */
    }
    return { complete: false, clearedActiveSession: finalClearedActive, error: errors[0] ?? fileOut.firstError };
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

  // 이전 204 확정 후 로컬 정리만 미완료였던 경우 서버 재호출 없이 마저 정리한다.
  if (existing && existing.userId === targetUserId && existing.stage === 'cleanup') {
    const clean = await finalizeAccountCleanup(existing, { targetEpoch, extraFileUris: opts?.extraFileUris });
    return {
      deletedUserId: targetUserId,
      clearedActiveSession: clean.clearedActiveSession,
      cleanupComplete: clean.complete,
    };
  }

  // 탈퇴 진행 상태 저장이 실패하면 DELETE 를 보내지 않고 오류로 중단한다.
  const pending: PendingDeletionRecord = {
    userId: targetUserId,
    accountId: targetAccountId,
    stage: 'unconfirmed',
    startedAt: Date.now(),
  };
  try {
    await savePendingDeletionStrict(pending);
  } catch (e) {
    throw new AuthError('storage_error', (e as Error)?.message || 'failed to persist pending deletion');
  }

  try {
    await deleteAccountSession({ userId: targetUserId, epoch: targetEpoch }, { skipLocalClear: true });
  } catch (e) {
    const code = e instanceof AuthError ? e.code : 'unknown';

    if (code === 'network_error') {
      // 응답을 확인하지 못함 — 로컬 데이터는 그대로 보존하고 재로그인 확인을 안내한다.
      throw new AuthError('deletion_unconfirmed', (e as Error)?.message || 'delete response unconfirmed');
    }

    // 401/403/500/503/session_changed 등 비-204 응답 — 절대 삭제 완료로 추정하지 않고 pending 해제 후 오류 전파
    await clearPendingDeletion();
    throw e;
  }

  // 정확히 HTTP 204 를 수신한 경우에만 cleanup 으로 전이해 로컬 전체 정리 실행
  const cleanupRec: PendingDeletionRecord = { ...pending, stage: 'cleanup' };
  try {
    await savePendingDeletionStrict(cleanupRec);
  } catch {
    /* 서버 204 는 이미 확정됐으므로 정리를 시도한다 */
  }
  const clean = await finalizeAccountCleanup(cleanupRec, { targetEpoch, extraFileUris: opts?.extraFileUris });
  return {
    deletedUserId: targetUserId,
    clearedActiveSession: clean.clearedActiveSession,
    cleanupComplete: clean.complete,
  };
}

// 응답 미확인 상태에서 사용자가 직접 "기기 데이터 삭제"를 선택한 경우에만 로컬 데이터를 정리한다.
export async function discardUnconfirmedLocalData(
  userId: string,
  opts?: { targetEpoch?: number; extraFileUris?: string[] },
): Promise<AccountCleanupResult> {
  const pending = await loadPendingDeletion();
  const record: PendingDeletionRecord =
    pending && pending.userId === userId
      ? { ...pending, stage: 'cleanup' }
      : { userId, accountId: userId, stage: 'cleanup', startedAt: Date.now() };
  try {
    await savePendingDeletionStrict(record);
  } catch {
    /* noop */
  }
  return finalizeAccountCleanup(record, opts);
}

// 앱 시작 시 미완료된 탈퇴를 확인한다.
// - stage === 'cleanup' (204 확정 후 정리 미완료): 로컬 정리를 이어서 완료한다.
// - stage === 'unconfirmed' (응답 미확인): 401/403 등을 절대 삭제 완료로 해석하지 않고 로컬 데이터를 보존한다.
//   단, 같은 계정으로 /v1/auth/me 가 200 성공하면 서버 계정이 살아 있으므로 unconfirmed 상태를 해제한다.
export async function recoverPendingDeletion(): Promise<PendingDeletionRecoveryResult> {
  const pending = await loadPendingDeletion();
  if (!pending) return { status: 'none' };

  if (pending.stage === 'cleanup') {
    const stored = await loadStoredSession();
    const otherUser = !!stored && stored.user.id !== pending.userId;
    const clean = await finalizeAccountCleanup(pending);
    return { status: otherUser ? 'cleaned_other' : 'cleaned', userId: pending.userId, cleanupComplete: clean.complete };
  }

  // stage === 'unconfirmed'
  const stored = await loadStoredSession();
  if (stored && stored.user.id === pending.userId) {
    await restoreSession();
    try {
      await loadMe();
      // 서버에 계정이 살아 있음 → unconfirmed 해제, 정상 로그인 유지
      await clearPendingDeletion();
      return { status: 'still_active', userId: pending.userId };
    } catch {
      // 인증 오류(401/403)든 네트워크 오류든 절대 삭제 완료로 추정하지 않고 로컬 데이터를 보존한다.
      return { status: 'unconfirmed', userId: pending.userId };
    }
  }

  return { status: 'unconfirmed', userId: pending.userId };
}
