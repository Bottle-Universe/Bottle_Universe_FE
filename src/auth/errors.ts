// auth/errors.ts — 인증 오류 코드 + 사용자 메시지 (백엔드 인증 계약 v0.2 §7).
// v0.2 오류 본문: { "error": { "code": "...", "message": "...", "fields"?: [...] } } — fields 는 validation_error 에만.
// 프론트는 error.code 로만 분기하고 message 문자열에 의존하지 않는다.
// v0.1 형식 { "detail": { "code" } } 과 FastAPI 기본 검증 오류(detail 배열)도 계속 받는다(구버전 서버 대비).

import { Platform } from 'react-native';
import { tr } from '../i18n';
import { EMAIL_AUTH_ENABLED } from './features';

export type AuthErrorCode =
  // ── 백엔드 v0.2 오류 계약 ──
  | 'invalid_redirect_uri' // 400 — 서버 redirect 허용 목록에 없음. provider 교환 전 거절이라 code 는 소모되지 않음
  | 'invalid_or_expired_verification_token' // 400 — 이메일 인증 링크 만료·사용됨 → 재발송
  | 'invalid_or_expired_signup_token' // 400/401 — 소셜 가입 대기 signup_token 만료·무효 → 소셜 로그인 재시작
  | 'oauth_exchange_failed' // 401 — 새 OAuth 로그인부터 재시작. refresh 금지
  | 'invalid_credentials' // 401 — 이메일 로그인 실패. refresh 금지
  | 'missing_access_token' // 401
  | 'invalid_access_token' // 401 — 보호 API 에서만 refresh 1회
  | 'invalid_refresh_token' // 401 — 토큰 삭제 후 재로그인
  | 'email_not_verified' // 403
  | 'user_unavailable' // 403 — 토큰 삭제, 자동 갱신 중단
  | 'email_already_registered' // 409 — 로그인 또는 인증 메일 재발송 안내
  | 'account_exists_with_different_method' // 409 — 같은 이메일의 기존 계정 존재(자동 연결 차단, existing_providers 안내)
  | 'nickname_already_taken' // 409 — NFKC·대소문자 무시 전체 고유
  | 'social_account_conflict' // 409
  | 'nickname_required' // 422 — 신규 소셜 가입. 닉네임 입력 후 "새 code 로" 재시도
  | 'invalid_nickname' // 422 — 2~20자, 한글 완성형·영문·숫자·밑줄
  | 'validation_error' // 422 — error.fields 에 위치·유형
  | 'not_found' // 404
  | 'method_not_allowed' // 405
  | 'internal_server_error' // 500 — 무한 재시도 금지
  | 'auth_temporarily_unavailable' // 503 — 로그인 사전 검사 잠금 초과 등 일시 지연 → 잠시 후 재시도
  | 'email_delivery_failed' // 503 — 가입 계정은 이미 생겼을 수 있음 → 가입 반복 대신 재발송
  | 'provider_revoke_failed' // 503 — 연결된 로그인 서비스 해제 일시 실패(로컬 삭제 중단 → 재시도 안내, 계정 보존)
  | 'provider_revoke_misconfigured' // 500 — 서버 해제 설정 오류(자동 재시도 금지 → 고객센터 안내, 계정 보존)
  // ── 프론트 전용 ──
  | 'network_error'
  | 'deletion_unconfirmed' // DELETE 응답 미확인(네트워크 오류 등) — 로컬 데이터 보존 후 재로그인 확인 안내
  | 'storage_error' // 기기 저장소 쓰기 실패로 요청을 안전하게 시작할 수 없음
  | 'cancelled' // 사용자가 브라우저에서 로그인 취소
  | 'session_changed' // 요청 중 계정이 로그아웃되거나 다른 계정으로 전환됨
  | 'state_mismatch' // CSRF state 불일치 (프론트 검증 실패)
  | 'config_missing' // client id 미설정, 운영 빌드에서 http API 주소
  | 'unknown';

// validation_error 의 잘못된 필드 — v0.2 error.fields 의 location(예 ['body','email'])·type(예 'string_too_short').
// 입력 원문은 서버가 돌려주지 않는다.
export interface AuthErrorField { location: (string | number)[]; type: string }

export type ExistingAuthProvider = 'apple' | 'email' | 'google' | 'kakao';
const KNOWN_PROVIDERS: readonly ExistingAuthProvider[] = ['apple', 'email', 'google', 'kakao'];

export interface AvailableAuthMethodsOptions {
  platformOS?: string;
  emailAuthEnabled?: boolean;
}

