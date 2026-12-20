// auth/session.ts — 세션 수명주기.
// access token 만료 감지 → 단일 갱신(single-flight, 문서 §9.7) → access/refresh 원자적 회전 저장(문서 §9.8).
import { authApi } from './api';
import { isInsecureAuthApi } from './config';
import { AuthError } from './errors';
import type { AuthErrorCode } from './errors';
import type { AuthUser, LoginResponse, StoredSession } from './types';
import { loadStoredSession, saveStoredSession, clearStoredSession, clearStoredSessionStrict } from './storage';

const SKEW_MS = 30_000; // 만료 30초 전이면 미리 갱신

let current: StoredSession | null = null;
let refreshInFlight: Promise<StoredSession> | null = null;
let onForcedLogout: ((reason: AuthError) => void) | null = null;
// 세션이 바뀔 때마다(로그인·복원·로그아웃·강제 로그아웃) 증가한다. 서버 응답을 기다리던 refresh 가
// "그 사이 사라졌거나 다른 계정으로 교체된 세션"에 결과를 쓰거나 지우지 않도록 판별하는 데 쓴다.
let epoch = 0;

// 서버가 세션을 끊었을 때(refresh 폐기 invalid_refresh_token / 사용 불가 계정 user_unavailable) 앱에 알린다.
// reason 으로 안내 문구를 구분한다(문서 §8).
export function setForcedLogoutHandler(fn: ((reason: AuthError) => void) | null): void {
  onForcedLogout = fn;
}

// 문서 §8 — 이 코드들은 "로컬 토큰 삭제"가 프론트 처리다. 네트워크 오류·5xx 로는 세션을 끊지 않는다.
const ENDS_SESSION: AuthErrorCode[] = ['invalid_refresh_token', 'user_unavailable'];

// 요청을 보낸 뒤 세션이 바뀌지 않았을 때만(epoch 동일) 세션을 지우고 앱에 통지한다 —
// 낡은 요청의 실패가 그 사이 로그아웃/재로그인한 세션을 건드리지 않도록.
async function endSessionIfCurrent(err: AuthError, startEpoch: number): Promise<void> {
  if (!ENDS_SESSION.includes(err.code) || epoch !== startEpoch) return;
  await clearSession();
  onForcedLogout?.(err);
}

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

export async function setSession(r: LoginResponse): Promise<StoredSession> {
  epoch += 1;
  refreshInFlight = null; // 새 로그인 이후의 갱신은 이전 세션의 진행 중 요청에 합류하지 않는다
  const next = toStored(r);
  current = next;
  await saveStoredSession(next);
  return next;
}

export async function restoreSession(): Promise<StoredSession | null> {
  epoch += 1;
  current = await loadStoredSession();
  return current;
}

export async function clearSession(opts?: { strict?: boolean; expectedEpoch?: number; expectedUserId?: string }): Promise<boolean> {
  if (opts?.expectedEpoch !== undefined && epoch !== opts.expectedEpoch) return false;
  if (opts?.expectedUserId !== undefined && current?.user.id !== opts.expectedUserId) return false;
  epoch += 1;
  current = null;
  refreshInFlight = null;
  if (opts?.strict) await clearStoredSessionStrict();
  else await clearStoredSession();
  return true;
}

// refresh 회전 — 동시 호출은 하나의 요청으로 합류(single-flight).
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
      // 응답을 기다리는 사이 세션이 바뀌었다면(로그아웃·재로그인) 이 실패는 "지금 세션"과 무관하다 — 건드리지 않는다.
      await endSessionIfCurrent(err, startEpoch);
      throw err;
    }

    // 성공 응답이 왔어도 그 사이 세션이 바뀌었거나 다른 사용자 응답이면 버린다.
    if (epoch !== startEpoch || (startUserId && r.user.id !== startUserId)) {
      throw new AuthError('invalid_refresh_token', 'session changed during refresh');
    }

    const next = toStored(r);
    current = next;
    await saveStoredSession(next); // 새 access/refresh 를 함께 저장(문서 §7·§9.8)
    return next;
  })();

  refreshInFlight = flight;
  // 성공·실패 어느 쪽이든 "진행 중" 표시를 해제한다. 실패한 Promise 가 남아 이후 갱신을 영구히 막으면 안 된다.
  // (호출자보다 먼저 등록되므로 호출자가 재개될 땐 이미 해제돼 있다. 그 사이 새 flight 가 생겼다면 건드리지 않는다.)
  const release = () => { if (refreshInFlight === flight) refreshInFlight = null; };
  flight.then(release, release);
  return flight;
}

// 만료가 임박했으면 갱신하고, 유효한 세션을 돌려준다.
export async function ensureFreshSession(): Promise<StoredSession> {
  if (!current) throw new AuthError('missing_access_token', 'no session');
  if (Date.now() < current.expiresAt - SKEW_MS) return current;
  return doRefresh();
}

