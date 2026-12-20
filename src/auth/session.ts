// auth/session.ts — 세션 수명주기.
// 모든 세션 읽기·쓰기·삭제·강제 로그아웃·탈퇴는 전역 직렬 큐(runAuthExclusive) 안에서만 실행한다.
import { authApi } from './api';
import { isInsecureAuthApi } from './config';
import { AuthError } from './errors';
import type { AuthErrorCode } from './errors';
import { runAuthExclusive } from './mutex';
import type { AuthUser, LoginResponse, StoredSession } from './types';
import { loadStoredSession, saveStoredSession, clearStoredSession, clearStoredSessionStrict } from './storage';

const SKEW_MS = 30_000; // 만료 30초 전이면 미리 갱신

let current: StoredSession | null = null;
let refreshInFlight: Promise<StoredSession> | null = null;
let onForcedLogout: ((reason: AuthError) => void) | null = null;
let epoch = 0;

export function setForcedLogoutHandler(fn: ((reason: AuthError) => void) | null): void {
  onForcedLogout = fn;
}

// 문서 §8 — 이 코드들은 "로컬 토큰 삭제"가 프론트 처리다. 네트워크 오류·5xx 로는 세션을 끊지 않는다.
const ENDS_SESSION: AuthErrorCode[] = ['invalid_refresh_token', 'user_unavailable'];

const toStored = (r: LoginResponse): StoredSession => ({
  accessToken: r.access_token,
  refreshToken: r.refresh_token,
  expiresAt: Date.now() + Math.max(0, (r.expires_in || 0) * 1000),
  user: r.user,
});

export interface SessionSnapshot {
  userId: string;
  epoch: number;
}

export function getSession(): StoredSession | null {
  return current;
}

export function getSessionEpoch(): number {
  return epoch;
}

export function getSessionSnapshot(): SessionSnapshot | null {
  return current ? { userId: current.user.id, epoch } : null;
}

// ── runAuthExclusive 내부 전용(데드락 방지) 비잠금 기본 연산 ──

export async function _setSessionUnsafe(r: LoginResponse): Promise<StoredSession> {
  epoch += 1;
  refreshInFlight = null;
  const next = toStored(r);
  current = next;
  await saveStoredSession(next);
  return next;
}

export async function _restoreSessionUnsafe(): Promise<StoredSession | null> {
  epoch += 1;
  refreshInFlight = null;
  current = await loadStoredSession();
  return current;
}

export async function _clearSessionUnsafe(opts?: {
  strict?: boolean;
  expectedEpoch?: number;
  expectedUserId?: string;
}): Promise<boolean> {
  if (opts?.expectedEpoch !== undefined && epoch !== opts.expectedEpoch) return false;
  if (opts?.expectedUserId !== undefined && current?.user.id !== opts.expectedUserId) return false;
  epoch += 1;
  current = null;
  refreshInFlight = null;
  if (opts?.strict) await clearStoredSessionStrict();
  else await clearStoredSession();
  return true;
}

export async function _endSessionIfCurrentUnsafe(err: AuthError, startEpoch: number): Promise<void> {
  if (!ENDS_SESSION.includes(err.code) || epoch !== startEpoch) return;
  await _clearSessionUnsafe();
  onForcedLogout?.(err);
}

async function _refreshUnsafe(): Promise<StoredSession> {
  const startEpoch = epoch;
  const startUserId = current?.user.id;
  const token = current?.refreshToken;
  if (!token) throw new AuthError('invalid_refresh_token', 'no refresh token');

  let r: LoginResponse;
  try {
    r = await authApi.refresh(token);
  } catch (e) {
    const err = e instanceof AuthError ? e : new AuthError('unknown', (e as Error)?.message);
    await _endSessionIfCurrentUnsafe(err, startEpoch);
    throw err;
  }

  if (epoch !== startEpoch || (startUserId && r.user.id !== startUserId)) {
    throw new AuthError('invalid_refresh_token', 'session changed during refresh');
  }

  const next = toStored(r);
  current = next;
  await saveStoredSession(next);
  return next;
}