export interface AuthErrorMessageOptions extends AvailableAuthMethodsOptions {
  // 'login' = 로그인·가입 경로(과도기 호환: 로그인 응답에 provider_revoke_failed 가 내려와도 탈퇴 문구 대신 일반 일시 오류로 안내)
  flow?: 'default' | 'login';
}

// 현재 플랫폼·빌드에서 로그인 화면에 실제로 노출되는 수단 목록.
// Apple: iOS 전용(SocialButton.tsx AppleSignInButton), Email: EMAIL_AUTH_ENABLED(features.ts), Google·Kakao: 항상 노출.
export function availableAuthProviders(opts: AvailableAuthMethodsOptions = {}): ExistingAuthProvider[] {
  const os = opts.platformOS ?? Platform.OS;
  const emailOn = opts.emailAuthEnabled ?? EMAIL_AUTH_ENABLED;
  const out: ExistingAuthProvider[] = [];
  if (os === 'ios') out.push('apple');
  if (emailOn) out.push('email');
  out.push('google', 'kakao');
  return out;
}

// 서버가 알려준 existing_providers 와 현재 앱에서 실제로 쓸 수 있는 수단의 교집합.
export function usableExistingProviders(
  providers: readonly ExistingAuthProvider[],
  opts: AvailableAuthMethodsOptions = {},
): ExistingAuthProvider[] {
  const allowed = new Set(availableAuthProviders(opts));
  return providers.filter((p) => allowed.has(p));
}

export class AuthError extends Error {
  code: AuthErrorCode;
  status: number | null;
  fields: AuthErrorField[];
  signupToken: string | null;
  existingProviders: ExistingAuthProvider[];
  constructor(
    code: AuthErrorCode,
    message?: string,
    status: number | null = null,
    fields: AuthErrorField[] = [],
    signupToken: string | null = null,
    existingProviders: ExistingAuthProvider[] = [],
  ) {
    super(code === 'account_exists_with_different_method' ? code : (message || code));
    this.name = 'AuthError';
    this.code = code;
    this.status = status;
    this.fields = fields;
    this.signupToken = signupToken;
    this.existingProviders = existingProviders;
  }
}

// error.existing_providers 에서 알려진 로그인 수단만 추출한다(알 수 없는 값·비문자열은 무시, 중복 제거).
function toExistingProviders(v: unknown): ExistingAuthProvider[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<ExistingAuthProvider>();
  const out: ExistingAuthProvider[] = [];
  for (const item of v) {
    if (typeof item !== 'string') continue;
    const normalized = item.trim().toLowerCase() as ExistingAuthProvider;
    if ((KNOWN_PROVIDERS as readonly string[]).includes(normalized) && !seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
    }
  }
  return out;
}

// error.fields(v0.2) 또는 FastAPI 기본 detail 배열([{loc, type}])에서 필드 목록을 꺼낸다. 모양이 다르면 버린다.
function toFields(v: unknown, locKey: 'location' | 'loc'): AuthErrorField[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((f) => {
    const o = f as Record<string, unknown> | null;
    const loc = o?.[locKey];
    return Array.isArray(loc) && typeof o?.type === 'string'
      ? [{ location: loc.filter((x): x is string | number => typeof x === 'string' || typeof x === 'number'), type: o.type }]
      : [];
  });
}

// 잘못된 필드 이름(location 의 마지막 문자열 요소) — 'email', 'password', 'nickname' 등
const fieldNames = (fields: AuthErrorField[]): Set<string> =>
  new Set(fields.map((f) => [...f.location].reverse().find((x): x is string => typeof x === 'string') ?? ''));

const KNOWN: AuthErrorCode[] = [
  'invalid_redirect_uri',
  'invalid_or_expired_verification_token',
  'invalid_or_expired_signup_token',
  'oauth_exchange_failed',
  'invalid_credentials',
  'missing_access_token',
  'invalid_access_token',
  'invalid_refresh_token',
  'email_not_verified',
  'user_unavailable',
  'email_already_registered',
  'account_exists_with_different_method',
  'nickname_already_taken',
  'social_account_conflict',
  'nickname_required',
  'invalid_nickname',
  'validation_error',
  'not_found',
  'method_not_allowed',
  'internal_server_error',
  'auth_temporarily_unavailable',
  'email_delivery_failed',
  'provider_revoke_failed',
  'provider_revoke_misconfigured',
];

