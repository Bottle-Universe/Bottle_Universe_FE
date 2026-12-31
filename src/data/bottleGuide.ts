// bottleGuide.ts — 탐색 탭의 목록. 드신 술과 고른 맛으로 고르는 추천, 길잡이가 이번 주에 권하는 술, 맛과 상관없이 처음 마시기 좋은 입문 바틀.
// 화면(screens/FindScreen.tsx)과 분리해 테스트한다.
import { basesOf, brandOf, deal, nearTo } from './alike';
import type { Alike, Said } from './alike';
import { BU } from './bottles';
import type { Cat, TastedRecord } from './bottles';
import { nameKey } from './localNames';
import { listName } from './names';
import type { Names } from './names';
import { CLEAR, drinkFrom, meets, scored, scoredOf, startling, strong, traits } from './scores';
import type { Flavor, Scored, Trait } from './scores';
import { FAMILIAR, drinkOf, familiar } from './starter';
import type { Starter } from './starter';
import type { WeekPick } from './quests';
import { TASTES, inline } from './tastes';
import type { Taste, Words } from './tastes';
import { FLAVOR_AXES } from '../reviews/axes';
import { getLang, josa, tr } from '../i18n';

export interface GuideRow { drink: Starter; why: Words; had: boolean } // why = 추천하는 까닭이나 맛 한 줄, had = 마셔 본 술
export interface GuideSection { key: string; title: string; note: string | null; rows: GuideRow[] }
// 추천에 반영할 내 기록 — 추천에서 뺀 술의 id, 시음 기록, 마신 술의 좋아요와 내가 매긴 점수, 관심에 담은 술
export interface Known extends Said { hidden: ReadonlySet<string>; tasted: TastedRecord[] }

const TOP = 10; // 한 묶음에서 보여 주는 최대 수
const hadIn = (known: Known): ReadonlySet<string> => new Set(known.tasted.flatMap((r) => familiar(r)?.id ?? []));
// 권하지 않을 술 — 이미 마셨거나 추천에서 뺀 술. 라벨 스캔이나 검색으로 기록하면 id 가 다를 수 있어 이름으로도 견준다(와인은 빈티지가 달라도 같은 술로 본다)
function offOf(known: Known): (d: Starter) => boolean {
  const key = (cat: Cat, n: Names) => `${cat} ${nameKey(n)}`, ids = new Set([...hadIn(known), ...known.tasted.map((r) => r.id), ...known.hidden]);
  const names = new Set([...known.tasted.map((r) => key(r.cat, r)), ...[...known.hidden].flatMap((id) => { const s = scoredOf(id), d = s && drinkFrom(s); return d ? key(d.cat, d.names) : []; })]);
  return (d) => ids.has(d.id) || names.has(key(d.cat, d.names));
}
// 마셔 본 술은 끝으로
const newFirst = (rows: GuideRow[]) => [...rows.filter((r) => !r.had), ...rows.filter((r) => r.had)];

// 그 술에서 뚜렷한 맛 — 고른 맛을 앞에 두고 색을 입힌다
const notes = (f: Flavor, picks: Taste[]): Words => (strong(f, TASTES, picks) as Taste[])
  .flatMap((t, i): Words => [...(i ? [', '] : []), picks.includes(t) ? { taste: t, text: inline(t, !i) } : inline(t, !i)]);