async function _ensureFreshSessionUnsafe(): Promise<StoredSession> {
  if (!current) throw new AuthError('missing_access_token', 'no session');
  if (Date.now() < current.expiresAt - SKEW_MS) return current;
  return _refreshUnsafe();
}

export async function _loadMeUnsafe(): Promise<AuthUser> {
  const s = await _ensureFreshSessionUnsafe();
  const startEpoch = epoch;
  try {
    try {
      return await authApi.me(s.accessToken);
    } catch (e) {
      if (!(e instanceof AuthError && e.code === 'invalid_access_token')) throw e;
      const r = await _refreshUnsafe();
      return await authApi.me(r.accessToken);
    }
  } catch (e) {
    if (e instanceof AuthError) await _endSessionIfCurrentUnsafe(e, startEpoch);
    throw e;
  }
}

export interface DeleteAccountTarget {
  userId?: string;
  epoch?: number;
}

export interface DeleteAccountSessionResult {
  deletedUserId: string;
  targetEpoch: number;
  clearedActiveSession: boolean;
}

export async function _deleteAccountSessionUnsafe(
  expected?: DeleteAccountTarget,
  opts?: { skipLocalClear?: boolean },
): Promise<DeleteAccountSessionResult> {
  const snap = getSessionSnapshot();
  if (!snap) throw new AuthError('missing_access_token', 'no session');
  const targetUserId = expected?.userId ?? snap.userId;
  const targetEpoch = expected?.epoch ?? snap.epoch;

  const assertSameTarget = () => {
    if (!current || current.user.id !== targetUserId || epoch !== targetEpoch) {
      throw new AuthError('session_changed', 'session changed during account deletion');
    }
  };

  assertSameTarget();
  let s: StoredSession;
  try {
    s = await _ensureFreshSessionUnsafe();
  } catch (e) {
    if (e instanceof AuthError && ENDS_SESSION.includes(e.code)) throw e;
    if (!current || current.user.id !== targetUserId || epoch !== targetEpoch) {
      throw new AuthError('session_changed', 'session changed during account deletion');
    }
    throw e;
  }
  assertSameTarget();

  try {
    try {
      await authApi.deleteMe(s.accessToken);
    } catch (e) {
      if (!(e instanceof AuthError && e.code === 'invalid_access_token')) throw e;
      assertSameTarget();
      let r: StoredSession;
      try {
        r = await _refreshUnsafe();
      } catch (re) {
        if (re instanceof AuthError && ENDS_SESSION.includes(re.code)) throw re;
        if (!current || current.user.id !== targetUserId || epoch !== targetEpoch) {
          throw new AuthError('session_changed', 'session changed during account deletion refresh');
        }
        throw re;
      }
      assertSameTarget();
      await authApi.deleteMe(r.accessToken);
    }
  } catch (e) {
    if (e instanceof AuthError && e.code !== 'session_changed') {
      await _endSessionIfCurrentUnsafe(e, targetEpoch);
    }
    throw e;
  }

  let clearedActiveSession = false;
  if (!opts?.skipLocalClear) {
    clearedActiveSession = await _clearSessionUnsafe({
      strict: true,
      expectedEpoch: targetEpoch,
      expectedUserId: targetUserId,
    });
  }
  return { deletedUserId: targetUserId, targetEpoch, clearedActiveSession };
}

// ── 공개 API (모두 runAuthExclusive 직렬 큐를 거친다) ──

export function setSession(r: LoginResponse): Promise<StoredSession> {
  return runAuthExclusive(() => _setSessionUnsafe(r));
}

export function restoreSession(): Promise<StoredSession | null> {
  return runAuthExclusive(() => _restoreSessionUnsafe());
}

export function clearSession(opts?: {
  strict?: boolean;
  expectedEpoch?: number;
  expectedUserId?: string;
}): Promise<boolean> {
  return runAuthExclusive(() => _clearSessionUnsafe(opts));
}

async function endSessionIfCurrent(err: AuthError, startEpoch: number): Promise<void> {
  if (!ENDS_SESSION.includes(err.code) || epoch !== startEpoch) return;
  await runAuthExclusive(() => _endSessionIfCurrentUnsafe(err, startEpoch));
}