// 미등록 오류 코드라도 HTTP 5xx 응답이면 일반 로그인 실패('unknown') 대신 서버 일시 오류('internal_server_error')로 폴백한다.
const normalizeCode = (c: string, status?: number): AuthErrorCode =>
  (KNOWN as string[]).includes(c)
    ? (c as AuthErrorCode)
    : status !== undefined && status >= 500
      ? 'internal_server_error'
      : 'unknown';

// { code: string, message?: string, fields?, signup_token?, existing_providers? } 모양인지 확인 — error 와 detail 두 봉투에 공용.
const coded = (v: unknown): {
  code: string;
  message?: string;
  fields: AuthErrorField[];
  signupToken: string | null;
  existingProviders: ExistingAuthProvider[];
} | null => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const d = v as {
    code?: unknown;
    message?: unknown;
    fields?: unknown;
    signup_token?: unknown;
    existing_providers?: unknown;
  };
  if (typeof d.code !== 'string') return null;
  const signupToken = typeof d.signup_token === 'string' && d.signup_token.trim() ? d.signup_token.trim() : null;
  return {
    code: d.code,
    message: typeof d.message === 'string' ? d.message : undefined,
    fields: toFields(d.fields, 'location'),
    signupToken,
    existingProviders: toExistingProviders(d.existing_providers),
  };
};

// 오류 본문 → AuthError. 토큰/코드는 메시지·로그에 절대 담지 않는다(signup_token 은 별도 필드로만 보관).
// context: 'oauth'(기본) = /oauth,/refresh,/me,/logout, 'email' = /email/* — 본문 없는 응답(프록시 오류 등)의
// status fallback 만 엔드포인트별로 다르다(예: 401 = 만료 토큰 vs 잘못된 비밀번호).
export function toAuthError(status: number, body: unknown, context: 'oauth' | 'email' = 'oauth'): AuthError {
  const payload = body as { detail?: unknown; error?: unknown; signup_token?: unknown } | null;
  const detail = payload?.detail;
  const topSignup = typeof payload?.signup_token === 'string' && payload.signup_token.trim() ? payload.signup_token.trim() : null;
  const errObj = coded(payload?.error);
  const c = errObj ?? coded(detail);
  if (c) {
    const code = normalizeCode(c.code, status);
    // account_exists_with_different_method 는 error.existing_providers 와 고정 문구만 사용하고 서버 원문 message 는 저장하지 않는다.
    if (code === 'account_exists_with_different_method') {
      const providers = errObj ? errObj.existingProviders : [];
      return new AuthError(code, code, status, [], null, providers);
    }
    return new AuthError(code, c.message ?? c.code, status, c.fields, c.signupToken ?? topSignup);
  }
  if (status === 422) return new AuthError('validation_error', '요청 검증 오류', status, toFields(detail, 'loc'));
  if (context === 'email') {
    if (status === 401) return new AuthError('invalid_credentials', '이메일 또는 비밀번호가 올바르지 않습니다.', status);
    if (status === 403) return new AuthError('email_not_verified', '이메일 인증이 필요합니다.', status);
    if (status === 409) return new AuthError('email_already_registered', '이미 가입된 이메일입니다.', status);
  } else {
    if (status === 401) return new AuthError('invalid_access_token', 'unauthorized', status);
    if (status === 403) return new AuthError('user_unavailable', 'forbidden', status);
    if (status === 409) return new AuthError('social_account_conflict', 'conflict', status);
  }
  if (status >= 500) return new AuthError('internal_server_error', `HTTP ${status}`, status);
  return new AuthError('unknown', typeof detail === 'string' ? detail : `HTTP ${status}`, status);
}

// validation_error → 어느 입력을 고쳐야 하는지 안내(v0.2 §7 "error.fields 로 필드 확인").
// 다시 시도해도 같은 결과라 "다시 시도" 대신 고칠 항목을 알려 준다. 알 수 없는 필드면 일반 문구.
function validationMessage(fields: AuthErrorField[]): string {
  const names = fieldNames(fields);
  if (names.has('email')) return tr('Please check the email address format.', '이메일 주소 형식을 확인해 주세요.');
  if (names.has('password')) return tr('Please check the password length: 10–128 characters to sign up, up to 128 to log in.', '비밀번호 길이를 확인해 주세요. 가입은 10~128자, 로그인은 128자 이하입니다.');
  if (names.has('nickname')) return tr('Nicknames must be 2–20 characters: Korean, English letters, numbers, or underscores (_).', '닉네임은 2~20자의 한글·영문·숫자·밑줄(_)만 사용할 수 있어요.');
  if (names.has('display_name')) return tr('Display names must be 1–100 characters.', '표시 이름은 1~100자로 입력해 주세요.');
  if (names.has('token')) return tr('The verification link is invalid. Request a new verification email from the login screen.', '인증 링크가 올바르지 않습니다. 로그인 화면에서 인증 메일을 다시 받아 주세요.');
  return tr('We couldn’t process your input. Please check what you entered.', '입력값을 처리하지 못했습니다. 입력 내용을 확인해 주세요.');
}

