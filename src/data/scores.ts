// scores.ts — 향미 점수표. 리뷰와 같은 열다섯 항목(0~10점)으로 두 술이 얼마나 닮았는지 잰다. 화면과 분리해 테스트한다.
//
// 점수를 그대로 견주면 어느 술이나 비슷해 보인다(위스키는 거의 다 단맛 5점, 여운 5점이다). 그래서 보통 술보다 얼마나 두드러지는지로 바꿔, 두드러진 맛의 모양이 같은 술을 닮았다고 본다.
// 표(assets/dogam/scores.json)는 scripts/build-scores.js 가 서버 점수와 직접 매긴 점수로 만든다. 서버는 한 병씩만 답해서 수천 병을 견주려면 표를 앱에 담아야 한다.
import table from '../../assets/dogam/scores.json';
import type { Cat, TastedRecord } from './bottles';
import { boldOf, styleOf } from './drinkStyle';
import type { Bold } from './drinkStyle';
import { nameKey } from './localNames';
import { drinkOf, familiar } from './starter';
import type { Starter } from './starter';
import { FLAVOR_AXES } from '../reviews/axes';
import type { FlavorAxis, FlavorScores } from '../reviews/axes';

const N = FLAVOR_AXES.length, at = (axes: FlavorAxis[]) => axes.map((a) => FLAVOR_AXES.indexOf(a));
const AROMAS: FlavorAxis[] = ['fruity', 'floral_herbal', 'nutty_roasted', 'oak_vanilla', 'spicy', 'yeast_earthy', 'peat_smoky'];
const TONGUE: FlavorAxis[] = ['sweet', 'acidity', 'umami', 'body'];
const COMMON = at([...TONGUE, ...AROMAS]); // 어느 주종이든 견줄 수 있는 맛
const OWN = at(['tannin', 'carbonation', 'alcohol', 'finish']); // 주종이 정해 주다시피 하는 것 — 같은 주종끼리만, 절반의 무게로 본다
const SMOKE = FLAVOR_AXES.indexOf('peat_smoky'), SOUR = FLAVOR_AXES.indexOf('acidity');

// ── 술 하나의 맛 ──
export interface Flavor {
  cat: Cat;
  v: readonly number[]; // 점수(FLAVOR_AXES 순서, 0~10)
  dev: readonly number[]; // 보통 술보다 얼마나 두드러지는지(+ 진함, - 약함)
  size: [common: number, all: number]; // dev 의 길이 — 닮은 정도를 잴 때 쓴다
  bold: Bold | null;
}
const MID = table.mid as Record<Cat, number[]>, CATS = Object.keys(MID) as Cat[];
// 견줄 기준이 되는 보통 점수. 향은 주종을 넘어 견주려고 모든 주종의 보통에 가깝게, 혀로 느끼는 맛은 그 주종의 보통으로
const USUAL = Object.fromEntries(CATS.map((c) => [c, FLAVOR_AXES.map((a, i) => (AROMAS.includes(a) ? 0.7 * (CATS.reduce((sum, x) => sum + MID[x][i], 0) / CATS.length) + 0.3 * MID[c][i] : MID[c][i]))])) as Record<Cat, number[]>;

function flavor(cat: Cat, v: readonly number[], bold: Bold | null): Flavor {
  const dev = v.map((x, i) => x - USUAL[cat][i]), sq = (list: number[]) => list.reduce((sum, i) => sum + dev[i] * dev[i], 0), common = sq(COMMON);
  return { cat, v, dev, size: [Math.sqrt(common) || 1, Math.sqrt(common + sq(OWN) / 2) || 1], bold };
}

// ── 점수표 ── 한 줄이 한 병: id|점수 열다섯 글자|앞세우는 정도|hop·sour|계열|도수|나라|원래 이름|한국어|영어(원래 이름과 같으면 빈칸)
// 점수 한 글자는 0.2점 단위다(0-9 A-Z a-z 가 0~61). lead 는 사진이 있고 구하기 쉬운 술일수록 크다(닮은 정도의 100분의 1 단위)
export interface Scored extends Flavor { id: string; lead: number; line: string }
const read = (code: string) => Array.from(code, (_, i) => { const c = code.charCodeAt(i); return (c < 58 ? c - 48 : c < 91 ? c - 55 : c - 61) / 5; });

let list: Scored[] | null = null, byId: Map<string, Scored> | null = null;
// 추천을 처음 볼 때 한 번만 읽는다
export function scored(): readonly Scored[] {
  return (list ??= CATS.flatMap((cat) => (table.rows[cat] as string[]).map((line): Scored => {
    const [id, code, lead, bold] = line.split('|', 4);
    return { id, lead: Number(lead), line, ...flavor(cat, read(code), (bold as Bold) || null) };
  })));
}
export const scoredOf = (id: string | undefined): Scored | undefined => (id === undefined ? undefined : (byId ??= new Map(scored().map((s) => [s.id, s]))).get(id));

