// auth/email.ts — 이메일 형식 사전 검사. 명백히 틀린 입력(@·도메인 누락, 공백)만 미리 걸러
// 422 validation_error 왕복을 줄인다. 최종 판정은 서버(이메일 v0.2 §1 "유효한 이메일 주소").
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const isValidEmail = (v: string): boolean => EMAIL_RE.test(v.trim());
