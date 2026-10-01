// auth/session.ts — 세션 수명주기.
// access token 만료 감지 → 단일 갱신(single-flight, 문서 §9.7) → access/refresh 원자적 회전 저장(문서 §9.8).
import { authApi } from './api';
import { AuthError } from './errors';
import type { AuthErrorCode } from './errors';
import type { AuthUser, LoginResponse, StoredSession } from './types';
import { loadStoredSession, saveStoredSession, clearStoredSession } from './storage';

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

export function getSession(): StoredSession | null {
  return current;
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

export async function clearSession(): Promise<void> {
  epoch += 1;
  current = null;
  refreshInFlight = null;
  await clearStoredSession();
}

// refresh 회전 — 동시 호출은 하나의 요청으로 합류(single-flight).
function doRefresh(): Promise<StoredSession> {
  if (refreshInFlight) return refreshInFlight;
  const startEpoch = epoch;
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

    // 성공 응답이 왔어도 그 사이 세션이 바뀌었다면 버린다(로그아웃한 세션을 되살리거나, 다른 계정의 세션을 덮어쓰면 안 된다).
    if (epoch !== startEpoch) throw new AuthError('invalid_refresh_token', 'session changed during refresh');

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
