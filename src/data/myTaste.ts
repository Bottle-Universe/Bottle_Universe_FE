// myTaste.ts — 내 취향. 내 술의 향미 점수(scores.ts)를 여섯 갈래로 모아, 보통 술보다 어느 맛이 두드러지는지 본다.
// 좋아요한 술이 셋은 되면 그 술들로, 모자라면 마신 술 모두로 본다. 프로필 탭의 내 취향 카드(TasteCard)와 내 우주 영상이 같은 계산을 쓴다. 화면과 분리해 테스트한다.
import { BU } from './bottles';
import type { Cat, TastedRecord } from './bottles';
import type { Likes } from './db';
import { flavorOf } from './scores';
import type { Flavor } from './scores';
import { inline } from './tastes';
import type { Taste } from './tastes';
import { getLang, tr } from '../i18n';
import { FLAVOR_AXES } from '../reviews/axes';
import type { FlavorAxis, FlavorScores } from '../reviews/axes';

// ── 여섯 갈래 ── 그래프의 위쪽 꼭짓점부터 시계 방향. 왼쪽은 묵직하고 진한 맛, 오른쪽은 산뜻한 맛 — 닮은 맛끼리 붙여 두어 취향이 기운 쪽이 모양으로 보인다.
// like 는 술 앞에 붙이는 말("묵직한 술")
export interface Side { axes: readonly FlavorAxis[]; readonly label: string; readonly like: string }
const side = (axes: FlavorAxis[], en: string, ko: string, like: string, likeKo: string): Side => ({ axes, get label() { return tr(en, ko); }, get like() { return tr(like, likeKo); } });
export const SIDES: readonly Side[] = [
  side(['sweet'], 'Sweet', '단맛', 'sweet', '달콤한'),
  side(['fruity', 'floral_herbal'], 'Fruit·floral', '과일·꽃', 'fruity, floral', '과일·꽃 향이 나는'),
  side(['acidity'], 'Acidity', '산미', 'tart', '새콤한'),
  side(['peat_smoky', 'spicy'], 'Smoke·spice', '스모키·스파이시', 'smoky, spicy', '스모키하거나 스파이시한'),
  side(['oak_vanilla', 'nutty_roasted'], 'Oak·nuts', '오크·견과', 'oaky, nutty', '오크·견과 향이 나는'),
  side(['body'], 'Body', '바디감', 'full-bodied', '묵직한'),
];
const at = (a: FlavorAxis) => FLAVOR_AXES.indexOf(a);
// 갈래마다 보통 술보다 두드러지는 정도(0 이면 보통). 두 가지 맛을 묶은 갈래는 더 두드러지는 쪽으로
export const sidesOf = (dev: readonly number[]): number[] => SIDES.map((s) => Math.max(...s.axes.map((a) => dev[at(a)])));
export const strongest = (sides: readonly number[]): number => sides.indexOf(Math.max(...sides));
// 그림에서 뻗는 길이(0~1). 보통 술이 꼭 절반이고, 아무리 두드러져도 1을 넘지 않는다
export const reach = (d: number): number => 0.5 + 0.42 * Math.tanh(d / 1.6);

// ── 내 술 ──
// 주종마다 몇 병인지 — 많은 것부터
export function kindsOf(records: readonly TastedRecord[]): { cat: Cat; n: number }[] {
  return (Object.keys(BU.cats) as Cat[]).map((cat) => ({ cat, n: records.filter((r) => r.cat === cat).length })).filter((k) => k.n > 0).sort((a, b) => b.n - a.n);
}
export interface Own { r: TastedRecord; f: Flavor }
// 맛을 아는 내 술. rated = 내가 리뷰에 매긴 점수 — 점수표보다 먼저 본다
export const ownOf = (records: readonly TastedRecord[], rated?: ReadonlyMap<string, FlavorScores>): Own[] =>
  records.flatMap((r) => { const f = flavorOf(r, rated?.get(r.id)); return f ? [{ r, f }] : []; });