// ── 좋아하는 맛으로 찾은 술 ── 점수가 있는 술 전체에서, 고른 맛이 고루 뚜렷한 술부터. 같은 주종만 이어지지 않게 섞고, 한 브랜드는 한 병만
const MEET = 2, MIX = 0.55, LEAD = 1 / 6; // 고른 맛이 둘은 뚜렷해야 권한다. 앞에 나온 주종은 한 병마다 이만큼 뒤로. 사진이 있고 구하기 쉬운 술을 앞세우는 정도
export function tasteRows(picks: Taste[], off: (d: Starter) => boolean = () => false): GuideRow[] {
  const lists = new Map<Cat, { s: Scored; score: number }[]>(), clear = (s: Scored, t: Taste) => s.v[FLAVOR_AXES.indexOf(t)] >= CLEAR;
  for (const s of scored()) {
    if (startling(s, picks)) continue;
    const { count, score } = meets(s, picks);
    if (count >= MEET) (lists.get(s.cat) ?? lists.set(s.cat, []).get(s.cat)!).push({ s, score: score + s.lead * LEAD });
  }
  const turn = [...lists.values()].map((all) => ({ all: all.sort((a, b) => b.score - a.score), seen: 0 })), brands = new Set<string>(), out: GuideRow[] = [];
  const best = (ok: (s: Scored) => boolean) => turn.flatMap((of) => {
    const hit = of.all.find(({ s }) => { if (!ok(s)) return false; const d = drinkFrom(s); return !off(d) && !brands.has(brandOf(d.names)); });
    return hit ? [{ of, s: hit.s, score: hit.score - MIX * of.seen }] : [];
  }).sort((a, b) => b.score - a.score)[0];
  let left = picks; // 아직 한 병도 나오지 않은 맛 — 그 맛이 뚜렷한 술부터 권해, 고른 맛이 저마다 처음 보이는 줄에 나오게 한다
  while (out.length < TOP) {
    const next = best((s) => left.some((t) => clear(s, t))) ?? best(() => true);
    if (!next) break;
    const drink = drinkFrom(next.s);
    next.of.seen++; brands.add(brandOf(drink.names)); left = left.filter((t) => !clear(next.s, t));
    out.push({ drink, why: notes(next.s, picks), had: false });
  }
  return out;
}

// ── 입문 바틀 ── 순하거나 맛이 분명해 처음에 마시기 좋은 술. 까닭은 공식 시음 노트에 나오는 맛과 성격만 적는다. 저마다 가볍고 마시기 쉬운 술부터
const BASIC: [string, string, string][] = [
  ['beer_07217', 'A fruit beer made with peach juice.', '복숭아즙을 넣은 과일 맥주예요.'],
  ['beer_2619', 'A smooth, creamy dark beer with softer bitterness.', '쓴맛이 덜하고 크림처럼 부드러운 흑맥주예요.'],
  ['beer_3101', 'A wheat beer with refreshing citrus.', '시트러스 향이 상큼한 밀맥주예요.'],
  ['beer_1308', 'A light, clean finish that goes well with food.', '뒷맛이 가볍고 깔끔해서 음식과 잘 어울려요.'],
  ['beer_1185', 'A crisp lager with a mild hoppy bitterness.', '깔끔하고 은은한 쌉싸름함이 있는 라거예요.'],

  ['wine_124788', 'Honey and sweet peach, with soft bubbles.', '꿀과 복숭아 향이 나는 달콤한 와인이에요. 거품도 부드러워요.'],
  ['wine_095138', 'Crisp and zesty, with bright passionfruit and citrus.', '열대과일과 시트러스 향이 또렷하고 상큼한 화이트 와인이에요.'],
  ['wine_076698', 'Dark berries and sweet vanilla, round and soft.', '짙은 베리와 바닐라 향이 나고 부드럽게 넘어가요.'],
  ['wine_037250', 'Dark berries and cassis, with balanced tannins.', '짙은 베리 향에 적당한 떫은맛이 있는 레드 와인이에요.'],
  ['wine_072420', 'A velvety red full of ripe blueberry and blackberry.', '블루베리와 블랙베리 향이 짙고 부드러운 레드 와인이에요.'],

  ['sake_0189', 'Light and easy, almost like water.', '물처럼 가볍고 산뜻하게 넘어가요.'],
  ['sake_0474', 'Fruity and fragrant, with a clean finish.', '과일 향이 화려하고 뒷맛이 깔끔해요.'],
  ['sake_0586', 'A light, dry sake with a clean finish.', '가볍고 달지 않아 뒷맛이 깔끔한 사케예요.'],
  ['sake_0413', 'Soft rice flavor with a clean finish.', '부드러운 쌀 맛에 뒷맛이 깔끔한 사케예요.'],
  ['sake_0232', 'Dry, with a clean, crisp finish.', '달지 않고 깔끔하게 떨어져요.'],

  ['whisky_wp_0262', 'Light and mild, with honey and vanilla.', '가볍고 순해요. 꿀과 바닐라 맛이 나요.'],
  ['whisky_1260', 'Apple and pear, sweet and well balanced.', '사과와 배 향에 단맛이 있고, 균형이 좋아요.'],
  ['whisky_0777', 'Sweet caramel and vanilla, with a gentle wisp of smoke.', '달콤한 캐러멜과 바닐라 향에 은은한 연기 향이 어우러져요.'],
  ['whisky_wd_0547', 'Honey, gentle nuttiness and soft sherry notes.', '꿀과 고소한 견과, 은은한 셰리 향이 부드럽게 어우러져요.'],
  ['whisky_wp_0329', 'A bourbon with vanilla and caramel.', '바닐라와 캐러멜 맛이 나는 버번이에요.'],
];
export const BASIC_CATS: Cat[] = ['beer', 'wine', 'sake', 'whisky'];