const namesOf = (s: Scored) => { const [n, nk, ne] = s.line.split('|').slice(7); return { n, nk: nk || null, ne: ne || null }; };
const drinks = new Map<string, Starter>(); // 다시 그릴 때마다 새 물건이 되지 않게
// 추천 목록에 놓을 술 — 앱이 이름을 아는 술이면 고쳐 적어 둔 이름과 계열로
export function drinkFrom(s: Scored): Starter {
  const had = drinks.get(s.id);
  if (had) return had;
  const [, , , , cl, abv, iso] = s.line.split('|'), d = drinkOf(s.id) ?? { id: s.id, names: namesOf(s), cat: s.cat, cl, kind: '', abv: abv ? Number(abv) : null, iso: iso || null };
  drinks.set(s.id, d);
  return d;
}

// ── 마신 술의 맛 ──
// 표에 있는 같은 술(와인은 빈티지가 달라도) — 라벨 스캔이나 검색으로 기록하면 id 가 다르고, 도감에는 같은 술이 다른 id 로 두 번 들어 있기도 하다.
// 술마다 이름을 수천 번 견주지 않도록 이름표를 한 번 만들어 두고 쓴다. 표가 길어 그것도 수십 ms 가 들므로, 앱을 켠 뒤 쉬는 틈에 조금씩 만든다(warmScores)
const named = new Map<string, Scored>();
let done = 0; // 이름표에 적은 줄 수
function nameNext(count: number): boolean {
  const all = scored(), till = Math.min(all.length, done + count);
  for (; done < till; done++) { const s = all[done], key = `${s.cat} ${nameKey(namesOf(s))}`; if (!named.has(key)) named.set(key, s); }
  return done < all.length;
}
export function* warmScores(): Generator<void> { scored(); do yield; while (nameNext(10)); }
export function sameIn(r: Pick<TastedRecord, 'id' | 'cat' | 'n' | 'nk' | 'ne'>): Scored | undefined {
  const hit = scoredOf(r.id) ?? scoredOf(familiar(r)?.id);
  if (hit) return hit;
  nameNext(Infinity);
  return named.get(`${r.cat} ${nameKey(r)}`);
}
const STYLES = table.styles as Record<Cat, Record<string, string>>;
const RATED = 3; // 내가 매긴 항목이 이만큼은 있어야 그것만으로도 맛을 안다고 본다

// 마신 술의 점수 — 내가 리뷰에 매긴 항목은 그 점수로, 나머지는 표의 점수로 본다. 표에 없으면 같은 스타일의 평균으로. 그것도 모르면 null
const unrated = new WeakMap<TastedRecord, Flavor | null>(); // 매긴 점수가 없으면 답이 늘 같아, 기록마다 한 번만 찾는다
export function flavorOf(r: TastedRecord, mine?: Partial<FlavorScores>): Flavor | null {
  const rated = mine ? FLAVOR_AXES.filter((a) => typeof mine[a] === 'number').length : 0, had = rated ? undefined : unrated.get(r);
  if (had !== undefined) return had;
  const hit = sameIn(r), style = hit ? null : styleOf(r), code = style && STYLES[r.cat]?.[style], base = hit?.v ?? (code ? read(code) : null);
  const got = hit && !rated ? hit : !base && rated < RATED ? null
    : flavor(r.cat, FLAVOR_AXES.map((a, i) => mine?.[a] ?? base?.[i] ?? USUAL[r.cat][i]), hit ? hit.bold : boldOf(style));
  if (!rated) unrated.set(r, got);
  return got;
}

// ── 닮은 정도 ──
// 맛의 모양이 닮았어도 권하면 놀랄 술 — 연기 향이나 강한 홉, 신맛은 좋아하는 술에도 있을 때만. 거꾸로 스모키한 술을 좋아하는데 연기 향이 없으면 닮았다고 하지 않는다
const clash = (a: Flavor, b: Flavor): boolean => (b.v[SMOKE] >= 5 && a.v[SMOKE] < 3) || (a.v[SMOKE] >= 6 && b.v[SMOKE] < 3.5)
  || (b.bold !== null && b.bold !== a.bold && !(b.bold === 'sour' && a.v[SOUR] >= 7));

// 두 술이 닮은 정도 0~1
export function likeness(a: Flavor, b: Flavor): number {
  if (clash(a, b)) return 0;
  const x = a.dev, y = b.dev;
  let sum = 0;
  for (let i = 0; i < COMMON.length; i++) { const k = COMMON[i]; sum += x[k] * y[k]; }
  if (a.cat !== b.cat) return Math.max(0, sum / (a.size[0] * b.size[0]));
  for (let i = 0; i < OWN.length; i++) { const k = OWN[i]; sum += 0.5 * x[k] * y[k]; }
  return Math.max(0, sum / (a.size[1] * b.size[1]));
}

