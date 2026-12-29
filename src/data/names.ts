// names.ts — 술 이름 표시. 라벨에 적힌 원래 이름(n)은 그대로 두고, 한국어(nk)·영어(ne) 이름이 있으면 앱 언어에 맞는 것을 크게 보여 준다.
// 서버 필드는 name / name_ko / name_en. 아직 이름을 옮기지 않은 상품이나 이 필드가 없는 예전 서버에서는 원래 이름만 쓴다.
import { getLang } from '../i18n';

// na = 화면에는 나오지 않고 검색에만 쓰는 다른 표기(예: 구보타). 앱에 든 도감 데이터에만 있다.
export interface Names { n: string; nk?: string | null; ne?: string | null; na?: string[] }
// 저장된 시음 기록의 이름을 바꿀 때 — 상품 ID와 새 이름
export interface Rename extends Names { id: string }

// 지금 앱 언어로 보여 줄 이름
export const displayName = (b: Names): string => (getLang() === 'ko' ? b.nk : b.ne) || b.n;

// 권하는 목록에 적는 이름 — 와인은 빈티지와 산지를 뺀다("Cloudy Bay 2014 Sauvignon Blanc (Marlborough)" → "Cloudy Bay Sauvignon Blanc").
// 해마다 새로 나오는 술이라 점수가 있는 몇 해 전 것을 그대로 적으면 못 구하는 술로 보인다. 상세에는 이름 전체가 나온다
export function listName(b: Names, cat: string): string {
  const name = displayName(b);
  return (cat === 'wine' && name.replace(/\([^)]*\)|\b(NV|(19|20)\d{2})\b/g, ' ').replace(/\s+/g, ' ').trim()) || name;
}

// 표시 이름 옆에 작게 붙일 이름. 표시 이름과 같으면(띄어쓰기·대소문자·전각 차이만 있어도) 빈 문자열
// 라벨이 한자·가나·한글이면 병과 대조할 수 있게 라벨 이름, 로마자면 영어 이름이다. 로마자 원래 이름은 출처마다 적는 법이
// 달라('The Macallan Double Cask 12 year old', 'Macallan 12 Double Cask') 한 가지로 정리한 영어 이름을 쓴다.
// 이 언어의 이름이 아직 없어 원래 이름을 크게 보여 줄 때는 덧붙이지 않는다.
export const originalName = (b: Names): string => {
  const label = hasCjk(b.n) || displayName(b) === b.n ? b.n : b.ne || b.n;
  return squash(displayName(b)) === squash(label) ? '' : label;
};

// 한자·가나·한글이 든 이름인가
export const hasCjk = (s: string): boolean => /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7a3]/.test(s);

// 서버 상품(JSON) → 이름. 빈 문자열은 없는 것(null)으로 본다. 이름 칸이 없는 예전 서버에서는 undefined 로 둔다(이름이 있는지 모름)
export function toNames(o: { name?: unknown; name_ko?: unknown; name_en?: unknown }): Names {
  const text = (v: unknown) => (v === undefined ? undefined : (typeof v === 'string' && v.trim()) || null);
  return { n: String(o.name ?? '').trim(), nk: text(o.name_ko), ne: text(o.name_en) };
}

// 검색어 일치 — 서버 목록 검색과 같은 규칙이라 서버에 못 닿아도 결과가 같다. 이름이나 more(지역·주종 등) 중 하나에
// 검색어가 그대로 들어 있으면 찾는다. 이름을 옮긴 상품은 입력한 단어가 모두 한국어·영어 이름이나 다른 표기에 들어 있어도
// 찾는다('맥켈란 더블캐스크' → '맥캘란 12년 더블 캐스크').
export function matchesName(b: Names, q: string, ...more: (string | null | undefined)[]): boolean {
  const query = q.trim().toLowerCase();
  if ([b.n, b.nk, b.ne, ...more].some((t) => t?.toLowerCase().includes(query))) return true;
  if (!b.nk && !b.ne && !b.na) return false;
  const names = [b.nk, b.ne, ...(b.na ?? [])].map((t) => squash(t ?? ''));
  // 문장부호·이모지뿐인 조각은 찾을 글자가 없으므로 뺀다
  const words = query.normalize('NFKC').split(/\s+/).filter((w) => /[\p{L}\p{Nd}]/u.test(w)).map(squash);
  return words.length > 0 && words.every((w) => names.some((t) => t.includes(w)));
}

// 비교용 — 전각·대소문자·악센트 차이와 띄어쓰기·문장부호를 없애고, 소리가 같아 섞어 쓰는 한글을 한 가지로 모은다
// (맥캘란=맥켈란, 셰리=쉐리, 피니시=피니쉬). 서버의 product_name_key()와 규칙이 같아야 하며 양쪽 테스트가 같은 표로 확인한다.
const split = (s: string) => s.normalize('NFKD'); // 한글은 자모로, é 는 e 와 악센트로 풀린다
const SAME_LETTER = new Map([...split('ㄲㄸㅃㅆㅉㅐㅒㅖ')].map((c, i) => [c, split('ㅋㅌㅍㅅㅊㅔㅔㅔ')[i]]));
const LETTERS = new RegExp(`[${[...SAME_LETTER.keys()].join('')}]`, 'g');
const SAME_SOUND = ['쉐세', '쉬시', '쟈자', '져저', '죠조', '쥬주', '챠차', '쳐처', '쵸초', '츄추'].map(([a, b]) => [split(a), split(b)]);
export function squash(s: string): string {
  let t = split(s).replace(/[\u0300-\u036f]/g, '').replace(LETTERS, (c) => SAME_LETTER.get(c)!);
  for (const [a, b] of SAME_SOUND) t = t.replaceAll(a, b);
  return t.normalize('NFKC').toLowerCase()
    .replace(/[\u0001-\u002f\u003a-\u0040\u005b-\u0060\u007b-\u00bf\u00d7\u00f7\u2000-\u2bff\u3000-\u3004\u3008-\u3020\u3030\u30a0\u30fb\ufeff]/g, '');
}
