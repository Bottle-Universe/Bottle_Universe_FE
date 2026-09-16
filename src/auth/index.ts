// auth — 소셜 로그인 공개 API. 화면/스토어는 이 모듈만 import 한다.
import type { Provider } from './config';
import type { Profile } from '../data/db';
import type { AuthUser, StoredSession } from './types';
import { authApi } from './api';
import { authorize } from './social';
import { setSession } from './session';
import { AuthError, authErrorMessage } from './errors';

export type { Provider } from './config';
export { isProviderConfigured } from './config';
export type { AuthUser, LoginResponse, StoredSession } from './types';
export { AuthError } from './errors';
export type { AuthErrorCode } from './errors';
export {
  restoreSession,
  getSession,
  ensureFreshSession,
  getValidAccessToken,
  loadMe,
  logoutSession as logout,
  setForcedLogoutHandler,
} from './session';

// 소셜 로그인 전체 흐름: 브라우저에서 code 받기 → 백엔드 교환 → 세션 저장.
export async function socialLogin(provider: Provider): Promise<StoredSession> {
  const res = await authorize(provider);
  const payload: { code: string; redirect_uri: string; code_verifier?: string } = {
    code: res.code,
    redirect_uri: res.redirectUri,
  };
  if (res.codeVerifier) payload.code_verifier = res.codeVerifier; // PKCE 안 썼으면 필드 생략(문서 §2)
  const login = await authApi.oauth(provider, payload);
  return setSession(login);
}

// 인증 API 의 user → 앱 Profile. 기존 프로필과 sub(UUID)가 같으면 가입일(joined)을 유지.
export function toProfile(u: AuthUser, prev?: Profile | null): Profile {
  const keepJoined = prev && prev.sub === u.id ? prev.joined : Date.now();
  return {
    name: (u.display_name || u.email || 'Explorer').trim() || 'Explorer',
    email: u.email ?? undefined,
    joined: keepJoined,
    sub: u.id,
  };
}

export const errorMessage = (e: unknown): string =>
  e instanceof AuthError ? authErrorMessage(e) : '로그인 중 오류가 발생했습니다.';

export const errorCode = (e: unknown): string | null => (e instanceof AuthError ? e.code : null);