const HOW: Record<Cat, () => string> = {
  beer: () => tr('Serve it cold, in a glass.', '차갑게, 잔에 따라 드셔 보세요.'),
  wine: () => tr('Take it slowly, with food.', '식사와 함께 천천히 드셔 보세요.'),
  sake: () => tr('Serve it chilled, in a small cup.', '차갑게, 작은 잔으로 드셔 보세요.'),
  whisky: () => tr('A highball is an easy way in.', '하이볼로 시작하면 편해요.'),
};

// only = 한 주종만 볼 때
export function basicSections(known: Known, only: Cat | null = null): GuideSection[] {
  const seen = hadIn(known), rows = BASIC.flatMap(([id, en, ko]): GuideRow[] => {
    const d = known.hidden.has(id) ? undefined : drinkOf(id);
    return d ? [{ drink: d, why: [tr(en, ko)], had: seen.has(id) }] : [];
  });
  return BASIC_CATS.filter((c) => !only || c === only)
    .map((c) => ({ key: c, title: BU.cats[c].ko, note: HOW[c](), rows: newFirst(rows.filter((r) => r.drink.cat === c)) }))
    .filter((s) => s.rows.length);
}

// 한 줄 소개 — 뚜렷한 맛을(고른 맛은 색으로), 그런 맛이 없는 순한 술이면 입문 목록의 설명이나 도감의 시음 노트를 적는다
const EASY = new Map(BASIC.map(([id, en, ko]) => [id, [en, ko] as const]));
function about(d: Starter, picks: Taste[]): Words {
  const f = scoredOf(d.id), easy = EASY.get(d.id), tastes = f ? notes(f, picks) : [];
  return tastes.length ? tastes : easy ? [tr(...easy)] : BU.get(d.id)?.notes.length ? [BU.get(d.id)!.notes.join(', ')] : [];
}

// ── 추천 ── 취향 맞춤(좋아요한 술과 드신 술에 닮은 술), 고른 맛이 나는 술. 두 묶음에 같은 술이 나오지 않고, 이미 마신 술과 추천에서 뺀 술은 나오지 않는다
export const SHOW = 3; // 두 묶음을 함께 보여 줄 때 먼저 보이는 수