// 여러 술의 평균. 한 병이 아주 두드러져도 취향을 통째로 끌고 가지 않게, 한 병의 몫은 이만큼까지만 센다(훈연 맥주 한 병으로 '스모크 향을 좋아한다'고 하지 않는다)
const MOST = 3;
const average = (list: readonly Own[]): number[] => FLAVOR_AXES.map((_, i) => list.reduce((sum, { f }) => sum + Math.max(-MOST, Math.min(MOST, f.dev[i])), 0) / list.length);

const ENOUGH = 3; // 좋아요한 술이 이만큼은 있어야 그 술들만으로 취향을 본다
export interface MyTaste {
  cat: Cat | null; // 한 주종의 취향이면 그 주종
  mine: Own[]; base: Own[]; // 맛을 아는 내 술 · 그 가운데 취향을 본 술
  loved: boolean; // base 가 좋아요한 술인지
  dev: number[]; sides: number[]; // 보통 술보다 두드러지는 정도 — 향미 항목(FLAVOR_AXES)마다, 갈래(SIDES)마다
}
export function tasteOf(own: Own[], likes: Likes, cat: Cat | null = null): MyTaste | null {
  const mine = cat ? own.filter((x) => x.r.cat === cat) : own, liked = mine.filter((x) => likes[x.r.id]), loved = liked.length >= ENOUGH, base = loved ? liked : mine;
  if (!base.length) return null;
  const dev = average(base);
  return { cat, mine, base, loved, dev, sides: sidesOf(dev) };
}

const SHOWS = 0.5; // 이만큼은 두드러져야 그 맛이 나는 술로 보여 준다
// 그 맛이 나는 내 술 — 취향을 본 술부터, 그 안에서는 두드러지는 순서로
export function showing({ mine, base }: MyTaste, k: number, max = 3): TastedRecord[] {
  const has = (list: Own[]) => list.map(({ r, f }) => ({ r, s: sidesOf(f.dev)[k] })).filter((x) => x.s > SHOWS).sort((a, b) => b.s - a.s);
  return [...has(base), ...has(mine.filter((x) => !base.includes(x)))].slice(0, max).map((x) => x.r);
}

// 취향 변화 — 기록한 차례로 앞뒤 절반에서 저마다 가장 두드러지는 갈래. 기록이 적어 견줄 수 없으면 null
export function shiftOf(own: Own[]): { early: number; late: number } | null {
  const timed = own.filter((x) => x.r.at).sort((a, b) => a.r.at! - b.r.at!), half = Math.floor(timed.length / 2);
  if (timed.length < 6) return null;
  const top = (list: Own[]) => strongest(sidesOf(average(list)));
  return { early: top(timed.slice(0, half)), late: top(timed.slice(half)) };
}

// ── 말로 옮기기 ──
const NOUN: Record<Cat, [string, string]> = { whisky: ['whisky', 'whiskies'], wine: ['wine', 'wines'], beer: ['beer', 'beers'], sake: ['sake', 'sakes'] };
const nounOf = (cat: Cat | null, n = 2): string => tr((cat ? NOUN[cat] : ['drink', 'drinks'])[n === 1 ? 0 : 1], cat ? BU.cats[cat].ko : '술');
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

// 무엇을 보고 하는 말인지 — "좋아요한 술 7개 기준"
export function basisOf({ cat, base: { length: n }, loved }: MyTaste): string {
  const what = nounOf(cat, n);
  return loved ? tr(`${n} ${what} you liked`, `좋아요한 ${what} ${n}개 기준`) : tr(`${n} ${what} you’ve had`, `마신 ${what} ${n}개 기준`);
}
// "묵직한 위스키" — 그 맛이 나는 내 술의 제목
export const likeOf = (k: number, cat: Cat | null): string => { const s = `${SIDES[k].like} ${nounOf(cat)}`; return getLang() === 'ko' ? s : cap(s); };

