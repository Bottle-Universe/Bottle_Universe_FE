// 앱 표시 언어(영어/한국어). 화면 문구는 tr('영어', '한국어')로 두 언어를 함께 적는다.
// 서버가 내려주는 설명·리뷰 본문 등은 번역하지 않는다. 상품명은 서버의 한국어·영어 이름 중 앱 언어 것을 쓴다(data/names.ts).
// 언어를 바꾸면 구독자(App의 Shell)가 다시 그려져 모든 화면 문구가 바뀐다.
import { useSyncExternalStore } from 'react';
import { storage } from '../data/storage';

export type Lang = 'en' | 'ko';
const KEY = 'bu-lang';

// 처음 실행 때의 기본값 — 기기(웹은 브라우저) 언어가 한국어면 한국어, 아니면 영어
function deviceLang(): Lang {
  try {
    const nav = (globalThis as { navigator?: { language?: string } }).navigator;
    const loc = (typeof nav?.language === 'string' && nav.language) || Intl.DateTimeFormat().resolvedOptions().locale || '';
    return loc.toLowerCase().startsWith('ko') ? 'ko' : 'en';
  } catch {
    return 'en';
  }
}

let cur: Lang = deviceLang();
const subs = new Set<() => void>();

export function getLang(): Lang { return cur; }
export function setLang(l: Lang): void {
  if (l === cur) return;
  cur = l;
  storage.setItem(KEY, l).catch(() => { /* 저장 실패 — 이번 실행 동안만 유지 */ });
  subs.forEach((f) => f());
}
// 저장된 언어 불러오기 — 앱 시작 시 한 번
export async function loadLang(): Promise<void> {
  try {
    const v = await storage.getItem(KEY);
    if (v === 'en' || v === 'ko') setLangSilently(v);
  } catch { /* 기기 언어 유지 */ }
}
function setLangSilently(l: Lang) {
  if (l === cur) return;
  cur = l;
  subs.forEach((f) => f());
}

export function subscribeLang(f: () => void): () => void {
  subs.add(f);
  return () => { subs.delete(f); };
}
export function useLang(): Lang {
  return useSyncExternalStore(subscribeLang, getLang, getLang);
}

// 현재 언어의 문구
export function tr(en: string, ko: string): string {
  return cur === 'ko' ? ko : en;
}
// 앞말에 맞는 조사 — josa('꿀', '은', '는') → '은'. 받침이 있으면 앞의 것을 쓴다. 이름 끝의 숫자는 한국어로 읽은 소리로(2006 → 육),
// 로마자는 흔히 옮겨 적는 소리로 어림한다(Blanc → 블랑, Ale → 에일). 대문자로 끝나면 글자 이름으로 읽는다(IPA, KBS)
export function josa(word: string, closed: string, open: string): string {
  const w = word.replace(/[^\p{L}\p{N}]+$/u, ''), c = w.charCodeAt(w.length - 1);
  return (c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 > 0 : /(?:[013678]|[LMNR]|[lmn]e?|ng|c|ck)$/.test(w)) ? closed : open;
}
// 줄이 바뀌어도 숫자와 뒤에 붙은 말은 떨어지지 않게("오리지널 10" / "년" ✕) — 사이에 보이지 않는 이음 글자를 넣는다
export const keepUnits = (s: string): string => s.replace(/(\d)(?=[가-힣])/g, '$1\u2060');
// 날짜 표기 로캘
export function locale(): string {
  return cur === 'ko' ? 'ko-KR' : 'en-US';
}