// refresh 회전 — 동시 일반 API 호출은 하나의 요청으로 합류(single-flight)하고,
// 결과 커밋/세션 종료는 runAuthExclusive 안에서 원자적으로 반영한다.
function doRefresh(): Promise<StoredSession> {
  if (refreshInFlight) return refreshInFlight;
  const startEpoch = epoch;
  const startUserId = current?.user.id;
  const token = current?.refreshToken;

  const flight: Promise<StoredSession> = (async () => {
    if (!token) throw new AuthError('invalid_refresh_token', 'no refresh token');

    let r: LoginResponse;
    try {
      r = await authApi.refresh(token);
    } catch (e) {
      const err = e instanceof AuthError ? e : new AuthError('unknown', (e as Error)?.message);
      await endSessionIfCurrent(err, startEpoch);
      throw err;
    }

    return runAuthExclusive(async () => {
      if (epoch !== startEpoch || (startUserId && r.user.id !== startUserId)) {
        throw new AuthError('invalid_refresh_token', 'session changed during refresh');
      }
      const next = toStored(r);
      current = next;
      await saveStoredSession(next);
      return next;
    });
  })();

  refreshInFlight = flight;
  const release = () => { if (refreshInFlight === flight) refreshInFlight = null; };
  flight.then(release, release);
  return flight;
}

export async function ensureFreshSession(): Promise<StoredSession> {
  if (!current) throw new AuthError('missing_access_token', 'no session');
  if (Date.now() < current.expiresAt - SKEW_MS) return current;
  return doRefresh();
}

export async function getValidAccessToken(): Promise<string> {
  const s = await ensureFreshSession();
  return s.accessToken;
}

export async function loadMe(): Promise<AuthUser> {
  const s = await ensureFreshSession();
  const startEpoch = epoch;
  try {
    try {
      return await authApi.me(s.accessToken);
    } catch (e) {
      if (!(e instanceof AuthError && e.code === 'invalid_access_token')) throw e;
      const r = await doRefresh();
      return await authApi.me(r.accessToken);
    }
  } catch (e) {
    if (e instanceof AuthError) await endSessionIfCurrent(e, startEpoch);
    throw e;
  }
}

export interface AuthorizedFetchOptions {
  beforeSend?: () => void;
}

export async function authorizedFetch(
  url: string,
  init: RequestInit = {},
  opts?: AuthorizedFetchOptions,
): Promise<Response> {
  if (isInsecureAuthApi(url)) throw new AuthError('config_missing', 'protected API must use HTTPS in release builds');
  const send = (token: string) => {
    opts?.beforeSend?.();
    return fetch(url, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${token}` } });
  };

  opts?.beforeSend?.();
  const s = await ensureFreshSession();
  const startEpoch = epoch;
  let res = await send(s.accessToken);
  let code = await errorCodeOf(res);
  if (res.status === 401 && code === 'invalid_access_token') {
    const r = await doRefresh();
    res = await send(r.accessToken);
    code = await errorCodeOf(res);
  }
  if (res.status === 403 && code === 'user_unavailable') {
    await endSessionIfCurrent(new AuthError('user_unavailable', 'forbidden', 403), startEpoch);
  }
  return res;
}

async function errorCodeOf(res: Response): Promise<string | null> {
  if (res.ok) return null;
  const body = (await res.clone().json().catch(() => null)) as { error?: { code?: unknown }; detail?: { code?: unknown } } | null;
  const c = body?.error?.code ?? body?.detail?.code;
  return typeof c === 'string' ? c : null;
}

export async function logoutSession(): Promise<void> {
  const token = await runAuthExclusive(async () => {
    const t = current?.refreshToken;
    await _clearSessionUnsafe();
    return t;
  });
  try {
    if (token) await authApi.logout(token);
  } catch {
    /* 무시 — 서버측 폐기는 best-effort, 기기 정리는 이미 끝났다 */
  }
}

export function deleteAccountSession(
  expected?: DeleteAccountTarget,
  opts?: { skipLocalClear?: boolean },
): Promise<DeleteAccountSessionResult> {
  return runAuthExclusive(() => _deleteAccountSessionUnsafe(expected, opts));
}