// 인증이 필요한 API 호출에서 쓰는 유효 access token.
export async function getValidAccessToken(): Promise<string> {
  const s = await ensureFreshSession();
  return s.accessToken;
}

// v0.2 §6 — 내 정보. 401 invalid_access_token 이면 1회 갱신 후 재시도.
// 403 user_unavailable 이면 세션을 끊는다(문서 §8 "사용 불가 계정 안내 후 로컬 토큰 삭제").
export async function loadMe(): Promise<AuthUser> {
  const s = await ensureFreshSession();
  const startEpoch = epoch;
  try {
    try {
      return await authApi.me(s.accessToken);
    } catch (e) {
      // 백엔드 v0.2 §6 — 보호 API 의 invalid_access_token 에서만 refresh 1회. missing_access_token 은 재로그인 대상.
      if (!(e instanceof AuthError && e.code === 'invalid_access_token')) throw e;
      const r = await doRefresh(); // 실패 시 doRefresh 가 이미 세션을 정리했다(epoch 증가 → 아래에서 중복 통지 없음)
      return await authApi.me(r.accessToken);
    }
  } catch (e) {
    if (e instanceof AuthError) await endSessionIfCurrent(e, startEpoch);
    throw e;
  }
}

// 인증이 필요한 API 호출용 fetch — v0.2 §6 규칙을 한곳에서 지킨다(시음 기록 동기화 등 보호 API 가 생기면 이걸 쓴다).
//  - Bearer access token 자동 첨부(만료 임박이면 먼저 갱신)
//  - 401 invalid_access_token 에서만 refresh 1회 → 원래 요청 재시도. 동시 요청은 refresh 하나로 묶인다(single-flight)
//  - 재시도도 401 이면 그대로 돌려준다(무한 루프 없음). refresh 실패(invalid_refresh_token)는 doRefresh 가 세션을 정리
//  - 403 user_unavailable 은 세션을 끊는다
// 응답 본문은 호출자가 읽는다(오류 판별용으로 복제본만 읽음). 운영 빌드에서 http 주소는 요청 전에 막는다(§3).
export interface AuthorizedFetchOptions {
  // 실제 네트워크 fetch 직전(초기 전송 전, 401 refresh 후 재전송 전) 매번 호출되는 사전 검증 훅.
  // 외부 AI 동의 철회·계정 전환 시 지연된 요청이 전송되지 않게 차단하는 데 쓴다.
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

// 오류 응답의 error.code(v0.2) 또는 detail.code(구버전). 본문은 복제본으로 읽어 호출자가 다시 읽을 수 있게 둔다.
async function errorCodeOf(res: Response): Promise<string | null> {
  if (res.ok) return null;
  const body = (await res.clone().json().catch(() => null)) as { error?: { code?: unknown }; detail?: { code?: unknown } } | null;
  const c = body?.error?.code ?? body?.detail?.code;
  return typeof c === 'string' ? c : null;
}

// 문서 §7·§9.9 — 서버 응답과 무관하게 기기에서 두 토큰을 제거한다.
// 기기 정리를 서버 호출보다 "먼저" 한다: 서버 응답을 기다리는 동안 앱이 종료돼도 토큰이 남아 자동 재로그인되지
// 않게 하고, 진행 중이던 refresh 의 응답이 로그아웃한 세션을 되살리지 못하게 한다(epoch 로 폐기됨).
export async function logoutSession(): Promise<void> {
  const token = current?.refreshToken;
  await clearSession();
  try {
    if (token) await authApi.logout(token);
  } catch {
    /* 무시 — 서버측 폐기는 best-effort, 기기 정리는 이미 끝났다 */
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

// App Store 5.1.1(v) — 계정 삭제.
// 확인 당시의 userId + session epoch 를 요청·갱신·재시도·세션 삭제 전 구간에 바인딩해,
// 대기 중 로그아웃/다른 계정 전환이 발생하면 즉시 중단하고 새 세션을 절대 건드리지 않는다.
export async function deleteAccountSession(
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
    s = await ensureFreshSession();
  } catch (e) {
    if (!current || current.user.id !== targetUserId || epoch !== targetEpoch) {
      // ensureFreshSession 내부에서 refresh 실패로 세션이 끊겼다면 원래 인증 오류(invalid_refresh_token 등)를 유지한다.
      if (e instanceof AuthError && ENDS_SESSION.includes(e.code)) throw e;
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
        r = await doRefresh();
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
      await endSessionIfCurrent(e, targetEpoch);
    }
    throw e;
  }

  let clearedActiveSession = false;
  if (!opts?.skipLocalClear) {
    clearedActiveSession = await clearSession({
      strict: true,
      expectedEpoch: targetEpoch,
      expectedUserId: targetUserId,
    });
  }
  return { deletedUserId: targetUserId, targetEpoch, clearedActiveSession };
}