// 향 — 두드러지는 향이 취향의 이름이 된다(영어, 한국어)
const CLAN: Partial<Record<Taste, readonly [string, string]>> = {
  fruity: ['fruity', '과일파'], floral_herbal: ['floral', '꽃향기파'], nutty_roasted: ['nutty', '고소파'], oak_vanilla: ['oaky', '오크파'], spicy: ['spicy', '스파이시파'], yeast_earthy: ['earthy', '구수파'], peat_smoky: ['smoky', '스모키파'],
};
const AROMAS = Object.keys(CLAN) as Taste[];
// 혀로 느끼는 맛 — 약할 때와 진할 때의 말(영어, 한국어로 이을 때, 끝맺을 때, 취향의 이름이 될 때). 산미가 약한 것은 흔해서 말하지 않는다
type Feel = readonly [en: string, link: string, end: string, clan: string];
const FEELS: [FlavorAxis, low: Feel | null, high: Feel][] = [
  ['body', ['light-bodied', '가볍고', '가벼운', '산뜻'], ['full-bodied', '묵직하고', '묵직한', '묵직']],
  ['sweet', ['dry', '드라이하고', '드라이한', '드라이'], ['sweet', '달콤하고', '달콤한', '달콤']],
  ['acidity', null, ['tart', '새콤하고', '새콤한', '새콤']],
];
const PLAIN = 0.8, SCENT = 0.25; // 이만큼은 두드러져야 말한다 — 혀로 느끼는 맛 · 향(주종을 넘어 견주어 여러 술을 모으면 값이 작다)
// 말로 옮길 만한 것 — 가장 두드러지는 향 하나와, 혀로 느끼는 맛 둘까지(더 두드러지는 것부터)
function heard(dev: readonly number[]): { scent: Taste | null; feels: Feel[] } {
  const v = (a: FlavorAxis) => dev[at(a)], top = AROMAS.reduce((a, b) => (v(b) > v(a) ? b : a));
  const feels = FEELS.flatMap(([a, low, high]) => { const w = v(a) < 0 ? low : high; return w && Math.abs(v(a)) >= PLAIN ? [{ w, s: Math.abs(v(a)) }] : []; }).sort((a, b) => b.s - a.s).slice(0, 2).map((x) => x.w);
  return { scent: v(top) >= SCENT ? top : null, feels };
}
// 취향을 말로. full 은 두 줄("오크·바닐라 향이 나는\n달콤하고 묵직한 술"), short 는 한 줄("달콤하고 묵직한 술")
export function say({ dev, cat }: Pick<MyTaste, 'dev' | 'cat'>): { short: string; full: string } {
  const { scent: top, feels } = heard(dev), scent = top ? inline(top) : '', noun = nounOf(cat);
  if (getLang() === 'ko') {
    const smells = scent && scent + (scent.endsWith('향') ? '이 나는' : top === 'spicy' ? '한 향이 나는' : ' 향이 나는'), feel = feels.map((w, i) => w[i < feels.length - 1 ? 1 : 2]).join(' ');
    const short = `${feel || smells || '맛이 두루 고른'} ${noun}`;
    return { short, full: feel && smells ? `${smells}\n${short}` : short };
  }
  const short = feels.length ? `${cap(feels.map((w) => w[0]).join(', '))} ${noun}` : scent ? `${cap(noun)} with ${scent}` : `Evenly balanced ${noun}`;
  return { short, full: feels.length && scent ? `${short}\nwith ${scent}` : short };
}

// 취향의 이름 — "달콤한 오크파". 향이 이름이 되고 혀로 느끼는 맛 하나가 앞에서 꾸민다. 향이 두드러지지 않으면 맛이 이름이 된다("묵직한 달콤파").
// say 와 같은 것(heard)을 보고 지어, 아래의 문장과 다른 말을 하지 않는다
export function typeOf({ dev }: Pick<MyTaste, 'dev'>): string {
  const { scent, feels: [a, b] } = heard(dev), clan = scent && CLAN[scent];
  if (getLang() === 'ko') { const [front, name] = clan ? [a, clan[1]] : [b, a ? `${a[3]}파` : '골고루파']; return front ? `${front[2]} ${name}` : name; }
  const [x, y] = [a?.[0], clan ? clan[0] : b?.[0]].filter((w): w is string => !!w);
  return y ? `${cap(x)} & ${y}` : x ? `Mostly ${x}` : 'All-rounder';
}
