// bottleGuide.ts — 탐색 탭의 목록. 드신 술과 고른 맛으로 고르는 추천, 길잡이가 이번 주에 권하는 술, 맛과 상관없이 처음 마시기 좋은 입문 바틀.
// 화면(screens/FindScreen.tsx)과 분리해 테스트한다.
import { deal, nearTo } from './alike';
import type { Said } from './alike';
import { BU } from './bottles';
import type { Cat, TastedRecord } from './bottles';
import { displayName } from './names';
import type { Names } from './names';
import { FAMILIAR, drinkOf, familiar } from './starter';
import type { Starter } from './starter';
import type { WeekPick } from './quests';
import { GLASSES, inline, shared } from './tastes';
import type { Glass, Taste, Words } from './tastes';
import { getLang, josa, tr } from '../i18n';

export interface GuideRow { drink: Starter; why: Words; had: boolean } // why = 추천하는 까닭이나 맛 한 줄, had = 마셔 본 술
export interface GuideSection { key: string; title: string; note: string | null; rows: GuideRow[] }
// 추천에 반영할 내 기록 — 추천에서 뺀 술의 id, 시음 기록, 마신 술의 좋아요와 관심에 담은 술
export interface Known extends Said { hidden: ReadonlySet<string>; tasted: TastedRecord[] }

const TOP = 10, MEET = 8; // 한 묶음에서 보여 주는 최대 수, 그중 고른 맛이 둘 이상 만나는 술
const hadIn = (known: Known): ReadonlySet<string> => new Set(known.tasted.flatMap((r) => familiar(r)?.id ?? []));
// 마셔 본 술은 끝으로
const newFirst = (rows: GuideRow[]) => [...rows.filter((r) => !r.had), ...rows.filter((r) => r.had)];

// 그 술에서 나는 맛 — 고른 맛을 앞에 두고 색을 입힌다
function notes(g: Glass, picks: Taste[]): Words {
  const mine = shared(g, picks);
  return [...mine, ...g.tastes.filter((t) => !mine.includes(t))]
    .flatMap((t, i): Words => [...(i ? [', '] : []), mine.includes(t) ? { taste: t, text: inline(t, !i) } : inline(t, !i)]);
}

// ── 좋아하는 맛으로 찾은 술 ── 고른 맛이 많이 만나는 술부터, 같으면 다른 맛이 덜 섞인 술부터
const WEIGHT: Record<Cat, number> = { beer: 0, wine: 1, sake: 1, whisky: 2 }; // 가벼운 술, 중간, 진한 술
// 여러 줄에서 하나씩 돌아가며 뽑는다 — 한 주종이나 한 가지 맛으로 쏠리지 않게
const weave = <X,>(lists: X[][]): X[] => Array.from({ length: Math.max(...lists.map((l) => l.length)) }, (_, i) => lists.flatMap((l) => l.slice(i, i + 1))).flat();
const spread = (list: Glass[], from = 0): Glass[] => weave([0, 1, 2].map((k) => list.filter((g) => WEIGHT[g.cat] === (from + k) % 3)));

