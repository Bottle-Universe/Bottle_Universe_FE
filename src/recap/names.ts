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

// 여러 술의 이름을 함께 줄인다. 줄이고 나면 같아지는 이름(빈티지만 다른 와인 등)은 구별될 만큼만 덜 줄인다
export function shortAll(list: { name: string; cat: Cat }[]): string[] {
  const all = [...new Map(list.map((r) => [r.name, r])).values()]; // 이름이 아예 같은 술은 덜 줄여도 구별되지 않으니 하나로 본다
  let out = all.map((r) => short(r.name, r.cat));
  for (const longer of [short, (name: string) => name]) {
    const count = new Map<string, number>();
    out.forEach((s) => count.set(s, (count.get(s) ?? 0) + 1));
    out = out.map((s, i) => (count.get(s)! > 1 ? longer(all[i].name) : s));
  }
  const by = new Map(all.map((r, i) => [r.name, out[i]]));
  return list.map((r) => by.get(r.name)!);
}

// 이름 옆 설명 — "영국 위스키"
export function kind({ cat, iso }: { cat: Cat; iso: string | null }): string {
  const c = BU.cats[cat].ko;
  return iso ? tr(`${c} · ${countryName(iso)}`, `${countryName(iso)} ${c}`) : c;
}
