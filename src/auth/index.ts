// auth — 소셜 로그인 공개 API. 화면/스토어는 이 모듈만 import 한다.
import type { Provider } from './config';
import type { Profile } from '../data/db';
import type { AuthUser, StoredSession } from './types';
import { authApi, emailAuthApi } from './api';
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
// nickname 은 신규 소셜 가입에만 필요(백엔드 로드맵 §3.3) — 기존 계정 로그인이면 생략해도 된다는 서술이라
// 회원가입 화면에서 넘어온 요청에만 실어 보낸다. authorization code 는 1회용이라(문서 §8) 백엔드가
// "닉네임 필요"를 별도 왕복으로 요구하면 code 를 다시 받아야 하므로, 처음부터 동봉하는 편이 안전하다.
export async function socialLogin(provider: Provider, nickname?: string): Promise<StoredSession> {
  const res = await authorize(provider);
  const payload: { code: string; redirect_uri: string; code_verifier?: string; nickname?: string } = {
    code: res.code,
    redirect_uri: res.redirectUri,
  };
  if (res.codeVerifier) payload.code_verifier = res.codeVerifier; // PKCE 안 썼으면 필드 생략(문서 §2)
  const trimmedNickname = nickname?.trim();
  if (trimmedNickname) payload.nickname = trimmedNickname;
  const login = await authApi.oauth(provider, payload);
  return setSession(login);
}

// 이메일 로그인 — 성공하면 세션 저장까지 완료.
export async function emailLogin(email: string, password: string): Promise<StoredSession> {
  const login = await emailAuthApi.login({ email: email.trim().toLowerCase(), password });
  return setSession(login);
}

// 이메일 가입 — 백엔드 로드맵 §3.2: 인증 전에는 로그인이 막히므로 토큰을 바로 내주지 않는다고 가정.
// 성공해도 세션을 만들지 않는다(사용자는 인증 메일 확인 후 emailLogin 으로 들어온다).
export async function emailSignup(payload: { email: string; password: string; nickname: string }): Promise<void> {
  await emailAuthApi.signup({
    email: payload.email.trim().toLowerCase(),
    password: payload.password,
    nickname: payload.nickname.trim(),
  });
}

export async function resendVerification(email: string): Promise<void> {
  await emailAuthApi.resend({ email: email.trim().toLowerCase() });
}

// 이메일 인증 링크의 token 을 백엔드로 제출해 계정을 활성화한다. 세션은 만들지 않음
// (인증 후 사용자가 이메일/비밀번호로 emailLogin 하는 흐름 — §3.2).
export async function verifyEmail(token: string): Promise<void> {
  await emailAuthApi.verify({ token });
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
