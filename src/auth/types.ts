// auth/types.ts — Bottle Universe 인증 API 계약 (문서 §6·§7).

// 소셜 로그인 성공 응답의 user (Google/Kakao 동일).
// Kakao 는 이메일 동의를 받지 않으면 email=null, is_email_verified=false 일 수 있다(문서 §6).
export interface AuthUser {
  id: string; // UUID — provider 가 바뀌어도 안정적인 계정 식별자
  email: string | null;
  display_name: string | null;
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
