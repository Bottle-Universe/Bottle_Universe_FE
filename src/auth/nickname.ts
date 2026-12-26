// auth/nickname.ts — 닉네임 규칙 (백엔드 v0.2: 2~20자, 한글 완성형·영문·숫자·밑줄만, NFKC 정규화·대소문자 무시 전체 고유).
// 이메일 가입([SignUpScreen.tsx](../screens/SignUpScreen.tsx))과 소셜 신규가입
// ([WelcomeScreen.tsx](../screens/WelcomeScreen.tsx)) 양쪽에서 같은 규칙을 써야
// 두 경로가 어긋나지 않는다 — 하나로 모아둔다.
// 여기는 "형식"만 미리 걸러 불필요한 왕복을 줄이는 용도다. 형식·중복의 최종 판정은 서버가 하며
// invalid_nickname(422) / nickname_already_taken(409) 로 돌아온다(중복 여부를 미리 물을 API 는 없다).
// 서버와 같은 기준으로 판정하려고 NFKC 정규화 후 검사한다(전각 문자 등). 전송 값은 trim 만 하고 정규화는 서버에 맡긴다.
import { tr } from '../i18n';

export const NICKNAME_RE = /^[a-zA-Z0-9_가-힣]{2,20}$/;
export const isValidNickname = (v: string): boolean => NICKNAME_RE.test(v.trim().normalize('NFKC'));

// 왜 아직 쓸 수 없는지 한 줄로. 쓰는 동안에는 재촉하지 않고, 입력을 멈춘 뒤에 보여 준다.
export type NicknameHint = { tone: 'idle' | 'bad' | 'ok'; text: string };
export const nicknameRule = (): string => tr('2–20 chars · letters, numbers, _', '2~20자 · 한글, 영문, 숫자, _');
export function nicknameHint(v: string): NicknameHint {
  const name = v.trim(), bad = (en: string, ko: string): NicknameHint => ({ tone: 'bad', text: tr(en, ko) });
  if (!name) return { tone: 'idle', text: tr('Pick a name of 2–20 characters', '2~20자로 지어 주세요') };
  if (/\s/.test(name)) return bad('Spaces can’t be used', '띄어쓰기는 쓸 수 없어요');
  if (/[ㄱ-ㅎㅏ-ㅣ]/.test(name)) return bad('Finish the last letter', '글자를 완성해 주세요');
  if (!/^[a-zA-Z0-9_가-힣]+$/.test(name.normalize('NFKC'))) return bad('Only letters, numbers and _', '한글, 영문, 숫자, _만 쓸 수 있어요');
  if (name.length < 2) return bad('One more character, please', '한 글자만 더 써 주세요');
  if (!isValidNickname(name)) return bad('Up to 20 characters', '20자까지 쓸 수 있어요');
  return { tone: 'ok', text: tr('That’s a lovely name', '좋은 이름이네요') };
}
