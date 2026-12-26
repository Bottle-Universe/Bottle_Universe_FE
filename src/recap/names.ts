// 영상에 쓸 짧은 이름과 설명.
import { BU } from '../data/bottles';
import type { Cat } from '../data/bottles';
import { countryName } from '../data/dogam';
import { tr } from '../i18n';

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
