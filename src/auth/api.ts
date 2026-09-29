// auth/api.ts — Bottle Universe 인증 API 클라이언트 (문서 §3–§7).
// 규칙: authorization code, provider token, BU 토큰을 URL query·분석 이벤트·로그에 남기지 않는다(문서 §3).
import { AUTH_API_URL, isInsecureAuthApi } from './config';
import type { Provider } from './config';
import type {
  AuthUser,
  EmailLoginPayload,
  EmailResendPayload,
  EmailSignupPayload,
  EmailSignupResponse,
  EmailVerifyPayload,
  EmailVerifyResponse,
  LoginResponse,
} from './types';
import { AuthError, toAuthError } from './errors';

const TIMEOUT_MS = 15000;

interface Req {
  method: 'GET' | 'POST';
  path: string;
  body?: unknown;
  accessToken?: string;
  context?: 'oauth' | 'email'; // 401/403/409 의 fallback 오류 코드를 엔드포인트별로 구분(errors.ts 참고)
}

async function http<T>({ method, path, body, accessToken, context = 'oauth' }: Req): Promise<T> {
  // 문서 §3 — 운영 빌드에서 http 주소면 code·토큰을 평문으로 보내기 전에 막는다.
  if (isInsecureAuthApi()) throw new AuthError('config_missing', 'auth API must use HTTPS in release builds');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(AUTH_API_URL + path, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
  } catch (e) {
    throw new AuthError('network_error', (e as Error)?.message || 'network error');
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text().catch(() => '');
  const data = text ? safeJson(text) : null;
  if (!res.ok) throw toAuthError(res.status, data, context);
  return data as T;
}

const safeJson = (t: string): unknown => {
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
};

export const authApi = {
  // 문서 §4/§5 — provider authorization code → BU access/refresh (최초 호출은 가입+로그인).
  // nickname 은 신규 소셜 가입에만 필수(기존 계정은 생략) — 백엔드 확정: code/redirect_uri 와 같은 JSON 최상위 필드.
  // code_verifier 는 PKCE 를 쓴 경우에만 포함한다(임의 문자열 금지).
  oauth: (provider: Provider, payload: { code: string; redirect_uri: string; code_verifier?: string; nickname?: string }) =>
    http<LoginResponse>({ method: 'POST', path: `/v1/auth/oauth/${provider}`, body: payload }),

  // 문서 §7 — 내 정보 조회
  me: (accessToken: string) => http<AuthUser>({ method: 'GET', path: '/v1/auth/me', accessToken }),

  // 문서 §7 — refresh 회전(기존 refresh 는 즉시 폐기, 새 access/refresh 반환)
  refresh: (refreshToken: string) =>
    http<LoginResponse>({ method: 'POST', path: '/v1/auth/refresh', body: { refresh_token: refreshToken } }),

  // 문서 §7 — 로그아웃(서버측 refresh 폐기)
  logout: (refreshToken: string) =>
    http<{ message: string }>({ method: 'POST', path: '/v1/auth/logout', body: { refresh_token: refreshToken } }),
};

// 이메일 가입/로그인 (백엔드 로드맵 §3.2). 요청/응답 스키마는 서술로부터 추정 — types.ts 상단 주석 참고.
export const emailAuthApi = {
  signup: (payload: EmailSignupPayload) =>
    http<EmailSignupResponse>({ method: 'POST', path: '/v1/auth/email/signup', body: payload, context: 'email' }),
  resend: (payload: EmailResendPayload) =>
    http<EmailSignupResponse>({ method: 'POST', path: '/v1/auth/email/resend', body: payload, context: 'email' }),
  verify: (payload: EmailVerifyPayload) =>
    http<EmailVerifyResponse>({ method: 'POST', path: '/v1/auth/email/verify', body: payload, context: 'email' }),
  // 로그인 성공 응답은 OAuth 와 동일한 토큰 계약이라고 가정(백엔드 로드맵 §3.4 "BU 토큰" 공통 정책).
  login: (payload: EmailLoginPayload) =>
    http<LoginResponse>({ method: 'POST', path: '/v1/auth/email/login', body: payload, context: 'email' }),
};
