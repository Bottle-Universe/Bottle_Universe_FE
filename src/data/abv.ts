// abv.ts — 도수 보여 주기. 도감과 서버의 와인 도수는 재 본 값이 아니라 품종마다 하나씩 넣은 추정치다(11만 8천여 종에 값이 아홉 가지).
// 라벨의 도수를 찾아 적어 둔 와인(starter.ts)은 그 값을, 나머지 와인은 "약"을 붙인 어림값을 보여 준다.
// 도감에 실제 도수가 들어오면 대개 아홉 값에서 벗어나 저절로 그대로 나온다. 모두 바뀌면 GUESSES 를 지우면 된다.
import type { Cat } from './bottles';
import { starterOf } from './starter';
import { tr } from '../i18n';

const GUESSES = new Set([8, 11.5, 12, 12.5, 13, 13.5, 13.8, 14.5, 19]);
const LABEL: Record<string, number> = { wine_124788: 5.5 }; // 기본 바틀(bottles.ts) 가운데 라벨의 도수를 찾아 둔 와인

export interface HasAbv { id: string; cat: Cat; abv?: number | null }
export interface Abv { v: number; about: boolean } // about = 추정치라 정수로 어림한 값

export function abvOf({ id, cat, abv }: HasAbv): Abv | null {
  const label = cat === 'wine' ? LABEL[id] ?? starterOf(id)?.abv : null;
  if (label) return { v: label, about: false };
  if (!abv) return null;
  const about = cat === 'wine' && id.startsWith('wine_') && GUESSES.has(abv); // 라벨을 읽어 직접 등록한 와인(user:…)은 실제 값이다
  return { v: about ? Math.round(abv) : abv, about };
}
// "4.9%", 추정치면 "약 14%", 모르면 빈 글
export function abvText(b: HasAbv): string {
  const a = abvOf(b);
  return !a ? '' : a.about ? tr(`~${a.v}%`, `약 ${a.v}%`) : `${a.v}%`;
}
// 평균 도수 — 추정치가 하나라도 섞였으면 어림값으로
export function averageAbv(list: readonly HasAbv[]): string {
  const all = list.flatMap((b) => abvOf(b) ?? []);
  if (!all.length) return '—';
  const mean = all.reduce((sum, a) => sum + a.v, 0) / all.length;
  return all.some((a) => a.about) ? tr(`~${Math.round(mean)}%`, `약 ${Math.round(mean)}%`) : `${mean.toFixed(1)}%`;
}
