// auth/errors.ts — 인증 오류 코드 + 사용자 메시지 (문서 §8).
// 백엔드 오류 본문(현재): { "detail": { "code": "...", "message"?: "..." } }, FastAPI 검증 오류는 detail 이 배열.
// 백엔드가 운영 전 통일을 권장한 { "error": { "code": "...", "message": "..." } } 도 함께 받는다.

export type AuthErrorCode =
  | 'oauth_exchange_failed'
  | 'missing_access_token'
  | 'invalid_access_token'
  | 'invalid_refresh_token'
  | 'user_unavailable'
  | 'social_account_conflict'
  | 'validation_error'
  | 'network_error'
  | 'cancelled' // 사용자가 브라우저에서 로그인 취소
  | 'state_mismatch' // CSRF state 불일치 (프론트 검증 실패)
  | 'config_missing' // client id 미설정, 운영 빌드에서 http API 주소(문서 §3)
  // ── 이메일 가입/로그인 — 백엔드 코드명 미확인, docs/social-login-api.md 상당 문서 확정 전까지 추정값 ──
  | 'invalid_credentials' // 이메일 로그인 401 (이메일/비밀번호 불일치)
  | 'email_not_verified' // 이메일 미인증 403 (로드맵 §3.2 서술로 확인됨, 코드명은 추정)
  | 'email_conflict' // 이메일/닉네임 중복 409
  // ── 닉네임 — 백엔드 확정 계약(소셜 로그인 API 답변) ──
  | 'nickname_required' // 422 — 신규 소셜 가입인데 nickname 누락. 닉네임 입력 후 "새 code 로" 재시도
  | 'nickname_already_taken' // 409 — 대소문자 무시 전체 고유. 닉네임 재입력
  | 'invalid_nickname' // 422 — 2~20자, 한글·영문·숫자·밑줄 위반
  | 'unknown';

export class AuthError extends Error {
  code: AuthErrorCode;
  status: number | null;
  constructor(code: AuthErrorCode, message?: string, status: number | null = null) {
    super(message || code);
    this.name = 'AuthError';
    this.code = code;
    this.status = status;
  }
}

const KNOWN: AuthErrorCode[] = [
  'oauth_exchange_failed',
  'missing_access_token',
  'invalid_access_token',
  'invalid_refresh_token',
  'user_unavailable',
  'social_account_conflict',
  'invalid_credentials',
  'email_not_verified',
  'email_conflict',
  'nickname_required',
  'nickname_already_taken',
  'invalid_nickname',
];

const normalizeCode = (c: string): AuthErrorCode =>
  (KNOWN as string[]).includes(c) ? (c as AuthErrorCode) : 'unknown';

// { code: string, message?: string } 모양인지 확인 — detail 과 error 두 봉투에 공용.
const coded = (v: unknown): { code: string; message?: string } | null => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const d = v as { code?: unknown; message?: unknown };
  if (typeof d.code !== 'string') return null;
  return { code: d.code, message: typeof d.message === 'string' ? d.message : undefined };
};

// FastAPI 오류 본문 → AuthError. 토큰/코드는 절대 담지 않는다.
// context: 'oauth'(기본) = /oauth,/refresh,/me,/logout, 'email' = /email/* — 같은 HTTP status 라도
// 엔드포인트에 따라 의미가 달라 fallback 매핑을 분리한다(예: 401 = 만료 토큰 vs 잘못된 비밀번호).
export function toAuthError(status: number, body: unknown, context: 'oauth' | 'email' = 'oauth'): AuthError {
  const payload = body as { detail?: unknown; error?: unknown } | null;
  const detail = payload?.detail;
  const c = coded(detail) ?? coded(payload?.error);
  if (c) return new AuthError(normalizeCode(c.code), c.message ?? c.code, status);
  if (status === 422) return new AuthError('validation_error', '요청 검증 오류', status);
  if (context === 'email') {
    if (status === 401) return new AuthError('invalid_credentials', '이메일 또는 비밀번호가 올바르지 않습니다.', status);
    if (status === 403) return new AuthError('email_not_verified', '이메일 인증이 필요합니다.', status);
    if (status === 409) return new AuthError('email_conflict', '이미 사용 중인 이메일 또는 닉네임입니다.', status);
  } else {
    if (status === 401) return new AuthError('invalid_access_token', 'unauthorized', status);
    if (status === 403) return new AuthError('user_unavailable', 'forbidden', status);
    if (status === 409) return new AuthError('social_account_conflict', 'conflict', status);
  }
  return new AuthError('unknown', typeof detail === 'string' ? detail : `HTTP ${status}`, status);
}

// 사용자 노출 메시지(한국어) — 문서 §8 "프론트 처리" 열 기반.
export function authErrorMessage(e: AuthError): string {
  switch (e.code) {
    case 'cancelled':
      return '로그인이 취소되었습니다.';
    case 'state_mismatch':
      return '보안 검증에 실패했습니다. 처음부터 다시 시도해 주세요.';
    case 'config_missing':
      return '로그인 설정이 올바르지 않습니다. 관리자에게 문의해 주세요.'; // client id 미설정 또는 운영 빌드의 http API 주소
    case 'oauth_exchange_failed':
      return '소셜 인증에 실패했습니다. 잠시 후 처음부터 다시 시도해 주세요.';
    case 'missing_access_token':
    case 'invalid_access_token':
    case 'invalid_refresh_token':
      return '세션이 만료되었습니다. 다시 로그인해 주세요.';
    case 'user_unavailable':
      return '현재 사용할 수 없는 계정입니다.';
    case 'social_account_conflict':
      // 닉네임 중복은 이제 별도 코드(nickname_already_taken)라 여기는 순수 계정 연결 충돌 — 일반 오류 안내.
      return '계정 연결 중 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.';
    case 'validation_error':
      return '요청을 처리하지 못했습니다. 다시 시도해 주세요.';
    case 'network_error':
      return '네트워크 연결을 확인해 주세요.';
    case 'invalid_credentials':
      return '이메일 또는 비밀번호가 올바르지 않습니다.';
    case 'email_not_verified':
      return '이메일 인증이 필요합니다. 받은 편지함의 인증 링크를 확인해 주세요.';
    case 'email_conflict':
      return '이미 사용 중인 이메일 또는 닉네임입니다.';
    case 'nickname_required':
      // 정상 흐름(첫 시도)에서는 이 메시지가 안 뜬다(SocialNicknameScreen 이 조용히 뜸) —
      // 닉네임을 이미 보냈는데도 이 코드가 다시 나온 예외적인 경우에만 노출된다.
      return '닉네임 설정에 실패했습니다. 잠시 후 다시 시도해 주세요.';
    case 'nickname_already_taken':
      return '이미 사용 중인 닉네임입니다. 다른 닉네임을 입력해 주세요.';
    case 'invalid_nickname':
      return '닉네임은 2~20자의 한글·영문·숫자·밑줄(_)만 사용할 수 있어요.';
    default:
      return '로그인 중 오류가 발생했습니다.';
  }
}
