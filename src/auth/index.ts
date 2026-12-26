// auth — 소셜 로그인 공개 API. 화면/스토어는 이 모듈만 import 한다.
import type { Provider } from './config';
import type { Profile } from '../data/db';
import type { AuthUser, LoginResponse, StoredSession } from './types';
import { authApi, emailAuthApi } from './api';
import { authorize } from './social';
import type { AuthorizeOptions } from './social';
import { authorizeApple } from './apple';
import { setSession } from './session';
import { AuthError, authErrorMessage, authErrorNeedsSupport } from './errors';
import type { AuthErrorMessageOptions, AvailableAuthMethodsOptions } from './errors';
import { tr } from '../i18n';

export type { Provider } from './config';
export type SocialProvider = Provider | 'apple';
export { isProviderConfigured } from './config';
export type { AuthUser, LoginResponse, StoredSession } from './types';
export { AuthError, availableAuthProviders, usableExistingProviders, authErrorNeedsSupport } from './errors';
export type { AuthErrorCode, ExistingAuthProvider, AvailableAuthMethodsOptions, AuthErrorMessageOptions } from './errors';
export { runAuthExclusive } from './mutex';
export { clearPendingSignup, loadPendingSignup, savePendingSignup } from './storage';
export {
  restoreSession,
  getSession,
  getSessionEpoch,
  getSessionSnapshot,
  ensureFreshSession,
  getValidAccessToken,
  loadMe,
  authorizedFetch,
  logoutSession as logout,
  deleteAccountSession as deleteAccount,
  setForcedLogoutHandler,
} from './session';
export type { SessionSnapshot, DeleteAccountTarget, DeleteAccountSessionResult } from './session';
export {
  loadPendingDeletion,
  clearPendingDeletion,
  clearUnconfirmedDeletionForUser,
  deleteAccountErrorAction,
  discardUnconfirmedLocalData,
  finalizeAccountCleanup,
  runAccountDeletion,
  recoverPendingDeletion,
} from './deletion';
export type {
  DeleteAccountErrorAction,
  PendingDeletionRecord,
  AccountCleanupResult,
  RunAccountDeletionResult,
  PendingDeletionRecoveryResult,
} from './deletion';
export {
  isAppCacheFileUri,
  deleteAppCacheFileUri,
  cleanupTempFileUri,
  trackTempFileUri,
  untrackTempFileUri,
  getTrackedTempFiles,
  clearTrackedTempFilesMemory,
  deleteTempFilesForAccount,
} from './tempFiles';

// 소셜 로그인 전체 흐름: 브라우저에서 code 받기 → 백엔드 교환 → 세션 저장.
// nickname 은 요청 JSON 최상위 필드(백엔드 확정) — 신규 소셜 가입에는 필수, 기존 계정이면 생략 가능.
// 닉네임 없이 보낸 신규 가입은 422 nickname_required 로 거절되는데, 그 시점에 authorization code 는 이미
// 소모돼(1회용, 문서 §8) 닉네임을 받은 뒤 브라우저 로그인을 처음부터 다시 해서 새 code 를 받아야 한다.
// 그 재연동은 opts.reauth 로 호출해 계정 선택 화면을 생략한다(social.ts AuthorizeOptions).
export interface AppleFullNameCache {
  user: string; // Apple cred.user(sub)
  fullName: string;
}

// 세션을 저장하기 직전에 부른다 — 여기서 먼저 적어 둔 것은 세션만 저장된 채 앱이 꺼져도 남는다
export type BeforeSave = (user: AuthUser) => Promise<void>;
export interface SocialLoginOptions extends AuthorizeOptions {
  appleFullName?: AppleFullNameCache; // 현재 가입 재시도(reauth) + 동일 Apple 사용자(user/sub)일 때만 폴백
  onAppleFullName?: (cache: AppleFullNameCache) => void;
  beforeSave?: BeforeSave;
}

async function enter(login: LoginResponse, beforeSave?: BeforeSave): Promise<StoredSession> {
  await beforeSave?.(login.user);
  return setSession(login);
}

