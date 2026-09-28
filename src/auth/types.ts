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

// ── 이메일 가입/로그인 (백엔드 로드맵 §3.2) ──────────────────────────────
// 정확한 요청/응답 스키마는 이 저장소에 명세가 없어 §3.2 서술과 OAuth 계약(§6)에 맞춰 추정했다.
// docs/social-login-api.md 상당의 이메일 전용 문서가 확정되면 이 파일과 auth/api.ts 를 맞춰 갱신할 것.

export interface EmailSignupPayload {
  email: string;
  password: string;
  nickname: string; // 2~20자, 한글·영문·숫자·밑줄 (§3.2)
}

export interface EmailLoginPayload {
  email: string;
  password: string;
}

export interface EmailResendPayload {
  email: string;
}

export interface EmailVerifyPayload {
  token: string;
}

// 가입 직후엔 이메일이 미인증 상태라 토큰을 바로 내주지 않는다고 가정(§3.2 "인증 전 로그인 차단").
// 정확한 필드가 확정되기 전까지 message 외 필드는 unknown 으로 열어 둔다.
export interface EmailSignupResponse {
  message?: string;
  [k: string]: unknown;
}

export interface EmailVerifyResponse {
  message?: string;
  [k: string]: unknown;
}
