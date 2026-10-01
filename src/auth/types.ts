// auth/types.ts — Bottle Universe 인증 API 계약 (문서 §6·§7).

// 소셜 로그인 성공 응답의 user (Google/Kakao 동일).
// Kakao 는 이메일 동의를 받지 않으면 email=null, is_email_verified=false 일 수 있다(문서 §6).
export interface AuthUser {
  id: string; // UUID — provider 가 바뀌어도 안정적인 계정 식별자
  email: string | null;
  display_name: string | null; // provider 표시 이름 — 커뮤니티 식별자는 아래 nickname
  nickname: string; // 커뮤니티 고유 식별자(2~20자, 대소문자 무시 전체 고유). 백엔드가 성공 응답에 항상 포함한다고 확정
  is_email_verified: boolean;
}

// POST /v1/auth/oauth/{provider}, POST /v1/auth/refresh 성공 응답
export interface LoginResponse {
  access_token: string; // JWT HS256, 기본 15분
  refresh_token: string; // 불투명 토큰, 기본 30일, 갱신 시 회전
  token_type: string; // "bearer"
  expires_in: number; // access token 유효기간(초)
  user: AuthUser;
}

// 기기에 저장하는 세션 스냅샷 — access/refresh 를 한 값으로 묶어 원자적으로 교체(문서 §7).
export interface StoredSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number; // epoch ms — access token 만료 시각
  user: AuthUser;
}

// ── 이메일 가입/로그인 (백엔드 인증 계약 v0.2 §5) ─────────────────────────
// signup 202 → 토큰 없음(인증 전 로그인 차단) / resend 202(대상 여부와 무관하게 같은 응답)
// verify 200 → LoginResponse(즉시 로그인) / login 200 → LoginResponse

export interface EmailSignupPayload {
  email: string; // 서버가 소문자로 정규화
  password: string; // 10~128자
  nickname: string; // 2~20자, 한글 완성형·영문·숫자·밑줄
  display_name?: string | null; // 선택, 1~100자
}

export interface EmailLoginPayload {
  email: string;
  password: string; // 1~128자
}

export interface EmailResendPayload {
  email: string;
}

export interface EmailVerifyPayload {
  token: string; // 20~256자, 24시간 유효, 1회용
}

// signup: {"message":"verification_email_sent"}, resend: {"message":"verification_email_sent_if_eligible"}
export interface EmailAcceptedResponse {
  message: string;
}
