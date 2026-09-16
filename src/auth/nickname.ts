// auth/nickname.ts — 닉네임 규칙 (백엔드 로드맵 §3.2: 2~20자, 한글·영문·숫자·밑줄).
// 이메일 가입([SignUpScreen.tsx](../screens/SignUpScreen.tsx))과 소셜 신규가입
// ([SocialNicknameScreen.tsx](../screens/SocialNicknameScreen.tsx)) 양쪽에서 같은 규칙을 써야
// 두 경로가 어긋나지 않는다 — 하나로 모아둔다.
export const NICKNAME_RE = /^[a-zA-Z0-9_ㄱ-ㅣ가-힣]{2,20}$/;
export const isValidNickname = (v: string): boolean => NICKNAME_RE.test(v.trim());
