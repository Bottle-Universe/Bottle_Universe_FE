// 영상에 쓸 짧은 이름과, 이름을 보여 줄 술 고르기.
import { BU } from '../data/bottles';
import type { Cat, TastedRecord } from '../data/bottles';
import { countryName } from '../data/dogam';
import { isFavorite } from '../collection/favorites';
import { tr } from '../i18n';

export const LOVED_MAX = 5;

// 이름을 알아보는 데 없어도 되는 부분을 줄인다 — 괄호 안 산지·병입 정보, "year old", 와인 빈티지
const KEEP = '\u0001'; // "1991 vintage"처럼 이름의 일부인 연도는 지우지 않게 표시해 둔다
export function short(name: string, cat?: Cat): string {
  let s = name.replace(/\s*\([^()]*(?:\([^()]*\)[^()]*)*\)\s*/g, ' ')
    .replace(/,?\s*\b(\d{1,2})[- ]?(?:years?|yrs?|yo)\b\.?(?:[- ]old)?/gi, ' $1')
    .replace(/,?\s*\b((?:19|20)\d{2}) vintage\b/gi, ` $1${KEEP}`);
  if (cat === 'wine') s = s.replace(new RegExp(`\\b(?:19|20)\\d{2}\\b(?!${KEEP})`, 'g'), ' ').replace(/\bNV\b/g, ' ');
  s = s.split(KEEP).join('').replace(/\s{2,}/g, ' ').trim();
  return s || name;
}

// 이름 옆 설명 — "영국 위스키"
export function kind({ cat, iso }: { cat: Cat; iso: string | null }): string {
  const c = BU.cats[cat].ko;
  return iso ? tr(`${c} · ${countryName(iso)}`, `${countryName(iso)} ${c}`) : c;
}

// '내가 아끼는 별' 후보 순서 — 관심(★)으로 표시한 것 먼저, 그다음 최근 기록
export function byCare(records: TastedRecord[]): TastedRecord[] {
  const star = (r: TastedRecord) => (isFavorite(r.id) ? 1 : 0);
  return records.slice().sort((a, b) => star(b) - star(a) || (b.at ?? 0) - (a.at ?? 0));
}