// 여러 술에서 두드러지는 맛을 하나로 — 좋아한 술들의 평균 쪽으로, 관심에 담은 술 쪽으로 조금, 추천에서 뺀 술의 반대쪽으로 조금
export function blend(parts: [weight: number, Flavor[]][]): number[] {
  return Array.from({ length: N }, (_, i) => parts.reduce((sum, [w, l]) => sum + (l.length ? (w * l.reduce((s, f) => s + f.dev[i], 0)) / l.length : 0), 0));
}
// 그 맛과 한 술이 닮은 정도 — 1 이면 두드러지는 맛의 모양이 같고, 0 이면 상관없고, -1 이면 정반대다. 주종을 가리지 않는 맛만 본다
export function toward(whole: readonly number[]): (b: Flavor) => number {
  const size = Math.sqrt(COMMON.reduce((sum, k) => sum + whole[k] * whole[k], 0)) || 1;
  return (b) => { let sum = 0; for (let i = 0; i < COMMON.length; i++) { const k = COMMON[i]; sum += whole[k] * b.dev[k]; } return sum / (size * b.size[0]); };
}
// 추천에서는 정반대도 상관없는 것과 같이 0으로 본다
export function leaning(whole: readonly number[]): (b: Flavor) => number {
  const near = toward(whole);
  return (b) => Math.max(0, near(b));
}

// ── 말로 옮기기 ──
export interface Trait { axis: FlavorAxis; low: boolean } // low = 그 맛이 보통보다 약한 것(달지 않다, 가볍다)
const PLAIN = 0.8; // 이만큼은 두드러져야 그 맛이 난다고 말한다
// 두 술이 함께 두드러지는 맛 — 더 뚜렷한 것부터 둘까지. 향은 진할 때만, 단맛과 바디는 약한 것도 닮은 점이다
export function traits(a: Flavor, b: Flavor): Trait[] {
  const of = (axis: FlavorAxis): [Trait, number] => {
    const i = FLAVOR_AXES.indexOf(axis), x = a.dev[i], y = b.dev[i], both = Math.min(Math.abs(x), Math.abs(y)), low = x < 0;
    if (AROMAS.includes(axis)) return [{ axis, low }, x > PLAIN && y > PLAIN ? both : 0];
    return [{ axis, low }, x * y > 0 && (!low || axis === 'sweet' || axis === 'body') ? both * 0.8 : 0];
  };
  return [...AROMAS, ...TONGUE].map(of).filter(([, s]) => s >= PLAIN).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([t]) => t);
}

// 그 맛이 난다고 할 만한 점수
export const CLEAR = 4.5;
// 한 술에서 뚜렷한 맛 — 찾는 맛(picks)을 앞에 두고, 저마다 점수가 높은 순으로
export function strong(f: Flavor, among: readonly FlavorAxis[], picks: readonly FlavorAxis[], max = 4): FlavorAxis[] {
  const v = (a: FlavorAxis) => f.v[FLAVOR_AXES.indexOf(a)], first = (a: FlavorAxis) => Number(picks.includes(a));
  return among.filter((a) => v(a) >= CLEAR && (first(a) || f.dev[FLAVOR_AXES.indexOf(a)] >= PLAIN)).sort((a, b) => first(b) - first(a) || v(b) - v(a)).slice(0, max);
}

// 고른 맛이 얼마나 뚜렷한지. 단맛 5점은 흔하고 연기 향 5점은 드물어, 그 맛이 퍼진 정도에 맞춰 견준다. 한 가지만 아주 센 술보다 고른 맛이 고루 나는 술이 위로 온다
const SPREAD = table.spread as [mean: number, deviation: number][], ENOUGH = 8; // 8점을 넘으면 더 세다고 더 좋은 것은 아니다
const there = (v: number) => Math.max(0, Math.min(1, (v - 3) / 3)); // 3점까지는 없는 셈, 6점부터는 또렷하다
export function meets(f: Flavor, picks: readonly FlavorAxis[]): { count: number; score: number } {
  const own = picks.map((a) => { const i = FLAVOR_AXES.indexOf(a); return { v: f.v[i], z: (Math.min(f.v[i], ENOUGH) - SPREAD[i][0]) / SPREAD[i][1] }; }), sum = (of: (x: (typeof own)[number]) => number) => own.reduce((s, x) => s + of(x), 0);
  return { count: own.filter((x) => x.v >= CLEAR).length, score: 1.2 * sum((x) => there(x.v)) + sum((x) => x.z) / own.length + Math.min(...own.map((x) => x.z)) };
}
// 고르지 않았는데 나오면 놀랄 술 — 스모키한 술, 신 맥주, 홉이 강한 맥주
export const startling = (f: Flavor, picks: readonly FlavorAxis[]): boolean =>
  (f.v[SMOKE] >= 5 && !picks.includes('peat_smoky')) || (f.bold === 'sour' && !picks.includes('acidity')) || f.bold === 'hop';