export function tasteRows(picks: Taste[], off: (d: Starter) => boolean = () => false): GuideRow[] {
  const pool = GLASSES.filter((g) => !off(g)).sort((a, b) => a.tastes.length - b.tastes.length), meet = (n: number) => pool.filter((g) => shared(g, picks).length === n);
  // 맛 하나만 만나는 술은 고른 맛마다 번갈아, 저마다 다른 주종부터
  const one = weave(picks.map((t, i) => spread(meet(1).filter((g) => g.tastes.includes(t)), i)));
  return [...[...spread(meet(3)), ...spread(meet(2))].slice(0, MEET), ...one].slice(0, TOP).map((g) => ({ drink: g, why: notes(g, picks), had: false }));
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

// 한 줄 소개 — 나는 맛을 알면 그 맛을(고른 맛은 색으로), 아니면 입문 목록의 설명이나 도감의 시음 노트를 적는다
const GLASS = new Map(GLASSES.map((g) => [g.id, g])), EASY = new Map(BASIC.map(([id, en, ko]) => [id, [en, ko] as const]));
function about(d: Starter, picks: Taste[]): Words {
  const g = GLASS.get(d.id), easy = EASY.get(d.id);
  return g ? notes(g, picks) : easy ? [tr(...easy)] : BU.get(d.id)?.notes.length ? [BU.get(d.id)!.notes.join(', ')] : [];
}

// ── 추천 ── 취향 맞춤(좋아요한 술과 드신 술에 가까운 술), 고른 맛이 나는 술. 두 묶음에 같은 술이 나오지 않고, 이미 마신 술과 추천에서 뺀 술은 나오지 않는다
export const SHOW = 3; // 두 묶음을 함께 보여 줄 때 먼저 보이는 수

// 까닭에 적는 이름 — 산지와 빈티지를 빼고("Cloudy Bay 2014 Sauvignon Blanc (Marlborough)" → "Cloudy Bay Sauvignon Blanc"), 그래도 두 줄을 넘을 만큼 길면 낱말 사이에서 줄인다
function brief(b: Names, cat: Cat): string {
  const name = displayName(b).replace(/\([^)]*\)/g, ' '), s = (cat === 'wine' ? name.replace(/\b(NV|(19|20)\d{2})\b/g, ' ') : name).replace(/\s+/g, ' ').trim();
  const max = /[가-힣]/.test(s) ? 24 : 44, at = s.lastIndexOf(' ', max);
  return s.length <= max ? s : s.slice(0, at > 0 ? at : max) + '…';
}
function likeWhy(b: Names, cat: Cat): Words {
  const drank = brief(b, cat);
  return getLang() === 'ko' ? [{ drank }, josa(drank, '과', '와') + ' 비슷해요'] : ['Similar to ', { drank }];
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

export function pickSections(picks: Taste[], known: Known): GuideSection[] {
  const seen = hadIn(known), off = (d: Starter) => seen.has(d.id) || known.hidden.has(d.id);
  // 좋아요한 술이 있으면 그 술로만 고른다. 그것만으로 처음 보이는 줄을 채우지 못하면 드신 술을 모두 본다(좋아요한 술부터)
  const all = nearTo(known.tasted, off, known), loved = all.filter((x) => x.loved), only = deal(loved, SHOW).length === SHOW, near = only ? loved : all;
  const basis = only ? tr('Based on bottles you liked', '좋아요를 누른 술을 기반으로 추천해요')
    : loved.length ? tr('Based on bottles you liked and tasted', '좋아요를 누른 술과 드신 술을 기반으로 추천해요')
      : tr('Like a bottle and I’ll base these on it', '좋아요를 누르면 그 술을 기반으로 추천해요');
  const ids = (list: { drink: Starter }[]) => new Set(list.map((x) => x.drink.id));
  // 비슷한 술의 맨 앞 셋은 언제나 보인다. 그 셋만 빼고 고른 맛이 나는 술을 먼저 고른 다음, 비슷한 술의 나머지를 채운다 — 맛이 가장 잘 맞는 술이 접힌 줄에 숨지 않게
  const front = ids(deal(near, SHOW)), mine = picks.length ? tasteRows(picks, (d) => off(d) || front.has(d.id)) : [];
  const drunk = deal(near, TOP, ids(mine)).map(({ drink, like }): GuideRow => ({ drink, why: likeWhy(like, drink.cat), had: false }));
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
  const seen = hadIn(known), fit = (d: Starter) => { const g = GLASS.get(d.id); return g ? shared(g, picks).length : 0; };
  const last = (d: Starter) => (cl && d.kind === 'dessert' ? 1 : 0); // 셰리·포트는 화이트·레드 계열이지만, 그 와인을 찾는 사람이 떠올리는 술은 아니다
  const pool = FAMILIAR.filter((d) => (cl ? d.cl === cl : d.cat === cat) && !known.hidden.has(d.id)).sort((a, b) => last(a) - last(b) || fit(b) - fit(a));
  return newFirst(pool.map((d) => ({ drink: d, why: about(d, picks), had: seen.has(d.id) }))).slice(0, TOP);
}
