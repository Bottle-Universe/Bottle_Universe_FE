// auth/session.ts — 세션 수명주기.
// access token 만료 감지 → 단일 갱신(single-flight, 문서 §9.7) → access/refresh 원자적 회전 저장(문서 §9.8).
import { authApi } from './api';
import { AuthError } from './errors';
import type { AuthUser, LoginResponse, StoredSession } from './types';
import { loadStoredSession, saveStoredSession, clearStoredSession } from './storage';

const SKEW_MS = 30_000; // 만료 30초 전이면 미리 갱신

let current: StoredSession | null = null;
let refreshInFlight: Promise<StoredSession> | null = null;
let onForcedLogout: (() => void) | null = null;

// refresh 가 최종 실패(invalid_refresh_token)해 세션이 끊겼을 때 앱에 알린다.
export function setForcedLogoutHandler(fn: (() => void) | null): void {
  onForcedLogout = fn;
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
  current = toStored(r);
  await saveStoredSession(current);
  return current;
}

export async function restoreSession(): Promise<StoredSession | null> {
  current = await loadStoredSession();
  return current;
}

export async function clearSession(): Promise<void> {
  current = null;
  refreshInFlight = null;
  await clearStoredSession();
}

// refresh 회전 — 동시 호출은 하나의 요청으로 합류(single-flight).
function doRefresh(): Promise<StoredSession> {
  if (refreshInFlight) return refreshInFlight;
  const token = current?.refreshToken;
  refreshInFlight = (async () => {
    if (!token) throw new AuthError('invalid_refresh_token', 'no refresh token');
    try {
      const r = await authApi.refresh(token);
      current = toStored(r);
      await saveStoredSession(current); // 새 access/refresh 를 함께 저장(문서 §7·§9.8)
      return current;
    } catch (e) {
      const err = e instanceof AuthError ? e : new AuthError('unknown', (e as Error)?.message);
      if (err.code === 'invalid_refresh_token') {
        await clearSession();
        onForcedLogout?.();
      }
      throw err;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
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

// 문서 §7 — 내 정보. 401(invalid_access_token) 이면 1회 갱신 후 재시도.
export async function loadMe(): Promise<AuthUser> {
  const s = await ensureFreshSession();
  try {
    return await authApi.me(s.accessToken);
  } catch (e) {
    if (e instanceof AuthError && (e.code === 'invalid_access_token' || e.code === 'missing_access_token')) {
      const r = await doRefresh();
      return authApi.me(r.accessToken);
    }
    throw e;
  }
}

// 문서 §7·§9.9 — 서버 응답과 무관하게 기기에서 두 토큰을 제거한다.
export async function logoutSession(): Promise<void> {
  const token = current?.refreshToken;
  try {
    if (token) await authApi.logout(token);
  } catch {
    /* 무시 — 로컬 정리는 반드시 수행 */
  } finally {
    await clearSession();
  }
}
