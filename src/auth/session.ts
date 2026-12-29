// auth/session.ts — 세션 수명주기.
// 모든 세션 읽기·쓰기·삭제·강제 로그아웃·탈퇴는 전역 직렬 큐(runAuthExclusive) 안에서만 실행한다.
// 토큰 갱신(refresh)은 일반 API 와 탈퇴 경로가 하나의 single-flight 네트워크 Promise 를 공유하고,
// 결과 커밋은 호출 위치에 맞춰(잠금 안이면 직접, 잠금 밖이면 runAuthExclusive) 원자적으로 1회만 반영해 교착을 원천 차단한다.
import { authApi } from './api';
import { isInsecureAuthApi } from './config';
import { AuthError } from './errors';
import type { AuthErrorCode } from './errors';
import { runAuthExclusive } from './mutex';
import type { AuthUser, LoginResponse, StoredSession } from './types';
import { loadStoredSession, saveStoredSession, clearStoredSession, clearStoredSessionStrict } from './storage';

const SKEW_MS = 30_000; // 만료 30초 전이면 미리 갱신

interface RefreshFlight {
  startEpoch: number;
  startUserId: string | undefined;
  token: string;
  networkPromise: Promise<LoginResponse>;
  commitPromise: Promise<StoredSession> | null;
  committed: boolean;
  stored: StoredSession | null;
}

let current: StoredSession | null = null;
let refreshFlight: RefreshFlight | null = null;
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
  refreshFlight = null;
  const next = toStored(r);
  current = next;
  await saveStoredSession(next);
  return next;
}

export async function _restoreSessionUnsafe(): Promise<StoredSession | null> {
  epoch += 1;
  refreshFlight = null;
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
  refreshFlight = null;
  if (opts?.strict) await clearStoredSessionStrict();
  else await clearStoredSession();
  return true;
}

export async function _endSessionIfCurrentUnsafe(err: AuthError, startEpoch: number): Promise<void> {
  if (!ENDS_SESSION.includes(err.code) || epoch !== startEpoch) return;
  await _clearSessionUnsafe();
  onForcedLogout?.(err);
}

function releaseFlight(flight: RefreshFlight): void {
  if (refreshFlight === flight) refreshFlight = null;
}

// 단일 refresh flight 를 얻거나 생성한다(일반 API · 탈퇴 모두 공유).
// flight 는 네트워크 완료 시점이 아니라 커밋 또는 실패 반영이 끝날 때까지 유지해,
// 커밋이 큐에서 기다리는 사이 다른 요청이 이전 토큰으로 중복 refresh 를 보내지 못하게 한다.
function getOrStartRefreshFlight(): RefreshFlight {
  const startEpoch = epoch;
  const startUserId = current?.user.id;
  const token = current?.refreshToken;
  if (!token) throw new AuthError('invalid_refresh_token', 'no refresh token');

  if (refreshFlight && refreshFlight.startEpoch === startEpoch && refreshFlight.token === token) {
    return refreshFlight;
  }

  const flight: RefreshFlight = {
    startEpoch,
    startUserId,
    token,
    networkPromise: authApi.refresh(token),
    commitPromise: null,
    committed: false,
    stored: null,
  };
  refreshFlight = flight;
  return flight;
}

// refresh 응답을 세션에 원자적으로 1회만 반영한다(이미 다른 대기자가 커밋했으면 그 결과를 그대로 재사용).
async function _commitRefreshUnsafe(flight: RefreshFlight, r: LoginResponse): Promise<StoredSession> {
  if (epoch !== flight.startEpoch || (flight.startUserId && r.user.id !== flight.startUserId)) {
    throw new AuthError('invalid_refresh_token', 'session changed during refresh');
  }
  if (flight.committed && flight.stored) return flight.stored;
  const next = toStored(r);
  current = next;
  await saveStoredSession(next);
  flight.committed = true;
  flight.stored = next;
  return next;
}

// 일반 경로(잠금 밖)와 잠금 안(탈퇴·복구) 모두가 공유하는 single-flight refresh.
async function runSharedRefresh(inMutex: boolean): Promise<StoredSession> {
  const flight = getOrStartRefreshFlight();
  if (inMutex) {
    let r: LoginResponse;
    try {
      r = await flight.networkPromise;
    } catch (e) {
      const err = e instanceof AuthError ? e : new AuthError('unknown', (e as Error)?.message);
      try {
        await _endSessionIfCurrentUnsafe(err, flight.startEpoch);
      } finally {
        releaseFlight(flight);
      }
      throw err;
    }
    try {
      return await _commitRefreshUnsafe(flight, r);
    } finally {
      releaseFlight(flight);
    }
  }

  if (!flight.commitPromise) {
    flight.commitPromise = (async () => {
      let r: LoginResponse;
      try {
        r = await flight.networkPromise;
      } catch (e) {
        const err = e instanceof AuthError ? e : new AuthError('unknown', (e as Error)?.message);
        try {
          await endSessionIfCurrent(err, flight.startEpoch);
        } finally {
          releaseFlight(flight);
        }
        throw err;
      }
      try {
        return await runAuthExclusive(() => _commitRefreshUnsafe(flight, r));
      } finally {
        releaseFlight(flight);
      }
    })();
  }
  return flight.commitPromise;
}

async function _ensureFreshSessionUnsafe(): Promise<StoredSession> {
  if (!current) throw new AuthError('missing_access_token', 'no session');
  if (Date.now() < current.expiresAt - SKEW_MS) return current;
  return runSharedRefresh(true);
}

export async function _loadMeUnsafe(): Promise<AuthUser> {
  const s = await _ensureFreshSessionUnsafe();
  const startEpoch = epoch;
  try {
    try {
      return await authApi.me(s.accessToken);
    } catch (e) {
      if (!(e instanceof AuthError && e.code === 'invalid_access_token')) throw e;
      const r = await runSharedRefresh(true);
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
        r = await runSharedRefresh(true);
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

export async function ensureFreshSession(): Promise<StoredSession> {
  if (!current) throw new AuthError('missing_access_token', 'no session');
  if (Date.now() < current.expiresAt - SKEW_MS) return current;
  return runSharedRefresh(false);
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
      const r = await runSharedRefresh(false);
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
  const startEpoch = epoch;
  const assertSameEpoch = (stage: string) => {
    if (epoch !== startEpoch) {
      opts?.beforeSend?.();
      throw new AuthError('session_changed', `session changed ${stage}`);
    }
  };
  const send = (token: string, stage: string) => {
    assertSameEpoch(stage);
    opts?.beforeSend?.();
    return fetch(url, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), Authorization: `Bearer ${token}` } });
  };

  opts?.beforeSend?.();
  const s = await ensureFreshSession();
  let res = await send(s.accessToken, 'before initial send');
  let code = await errorCodeOf(res);
  if (res.status === 401 && code === 'invalid_access_token') {
    assertSameEpoch('before refresh');
    const r = await runSharedRefresh(false);
    res = await send(r.accessToken, 'before retry send');
    code = await errorCodeOf(res);
  }
  assertSameEpoch('before the answer'); // 기다리는 사이에 로그아웃했거나 계정이 바뀌었다 — 앞 계정의 기록이 지금 화면에 섞이지 않게 버린다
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
