// auth/api.ts — Bottle Universe 인증 API 클라이언트 (문서 §3–§7).
// 규칙: authorization code, provider token, BU 토큰을 URL query·분석 이벤트·로그에 남기지 않는다(문서 §3).
import { AUTH_API_URL, isInsecureAuthApi } from './config';
import type { Provider } from './config';
import type {
  AuthUser,
  EmailAcceptedResponse,
  EmailLoginPayload,
  EmailResendPayload,
  EmailSignupPayload,
  EmailVerifyPayload,
  LoginResponse,
} from './types';
import { AuthError, toAuthError } from './errors';

let defaultTimeoutMs = 15000;

export function setAuthHttpTimeoutForTest(ms: number): void {
  defaultTimeoutMs = ms;
}

// AbortController 시그널이 발동하면 본문 읽기(res.text)가 멈춰 있더라도 즉시 중단한다.
function readTextWithAbort(res: Response, signal: AbortSignal): Promise<string> {
  if (signal.aborted) return Promise.reject(new Error('aborted'));
  return new Promise<string>((resolve, reject) => {
    const onAbort = () => reject(new Error('response body timeout'));
    signal.addEventListener('abort', onAbort, { once: true });
    res.text().then(
      (txt) => {
        signal.removeEventListener('abort', onAbort);
        resolve(txt);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

interface Req {
  method: 'GET' | 'POST' | 'DELETE';
  path: string;
  body?: unknown;
  accessToken?: string;
  context?: 'oauth' | 'email'; // 401/403/409 의 fallback 오류 코드를 엔드포인트별로 구분(errors.ts 참고)
  expectedStatus?: number; // 지정 시 정확히 해당 HTTP 상태 코드일 때만 성공으로 인정
  timeoutMs?: number;
}

async function http<T>({ method, path, body, accessToken, context = 'oauth', expectedStatus, timeoutMs }: Req): Promise<T> {
  // 문서 §3 — 운영 빌드에서 http 주소면 code·토큰을 평문으로 보내기 전에 막는다.
  if (isInsecureAuthApi()) throw new AuthError('config_missing', 'auth API must use HTTPS in release builds');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs ?? defaultTimeoutMs);
  let res: Response;
  let text = '';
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
    // 헤더 수신 후 본문이 멈추더라도 동일 AbortController 타이머가 종료시킨다.
    text = await readTextWithAbort(res, ctrl.signal);
  } catch (e) {
    throw new AuthError('network_error', (e as Error)?.message || 'network error');
  } finally {
    clearTimeout(timer);
  }

  const data = text ? safeJson(text) : null;
  if (!res.ok) throw toAuthError(res.status, data, context);
  if (expectedStatus !== undefined && res.status !== expectedStatus) {
    throw new AuthError('internal_server_error', `unexpected status ${res.status}`, res.status);
  }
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

  // App Store 4.8 — Sign in with Apple (identity_token + authorization_code + raw nonce)
  appleOAuth: (payload: {
    identity_token: string;
    authorization_code: string;
    nonce: string;
    full_name?: string;
    nickname?: string;
  }) => http<LoginResponse>({ method: 'POST', path: '/v1/auth/oauth/apple', body: payload }),

  // 소셜 신규 가입 완료 — 422 nickname_required 시 받은 단기 signup_token + nickname 으로 재로그인 없이 가입 마무리
  oauthComplete: (payload: { signup_token: string; nickname: string }) =>
    http<LoginResponse>({ method: 'POST', path: '/v1/auth/oauth/complete', body: payload }),

  // 문서 §7 — 내 정보 조회
  me: (accessToken: string) => http<AuthUser>({ method: 'GET', path: '/v1/auth/me', accessToken }),

  // 문서 §7 — refresh 회전(기존 refresh 는 즉시 폐기, 새 access/refresh 반환)
  refresh: (refreshToken: string) =>
    http<LoginResponse>({ method: 'POST', path: '/v1/auth/refresh', body: { refresh_token: refreshToken } }),

  // 문서 §7 — 로그아웃(서버측 refresh 폐기)
  logout: (refreshToken: string) =>
    http<{ message: string }>({ method: 'POST', path: '/v1/auth/logout', body: { refresh_token: refreshToken } }),

  // App Store 5.1.1(v) — 회원 탈퇴(계정·연관 데이터 삭제 및 토큰 폐기, 정확히 204 No Content 만 성공 인정)
  deleteMe: (accessToken: string) =>
    http<void>({ method: 'DELETE', path: '/v1/auth/me', accessToken, expectedStatus: 204 }),
};

// 이메일 가입/로그인 (백엔드 인증 계약 v0.2 §5).
export const emailAuthApi = {
  signup: (payload: EmailSignupPayload) =>
    http<EmailAcceptedResponse>({ method: 'POST', path: '/v1/auth/email/signup', body: payload, context: 'email' }),
  resend: (payload: EmailResendPayload) =>
    http<EmailAcceptedResponse>({ method: 'POST', path: '/v1/auth/email/resend', body: payload, context: 'email' }),
  // 인증 성공은 로그인 응답과 같다 — 즉시 로그인(토큰 발급).
  verify: (payload: EmailVerifyPayload) =>
    http<LoginResponse>({ method: 'POST', path: '/v1/auth/email/verify', body: payload, context: 'email' }),
  login: (payload: EmailLoginPayload) =>
    http<LoginResponse>({ method: 'POST', path: '/v1/auth/email/login', body: payload, context: 'email' }),
};