export async function socialLogin(provider: SocialProvider, nickname?: string, opts: SocialLoginOptions = {}): Promise<StoredSession> {
  const trimmedNickname = nickname?.trim();
  if (provider === 'apple') {
    const res = await authorizeApple();
    if (res.fullName && res.user) opts.onAppleFullName?.({ user: res.user, fullName: res.fullName });
    // Apple 은 최초 인증 1회에만 fullName 을 돌려준다 — 현재 가입 재시도(reauth)이면서 동일 Apple 사용자(user)일 때만 폴백한다.
    const sameUserFallback = opts.reauth && opts.appleFullName && opts.appleFullName.user === res.user
      ? opts.appleFullName.fullName.trim()
      : undefined;
    const fullName = res.fullName || sameUserFallback;
    const payload: {
      identity_token: string;
      authorization_code: string;
      nonce: string;
      full_name?: string;
      nickname?: string;
    } = {
      identity_token: res.identityToken,
      authorization_code: res.authorizationCode,
      nonce: res.nonce,
    };
    if (fullName) payload.full_name = fullName.slice(0, 100);
    if (trimmedNickname) payload.nickname = trimmedNickname;
    return enter(await authApi.appleOAuth(payload), opts.beforeSave);
  }
  const res = await authorize(provider, opts);
  const payload: { code: string; redirect_uri: string; code_verifier?: string; nickname?: string } = {
    code: res.code,
    redirect_uri: res.redirectUri,
  };
  if (res.codeVerifier) payload.code_verifier = res.codeVerifier; // PKCE 안 썼으면 필드 생략(문서 §2)
  if (trimmedNickname) payload.nickname = trimmedNickname;
  return enter(await authApi.oauth(provider, payload), opts.beforeSave);
}

// 소셜 신규 가입 2단계 — 1차 로그인에서 받은 signup_token 과 닉네임으로 재로그인 없이 가입 완료.
export async function completeSocialSignup(signupToken: string, nickname: string, beforeSave?: BeforeSave): Promise<StoredSession> {
  return enter(await authApi.oauthComplete({ signup_token: signupToken, nickname: nickname.trim() }), beforeSave);
}

// 이메일 로그인 — 성공하면 세션 저장까지 완료.
export async function emailLogin(email: string, password: string): Promise<StoredSession> {
  const login = await emailAuthApi.login({ email: email.trim().toLowerCase(), password });
  return setSession(login);
}

// 이메일 가입 — v0.2 §5: 202, 토큰 없음(인증 전 로그인 차단). 성공해도 세션을 만들지 않는다
// (사용자는 인증 링크를 열면 verifyEmail 로 바로 로그인된다).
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

// 이메일 인증 링크의 token 을 백엔드로 제출 — v0.2 §5: 성공 응답이 로그인 응답과 같아 즉시 로그인(세션 저장).
// token 은 링크 파서가 이미 decode 한 값을 그대로 보낸다(다시 decode 하지 않는다).
export async function verifyEmail(token: string): Promise<StoredSession> {
  const login = await emailAuthApi.verify({ token });
  return setSession(login);
}

// 인증 API 의 user → 앱 Profile. 기존 프로필과 sub(UUID)가 같으면 가입일(joined)을 유지.
// 표시 이름은 nickname 우선 — 백엔드는 항상 내려주지만, nickname 도입 전에 저장된 세션의 user 에는 없을 수 있어
// (앱 시작 시 loadMe 가 갱신하기 전까지) display_name → email 순으로 폴백한다.
export function toProfile(u: AuthUser, prev?: Profile | null): Profile {
  const keepJoined = prev && prev.sub === u.id ? prev.joined : Date.now();
  return {
    name: (u.nickname || u.display_name || u.email || 'Explorer').trim() || 'Explorer',
    email: u.email ?? undefined,
    joined: keepJoined,
    sub: u.id,
  };
}

export const errorMessage = (e: unknown, opts?: AuthErrorMessageOptions): string =>
  e instanceof AuthError ? authErrorMessage(e, opts) : tr('Something went wrong while signing in.', '로그인 중 오류가 발생했습니다.');

export const errorNeedsSupport = (e: unknown, opts?: AvailableAuthMethodsOptions): boolean =>
  authErrorNeedsSupport(e, opts);

export const errorCode = (e: unknown): string | null => (e instanceof AuthError ? e.code : null);

export const signupTokenOf = (e: unknown): string | null => (e instanceof AuthError ? e.signupToken : null);
