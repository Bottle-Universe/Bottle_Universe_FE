// auth/deletion.ts — 회원 탈퇴(DELETE /v1/auth/me) 및 로컬 정리 오케스트레이션.
// 모든 진입점은 전역 직렬 큐(runAuthExclusive) 안에서만 실행되어 로그인·로그아웃·탈퇴·배너 정리가 절대 겹치지 않는다.
// 보류 기록 종류:
// - unconfirmed: DELETE 응답 미확인(네트워크 오류). 로컬 데이터 보존, 재로그인 시 해제.
// - server_confirmed: 서버가 정확히 HTTP 204 를 돌려준 뒤 로컬 정리 미완료. 재시도 시 DELETE 를 생략하고 정리만 마저 실행.
// - local_discard: 사용자가 기기 데이터만 직접 삭제한 뒤 정리 미완료. 서버 삭제가 아니므로 재로그인 시 해제하고, 재탈퇴 시 서버 DELETE 를 정상 호출한다.
import { storage } from '../data/storage';
import { db } from '../data/db';
import { clearEvents } from '../analytics/events';
import { _clearAiConsentUnsafe } from '../legal/aiConsent';
import { AuthError } from './errors';
import { runAuthExclusive } from './mutex';
import {
  _clearSessionUnsafe,
  _deleteAccountSessionUnsafe,
  _loadMeUnsafe,
  _restoreSessionUnsafe,
  getSession,
  getSessionEpoch,
  getSessionSnapshot,
} from './session';
import type { DeleteAccountTarget } from './session';
import { clearStoredSessionStrict, loadStoredSession } from './storage';
import { deleteTempFilesForAccount } from './tempFiles';

const PENDING_DELETION_KEY = 'bu:pending-account-deletion:v1';
const DEFAULT_DELETION_TIMEOUT_MS = 45_000;

export type PendingDeletionStage = 'unconfirmed' | 'server_confirmed' | 'local_discard';