// 까닭에 적는 이름 — 괄호 안의 말을 빼고, 그래도 두 줄을 넘을 만큼 길면 낱말 사이에서 줄인다
function brief(b: Names, cat: Cat): string {
  const s = listName(b, cat).replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const max = /[가-힣]/.test(s) ? 24 : 44, at = s.lastIndexOf(' ', max);
  return s.length <= max ? s : s.slice(0, at > 0 ? at : max) + '…';
}
// 닮은 맛을 말로 — [이어질 때, 끝날 때, 영어]
type Say = readonly [string, string, string];
const SAY: Partial<Record<Trait['axis'], Say>> = {
  peat_smoky: ['스모키하고', '스모키해요', 'smoky'], nutty_roasted: ['고소하고', '고소해요', 'nutty'], oak_vanilla: ['오크향이 나고', '오크향이 나요', 'oaky'], fruity: ['과일향이 나고', '과일향이 나요', 'fruity'],
  floral_herbal: ['향긋하고', '향긋해요', 'floral'], spicy: ['스파이시하고', '스파이시해요', 'spicy'], yeast_earthy: ['구수하고', '구수해요', 'earthy'],
  sweet: ['달콤하고', '달콤해요', 'sweet'], acidity: ['새콤하고', '새콤해요', 'tart'], umami: ['감칠맛 있고', '감칠맛이 나요', 'savory'], body: ['묵직하고', '묵직해요', 'full-bodied'],
};
const FAINT: typeof SAY = { sweet: ['달지 않고', '달지 않아요', 'dry'], body: ['가볍고', '가벼워요', 'light'] }; // 함께 약한 것이 닮은 점일 때
// "라가불린 16년처럼 스모키해요". 함께 두드러지는 맛을 짚을 수 없으면 비슷하다고만 한다
function likeWhy({ base, taste }: Alike): Words {
  const drank = brief(base.names, base.cat), [a, b] = traits(base.taste, taste).flatMap(({ axis, low }): Say[] => { const say = (low ? FAINT : SAY)[axis]; return say ? [say] : []; });
  if (getLang() === 'ko') return [{ drank }, a ? '처럼 ' + (b ? `${a[0]} ${b[1]}` : a[1]) : josa(drank, '과', '와') + ' 비슷해요'];
  return [a ? `${a[2][0].toUpperCase()}${a[2].slice(1)}${b ? ` and ${b[2]}` : ''}, like ` : 'Similar to ', { drank }];
}

// 아직 맛도 기록도 없을 때 — 주종마다 널리 알려지고 처음 마시기에도 편한 술. 까닭은 저마다 다른 맛
const FIRST: [id: string, en: string, ko: string][] = [
  ['whisky_1260', 'If you like fresh, fruity aromas', '산뜻한 과일 향이 좋다면'],
  ['wine_124788', 'If you like honey and sweet peach', '꿀과 달콤한 복숭아 향이 좋다면'],
  ['beer_3101', 'If you like refreshing citrus', '상큼한 시트러스 향이 좋다면'],
  ['whisky_wd_0547', 'If you like soft, honeyed aromas', '꿀처럼 부드러운 향이 좋다면'],
  ['sake_0474', 'If you like fragrant fruit and a clean finish', '화려한 과일 향과 깔끔한 뒷맛이 좋다면'],
  ['wine_037250', 'If you like dark berries', '짙은 베리 향이 좋다면'],
  ['whisky_wp_0329', 'If you like caramel and vanilla', '캐러멜과 바닐라 향이 좋다면'],
  ['beer_2619', 'If you like coffee and a creamy texture', '커피 향과 크림 같은 부드러움이 좋다면'],
  ['whisky_wp_0198', 'If you like rich, dried-fruit aromas', '말린 과일처럼 진한 향이 좋다면'],
  ['whisky_0777', 'If you are curious about gentle smoke', '은은한 훈연 향이 궁금하다면'],
];

