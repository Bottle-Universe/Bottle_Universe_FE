// bottleGuide.ts — 바틀 길잡이의 두 목록. 고른 맛에 어울리는 바틀과, 맛과 상관없이 처음 마시기 좋은 바틀.
// 화면(screens/BottleGuideScreen.tsx)과 분리해 테스트한다.
import { BU } from './bottles';
import type { Cat, TastedRecord } from './bottles';
import { drinkOf } from './starter';
import type { Starter } from './starter';
import { sameDrink } from './localNames';
import { GLASSES, inline, shared } from './tastes';
import type { Glass, Taste, Words } from './tastes';
import { getLang, josa, tr } from '../i18n';

export interface GuideRow { drink: Starter; why: Words; had: boolean } // why = 추천하는 까닭 한 줄, had = 마셔 본 술
export interface GuideSection { key: string; title: Words; note: string | null; rows: GuideRow[] }
// 추천에 반영할 내 기록 — "내 취향 아님"으로 숨긴 술의 id 와 시음 기록
export interface Known { hidden: ReadonlySet<string>; tasted: TastedRecord[] }

const MEET = 8, EACH = 4; // 맛이 둘 이상 겹치는 술(모두 합해), 맛 하나만 겹치는 술을 보여 주는 최대 수

// 가벼운 술부터 — 맥주, 와인·사케, 위스키. 그 안에서는 도수 순(모르는 사케는 15도로 본다)
const WEIGHT: Record<Cat, number> = { beer: 0, wine: 1, sake: 1, whisky: 2 };
const lighter = (a: Starter, b: Starter) => WEIGHT[a.cat] - WEIGHT[b.cat] || (a.abv ?? 15) - (b.abv ?? 15);

const hadOf = (d: Starter, known: Known) => known.tasted.some((r) => r.cat === d.cat && sameDrink(d, r));
// 마셔 본 술은 섹션 끝으로
const newFirst = (rows: GuideRow[]) => [...rows.filter((r) => !r.had), ...rows.filter((r) => r.had)];

// 가벼운 술·중간·진한 술에서 돌아가며 n 개 — 한 주종으로 쏠리지 않게. 저마다 앞에 있는 술부터
function spread<X extends { g: Glass }>(list: X[], n: number): X[] {
  const left = [0, 1, 2].map((k) => list.filter((x) => WEIGHT[x.g.cat] === k)), out: X[] = [];
  while (out.length < n && left.some((l) => l.length)) for (const l of left) if (l.length && out.length < n) out.push(l.shift()!);
  return out;
}

// 그 술에서 나는 맛 — 고른 맛을 앞에 두고 색을 입힌다
function notes(g: Glass, picks: Taste[]): Words {
  const mine = shared(g, picks);
  return [...mine, ...g.tastes.filter((t) => !mine.includes(t))]
    .flatMap((t, i): Words => [...(i ? [', '] : []), mine.includes(t) ? { taste: t, text: inline(t, !i) } : inline(t, !i)]);
}

// ── 내 취향 ── 고른 맛이 많이 만나는 술부터 — 셋 모두, 둘, 그 아래에 맛 하나씩. 묶음 안에서는 가벼운 술부터
export function tasteSections(picks: Taste[], known: Known): GuideSection[] {
  const pool = GLASSES.filter((g) => !known.hidden.has(g.id)).map((g) => ({ g, n: shared(g, picks).length, had: hadOf(g, known) })).filter((x) => x.n);
  // 마셔 보지 않은 술, 다른 맛이 덜 섞인 술부터 고른다
  const pick = (list: typeof pool, n: number) => spread([...list].sort((a, b) => Number(a.had) - Number(b.had) || a.g.tastes.length - b.g.tastes.length), n);
  const rows = (list: typeof pool) => newFirst([...list].sort((a, b) => lighter(a.g, b.g)).map(({ g, had }) => ({ drink: g, why: notes(g, picks), had })));
  const all = pick(pool.filter((x) => x.n > 2), MEET);
  return [
    { key: 'all', title: [tr('All three of your flavors', '세 가지 맛이 모두 만나요')], note: null, rows: rows(all) },
    { key: 'two', title: [tr('Two of your flavors', '두 가지 맛이 만나요')], note: null, rows: rows(pick(pool.filter((x) => x.n === 2), MEET - all.length)) },
    ...picks.map((t): GuideSection => ({
      key: t, note: null,
      title: getLang() === 'ko' ? [{ taste: t, text: inline(t) }, josa(inline(t), '이', '가') + ' 느껴지는 바틀'] : ['Bottles with ', { taste: t, text: inline(t) }],
      rows: rows(pick(pool.filter((x) => x.n === 1 && x.g.tastes.includes(t)), EACH)),
    })),
  ].filter((s) => s.rows.length);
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
  const rows = BASIC.flatMap(([id, en, ko]): GuideRow[] => {
    const d = known.hidden.has(id) ? undefined : drinkOf(id);
    return d ? [{ drink: d, why: [tr(en, ko)], had: hadOf(d, known) }] : [];
  });
  return BASIC_CATS.filter((c) => !only || c === only)
    .map((c) => ({ key: c, title: [BU.cats[c].ko], note: HOW[c](), rows: newFirst(rows.filter((r) => r.drink.cat === c)) }))
    .filter((s) => s.rows.length);
}