function existingProviderLabel(p: ExistingAuthProvider): string {
  switch (p) {
    case 'email': return tr('Email', '이메일');
    case 'google': return 'Google';
    case 'kakao': return tr('Kakao', '카카오');
    case 'apple': return 'Apple';
  }
}

function differentMethodMessage(providers: ExistingAuthProvider[], opts?: AvailableAuthMethodsOptions): string {
  if (providers.length === 0) {
    return tr(
      'An account already exists with a different sign-in method. Please sign in using your existing login method.',
      '이미 다른 방식으로 가입된 계정이 있어요. 기존 로그인 방식으로 다시 로그인해 주세요.',
    );
  }
  const usable = usableExistingProviders(providers, opts);
  if (usable.length > 0) {
    const joined = usable.map(existingProviderLabel).join(', ');
    return tr(
      `An account already exists with ${joined}. Please sign in using your existing login method.`,
      `이미 ${joined}로 가입된 계정이 있어요. 기존 로그인 방식으로 다시 로그인해 주세요.`,
    );
  }
  return tr(
    'An account already exists with a different sign-in method that isn’t available in this app. Please contact support.',
    '이미 다른 방식으로 가입된 계정이 있어요. 지금 앱에서는 해당 방식으로 로그인할 수 없어요. 고객지원으로 문의해 주세요.',
  );
}

// 현재 빌드·플랫폼에서 쓸 수 있는 로그인 수단이 없어 고객지원 안내 버튼을 함께 보여야 하는 오류인지.
export function authErrorNeedsSupport(e: unknown, opts: AvailableAuthMethodsOptions = {}): boolean {
  if (!(e instanceof AuthError)) return false;
  if (e.code === 'provider_revoke_misconfigured') return true;
  if (e.code === 'account_exists_with_different_method') {
    return e.existingProviders.length > 0 && usableExistingProviders(e.existingProviders, opts).length === 0;
  }
  return false;
}

function temporarilyUnavailableMessage(): string {
  return tr(
    'Sign-in is temporarily unavailable. Please try again shortly.',
    '로그인 처리가 일시적으로 지연되고 있어요. 잠시 후 다시 시도해 주세요.',
  );
}