// 탭을 다시 열 때마다 같은 답을 처음부터 구하지 않게 마지막 답을 기억해 둔다. 묻는 것이 하나라도 달라지면 다시 구한다
let last: { by: unknown[]; out: GuideSection[] } = { by: [], out: [] };
export function pickSections(picks: Taste[], known: Known): GuideSection[] {
  const by = [getLang(), known.likes, known.rated, ...[picks, known.tasted, known.hidden, known.wanted ?? []].flatMap((l) => ['/', ...l])];
  if (by.length !== last.by.length || by.some((x, i) => x !== last.by[i])) last = { by, out: choose(picks, known) };
  return last.out;
}
function choose(picks: Taste[], known: Known): GuideSection[] {
  const off = offOf(known), bases = basesOf(known.tasted, known), loved = bases.filter((b) => b.loved);
  // 좋아요한 술이 있으면 그 술로만 고른다. 그것만으로 처음 보이는 줄을 채우지 못하면 드신 술을 모두 본다(좋아요한 술부터)
  let near = nearTo(loved, known), front = deal(near, SHOW, off);
  const only = front.length === SHOW;
  if (!only) { near = nearTo(bases, known); front = deal(near, SHOW, off); }
  const basis = only ? tr('Based on bottles you liked', '좋아요를 누른 술을 기반으로 추천해요')
    : loved.length ? tr('Based on bottles you liked and tasted', '좋아요를 누른 술과 드신 술을 기반으로 추천해요')
      : tr('Like a bottle and I’ll base these on it', '좋아요를 누르면 그 술을 기반으로 추천해요');
  // 닮은 술의 맨 앞 셋은 언제나 보인다. 그 셋만 빼고 고른 맛이 나는 술을 먼저 고른 다음, 닮은 술의 나머지를 채운다 — 맛이 가장 잘 맞는 술이 접힌 줄에 숨지 않게
  const shown = new Set(front.map((x) => x.drink.id)), mine = picks.length ? tasteRows(picks, (d) => shown.has(d.id) || off(d)) : [];
  const drunk = deal(near, TOP, off, new Set(mine.map((r) => r.drink.id))).map((x): GuideRow => ({ drink: x.drink, why: likeWhy(x), had: false }));
  const sections: GuideSection[] = [
    { key: 'drunk', title: tr('Picked for your taste', '내 취향 맞춤 추천'), note: basis, rows: drunk },
    { key: 'taste', title: tr('Found by flavor', '좋아하는 맛으로 찾은 술'), note: tr('Your flavors · ', '고른 맛 · ') + picks.map((t, i) => inline(t, !i)).join(', '), rows: mine },
  ].filter((s) => s.rows.length);
  if (sections.length) return sections;
  const first = FIRST.flatMap(([id, en, ko]): GuideRow[] => { const d = drinkOf(id); return d && !off(d) ? [{ drink: d, why: [tr(en, ko)], had: false }] : []; });
  return first.length ? [{ key: 'first', title: tr('Good places to start', '이런 술은 어때요?'), note: null, rows: first }] : [];
}

// ── 길잡이가 이번 주에 권하는 술 ── 그 향미 계열이나 주종에서 앱이 이름을 아는 술. 고른 맛이 나는 술부터, 마셔 본 술은 끝으로
export function weekRows({ cl, cat }: Pick<WeekPick, 'cl' | 'cat'>, picks: Taste[], known: Known): GuideRow[] {
  const seen = hadIn(known), fit = (d: Starter) => { const f = scoredOf(d.id); return f && picks.length ? meets(f, picks).count : 0; };
  const last = (d: Starter) => (cl && d.kind === 'dessert' ? 1 : 0); // 셰리·포트는 화이트·레드 계열이지만, 그 와인을 찾는 사람이 떠올리는 술은 아니다
  const pool = FAMILIAR.filter((d) => (cl ? d.cl === cl : d.cat === cat) && !known.hidden.has(d.id)).sort((a, b) => last(a) - last(b) || fit(b) - fit(a));
  return newFirst(pool.map((d) => ({ drink: d, why: about(d, picks), had: seen.has(d.id) }))).slice(0, TOP);
}
