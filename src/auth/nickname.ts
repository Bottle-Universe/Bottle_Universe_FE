// auth/nickname.ts — 닉네임 규칙 (백엔드 v0.2: 2~20자, 한글 완성형·영문·숫자·밑줄만, NFKC 정규화·대소문자 무시 전체 고유).
// 이메일 가입([SignUpScreen.tsx](../screens/SignUpScreen.tsx))과 소셜 신규가입
// ([SocialNicknameScreen.tsx](../screens/SocialNicknameScreen.tsx)) 양쪽에서 같은 규칙을 써야
// 두 경로가 어긋나지 않는다 — 하나로 모아둔다.
// 여기는 "형식"만 미리 걸러 불필요한 왕복을 줄이는 용도다. 형식·중복의 최종 판정은 서버가 하며
// invalid_nickname(422) / nickname_already_taken(409) 로 돌아온다(중복 여부를 미리 물을 API 는 없다).
// 서버와 같은 기준으로 판정하려고 NFKC 정규화 후 검사한다(전각 문자 등). 전송 값은 trim 만 하고 정규화는 서버에 맡긴다.
export const NICKNAME_RE = /^[a-zA-Z0-9_가-힣]{2,20}$/;
export const isValidNickname = (v: string): boolean => NICKNAME_RE.test(v.trim().normalize('NFKC'));