// 사용자 노출 메시지(현재 언어) — v0.2 §7 "프론트 처리" 열 기반. 백엔드 message 는 노출하지 않는다.
export function authErrorMessage(e: AuthError, opts?: AuthErrorMessageOptions): string {
  switch (e.code) {
    case 'cancelled':
      return tr('Sign-in was cancelled.', '로그인이 취소되었습니다.');
    case 'state_mismatch':
      return tr('Security check failed. Please start over.', '보안 검증에 실패했습니다. 처음부터 다시 시도해 주세요.');
    case 'config_missing':
    case 'invalid_redirect_uri':
      return tr('Sign-in isn’t configured correctly. Please contact the administrator.', '로그인 설정이 올바르지 않습니다. 관리자에게 문의해 주세요.'); // client id·redirect 허용 목록·운영 빌드 http 주소
    case 'oauth_exchange_failed':
      return tr('Social sign-in failed. Please wait a moment and start over.', '소셜 인증에 실패했습니다. 잠시 후 처음부터 다시 시도해 주세요.');
    case 'missing_access_token':
    case 'invalid_access_token':
    case 'invalid_refresh_token':
      return tr('Your session has expired. Please log in again.', '세션이 만료되었습니다. 다시 로그인해 주세요.');
    case 'user_unavailable':
      return tr('This account is currently unavailable.', '현재 사용할 수 없는 계정입니다.');
    case 'social_account_conflict':
      return tr('Something went wrong linking your account. Please try again shortly.', '계정 연결 중 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.');
    case 'account_exists_with_different_method':
      return differentMethodMessage(e.existingProviders, opts);
    case 'validation_error':
      return validationMessage(e.fields);
    case 'not_found':
    case 'method_not_allowed':
      return tr('We couldn’t process the request. Please try again.', '요청을 처리하지 못했습니다. 다시 시도해 주세요.');
    case 'internal_server_error':
      return tr('The server is having a temporary problem. Please try again shortly.', '서버에 일시적인 문제가 있습니다. 잠시 후 다시 시도해 주세요.');
    case 'auth_temporarily_unavailable':
      return temporarilyUnavailableMessage();
    case 'network_error':
      return tr('Please check your network connection.', '네트워크 연결을 확인해 주세요.');
    case 'invalid_credentials':
      return tr('Incorrect email or password.', '이메일 또는 비밀번호가 올바르지 않습니다.');
    case 'email_not_verified':
      return tr('Email verification is required. Check your inbox for the verification link.', '이메일 인증이 필요합니다. 받은 편지함의 인증 링크를 확인해 주세요.');
    case 'email_already_registered':
      return tr('This email is already registered. Log in or request a new verification email.', '이미 가입된 이메일입니다. 로그인하거나 인증 메일을 다시 받아 주세요.');
    case 'invalid_or_expired_verification_token':
      return tr('The verification link has expired or was already used. Request a new one from the login screen.', '인증 링크가 만료되었거나 이미 사용되었습니다. 로그인 화면에서 인증 메일을 다시 받아 주세요.');
    case 'invalid_or_expired_signup_token':
      return tr('Sign-up session expired. Please sign in again.', '가입 대기 시간이 만료되었습니다. 소셜 로그인을 다시 시도해 주세요.');
    case 'email_delivery_failed':
      return tr('We couldn’t send the verification email. Please tap Resend verification email in a moment.', '인증 메일을 보내지 못했습니다. 잠시 후 인증 메일 재발송을 눌러 주세요.');
    case 'provider_revoke_failed':
      // 과도기 호환: 로그인 경로에서 서버가 503 provider_revoke_failed 를 내려줘도 탈퇴 안내 대신 일반 일시 오류로 표시한다.
      if (opts?.flow === 'login') return temporarilyUnavailableMessage();
      return tr(
        'A temporary error occurred while disconnecting your linked sign-in service. Your account has been kept safe — please try again.',
        '연결된 로그인 서비스 해제 중 일시적인 오류가 발생했어요. 계정은 그대로 보존되었으니 잠시 후 다시 시도해 주세요.',
      );
    case 'provider_revoke_misconfigured':
      return tr(
        'Account deletion is temporarily unavailable due to a server configuration issue. Your account has been kept safe — please contact support.',
        '서버 설정 오류로 지금 회원 탈퇴를 처리할 수 없어요. 계정은 그대로 보존되었으니 고객센터로 문의해 주세요.',
      );
    case 'deletion_unconfirmed':
      return tr(
        'We couldn’t confirm whether account deletion completed. Your local data was kept safe — please sign in again to check.',
        '탈퇴 처리 결과를 확인하지 못했어요. 기기 데이터는 그대로 두었으니 다시 로그인해 확인해 주세요.',
      );
    case 'storage_error':
      return tr(
        'Couldn’t start account deletion because device storage is unavailable. Please try again.',
        '기기 저장소 오류로 탈퇴를 시작하지 못했어요. 잠시 후 다시 시도해 주세요.',
      );
    case 'session_changed':
      return tr('Your account session changed, so the request was cancelled.', '계정 세션이 변경되어 요청이 중단되었어요.');
    case 'nickname_required':
      // 정상 흐름(첫 시도)에서는 이 메시지가 안 뜬다(SocialNicknameScreen 이 조용히 뜸) —
      // 닉네임을 이미 보냈는데도 이 코드가 다시 나온 예외적인 경우에만 노출된다.
      return tr('Couldn’t set your nickname. Please try again shortly.', '닉네임 설정에 실패했습니다. 잠시 후 다시 시도해 주세요.');
    case 'nickname_already_taken':
      return tr('That nickname is already taken. Please choose another.', '이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해 주세요.');
    case 'invalid_nickname':
      return tr('Nicknames must be 2–20 characters: Korean, English letters, numbers, or underscores (_).', '닉네임은 2~20자의 한글·영문·숫자·밑줄(_)만 사용할 수 있어요.');
    default:
      if (e.status !== null && e.status >= 500) {
        return tr('The server is having a temporary problem. Please try again shortly.', '서버에 일시적인 문제가 있습니다. 잠시 후 다시 시도해 주세요.');
      }
      return tr('Something went wrong while signing in.', '로그인 중 오류가 발생했습니다.');
  }
}