export interface PendingDeletionRecord {
  userId: string;
  accountId: string;
  stage: PendingDeletionStage;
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
    if (p.stage !== 'unconfirmed' && p.stage !== 'server_confirmed' && p.stage !== 'local_discard') return null;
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

// 같은 계정으로 다시 로그인하거나 /v1/auth/me 가 200 성공하면 서버 계정이 살아 있으므로
// server_confirmed 가 아닌 보류 기록(unconfirmed, local_discard)을 해제한다.
export function clearUnconfirmedDeletionForUser(userId: string): Promise<boolean> {
  return runAuthExclusive(async () => {
    const pending = await loadPendingDeletion();
    if (!pending || pending.userId !== userId) return false;
    if (pending.stage !== 'unconfirmed' && pending.stage !== 'local_discard') return false;
    await clearPendingDeletion();
    return true;
  });
}

// runAuthExclusive 내부 전용 정리 실행기 — 직렬화 덕분에 실행 중 다른 로그인·정리가 끼어들 수 없다.
async function _finalizeAccountCleanupUnsafe(
  record: PendingDeletionRecord,
  opts?: { targetEpoch?: number; extraFileUris?: string[] },
): Promise<AccountCleanupResult> {
  const errors: unknown[] = [];
  let clearedActiveSession = false;

  const active = getSession();
  const isTargetActive =
    !!active &&
    active.user.id === record.userId &&
    (opts?.targetEpoch === undefined || getSessionEpoch() === opts.targetEpoch);
  const stored = !active ? await loadStoredSession() : null;
  const isOtherUser =
    (!!active && !isTargetActive) ||
    (!active && !!stored && stored.user.id !== record.userId);

  // 1) 인증 토큰(SecureStore) — 대상 계정 세션일 때만 삭제
  try {
    if (isTargetActive) {
      clearedActiveSession = await _clearSessionUnsafe({
        strict: true,
        expectedUserId: record.userId,
        expectedEpoch: opts?.targetEpoch,
      });
    } else if (!active && stored && stored.user.id === record.userId) {
      await clearStoredSessionStrict();
    }
  } catch (e) {
    errors.push(e);
  }

  // 2) 대상 계정 소유 로컬 DB(타 계정 프로필은 건드리지 않음)
  try {
    await db.clearAccountData(record.accountId);
  } catch (e) {
    errors.push(e);
  }

  // 3) 대상 계정 소유 AI 동의 상태(사용자별 키)
  try {
    await _clearAiConsentUnsafe(record.userId, { strict: true });
  } catch (e) {
    errors.push(e);
  }

  // 4) 대상 계정 소유 임시 파일(계정별 영속 목록)
  const fileOut = await deleteTempFilesForAccount(record.accountId, isOtherUser ? [] : (opts?.extraFileUris ?? []));
  if (fileOut.firstError) errors.push(fileOut.firstError);

  // 5) 공용 활동 이벤트 저장소 — 다른 계정이 활성/저장 상태면 건드리지 않는다.
  if (!isOtherUser) {
    try {
      await clearEvents({ strict: true });
    } catch (e) {
      errors.push(e);
    }
  }

  if (errors.length === 0 && fileOut.failedUris.length === 0) {
    await clearPendingDeletion();
    return { complete: true, clearedActiveSession, error: null };
  }

  // 실패 시 원래 보류 종류(server_confirmed 또는 local_discard)를 그대로 유지해 다음 실행에서 재시도한다.
  try {
    await savePendingDeletionStrict(record);
  } catch {
    /* noop */
  }
  return { complete: false, clearedActiveSession, error: errors[0] ?? fileOut.firstError };
}

export function finalizeAccountCleanup(
  record: PendingDeletionRecord,
  opts?: { targetEpoch?: number; extraFileUris?: string[] },
): Promise<AccountCleanupResult> {
  return runAuthExclusive(() => _finalizeAccountCleanupUnsafe(record, opts));
}

// 사용자가 탈퇴를 확인했을 때 실행하는 전체 탈퇴 파이프라인(runAuthExclusive 직렬화 + 전체 상한 45초).
// 큐 대기·DELETE·refresh·정리를 모두 포함해 상한을 넘기면 deletion_unconfirmed 로 반환해 모달을 닫는다.
// 이미 시작된 저장소 정리 작업은 끊지 않고 끝까지 마무리하며, 큐 대기 중 만료된 경우엔 DELETE 를 보내지 않고 즉시 빠져나간다.
export function runAccountDeletion(
  target?: DeleteAccountTarget,
  opts?: { accountId?: string; extraFileUris?: string[]; timeoutMs?: number },
): Promise<RunAccountDeletionResult> {
  const timeoutMs = opts?.timeoutMs ?? DEFAULT_DELETION_TIMEOUT_MS;
  let timedOut = false;

  const work = runAuthExclusive(async (): Promise<RunAccountDeletionResult> => {
    if (timedOut) {
      throw new AuthError('deletion_unconfirmed', 'account deletion timed out before starting');
    }
    const snap = getSessionSnapshot();
    if (!snap) throw new AuthError('missing_access_token', 'no session');

    const targetUserId = target?.userId ?? snap.userId;
    const targetEpoch = target?.epoch ?? snap.epoch;
    if (snap.userId !== targetUserId || snap.epoch !== targetEpoch) {
      throw new AuthError('session_changed', 'session changed before account deletion');
    }

    const targetAccountId = opts?.accountId || targetUserId;
    const existing = await loadPendingDeletion();

    // 서버 204 가 이미 확정된(server_confirmed) 정리 미완료 건만 DELETE 를 건너뛰고 로컬 정리를 마저 실행한다.
    // local_discard 는 서버 삭제가 아니므로 건너뛰지 않고 실제 DELETE 를 보낸다.
    if (existing && existing.userId === targetUserId && existing.stage === 'server_confirmed') {
      const clean = await _finalizeAccountCleanupUnsafe(existing, { targetEpoch, extraFileUris: opts?.extraFileUris });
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

    if (timedOut) {
      throw new AuthError('deletion_unconfirmed', 'account deletion timed out before DELETE');
    }

    try {
      await _deleteAccountSessionUnsafe({ userId: targetUserId, epoch: targetEpoch }, { skipLocalClear: true });
    } catch (e) {
      const code = e instanceof AuthError ? e.code : 'unknown';
      if (code === 'network_error') {
        throw new AuthError('deletion_unconfirmed', (e as Error)?.message || 'delete response unconfirmed');
      }
      await clearPendingDeletion();
      throw e;
    }

    // 정확히 HTTP 204 를 수신한 경우에만 server_confirmed 로 기록하고 로컬 전체 정리를 실행한다.
    const confirmed: PendingDeletionRecord = { ...pending, stage: 'server_confirmed' };
    try {
      await savePendingDeletionStrict(confirmed);
    } catch {
      /* 서버 204 는 이미 확정됐으므로 정리를 시도한다 */
    }
    const clean = await _finalizeAccountCleanupUnsafe(confirmed, { targetEpoch, extraFileUris: opts?.extraFileUris });
    return {
      deletedUserId: targetUserId,
      clearedActiveSession: clean.clearedActiveSession,
      cleanupComplete: clean.complete,
    };
  });

  // 상한 초과로 호출자가 먼저 빠져나간 뒤 백그라운드 정리가 거부돼도 unhandledRejection 이 나지 않게 처리한다.
  work.catch(() => {});

  return new Promise<RunAccountDeletionResult>((resolve, reject) => {
    const timer = setTimeout(() => {
      timedOut = true;
      reject(new AuthError('deletion_unconfirmed', 'account deletion exceeded deadline'));
    }, timeoutMs);
    work.then(
      (res) => {
        clearTimeout(timer);
        if (!timedOut) resolve(res);
      },
      (err) => {
        clearTimeout(timer);
        if (!timedOut) reject(err);
      },
    );
  });
}

// 응답 미확인 상태에서 사용자가 직접 "기기 데이터 삭제"를 선택한 경우 local_discard 로 기록하고 로컬 데이터만 정리한다.
export function discardUnconfirmedLocalData(
  userId: string,
  opts?: { targetEpoch?: number; extraFileUris?: string[] },
): Promise<AccountCleanupResult> {
  return runAuthExclusive(async () => {
    const pending = await loadPendingDeletion();
    const record: PendingDeletionRecord = {
      userId,
      accountId: pending && pending.userId === userId ? pending.accountId : userId,
      stage: 'local_discard',
      startedAt: pending && pending.userId === userId ? pending.startedAt : Date.now(),
    };
    try {
      await savePendingDeletionStrict(record);
    } catch {
      /* noop */
    }
    return _finalizeAccountCleanupUnsafe(record, opts);
  });
}

// 앱 시작 시 미완료 보류 기록을 확인한다(runAuthExclusive 로 직렬화).
export function recoverPendingDeletion(): Promise<PendingDeletionRecoveryResult> {
  return runAuthExclusive(async () => {
    const pending = await loadPendingDeletion();
    if (!pending) return { status: 'none' };

    if (pending.stage === 'server_confirmed' || pending.stage === 'local_discard') {
      const stored = await loadStoredSession();
      const otherUser = !!stored && stored.user.id !== pending.userId;
      const clean = await _finalizeAccountCleanupUnsafe(pending);
      return { status: otherUser ? 'cleaned_other' : 'cleaned', userId: pending.userId, cleanupComplete: clean.complete };
    }

    // stage === 'unconfirmed'
    const stored = await loadStoredSession();
    if (stored && stored.user.id === pending.userId) {
      await _restoreSessionUnsafe();
      try {
        await _loadMeUnsafe();
        await clearPendingDeletion();
        return { status: 'still_active', userId: pending.userId };
      } catch {
        return { status: 'unconfirmed', userId: pending.userId };
      }
    }

    return { status: 'unconfirmed', userId: pending.userId };
  });
}
