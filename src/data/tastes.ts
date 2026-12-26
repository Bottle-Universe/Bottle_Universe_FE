// tastes.ts — 좋아하는 맛. 술을 몰라도 답할 수 있는 맛 세 가지와, 술마다 어떤 맛이 나는지 적은 표.
// 고른 맛으로 무엇을 추천할지는 bottleGuide.ts 가 정한다. 화면과 분리해 테스트한다.
import { abvOf } from './abv';
import type { HasAbv } from './abv';
import { BU } from './bottles';
import type { Cat } from './bottles';
import { drinkOf } from './starter';
import type { Starter } from './starter';
import { getLang, tr } from '../i18n';

// ── 맛 ──
const TASTE = {
  honey: ['Honey', '꿀', '#f4bc5c'],
  citrus: ['Citrus', '레몬·자몽', '#f2e270'],
  coffee: ['Coffee', '커피', '#c49874'],
  orchard: ['Apple & pear', '사과·배', '#b0d67c'],
  vanilla: ['Vanilla', '바닐라', '#fae4b4'],
  chocolate: ['Chocolate', '초콜릿', '#d08e64'],
  peach: ['Peach', '복숭아', '#f8ac96'],
  caramel: ['Caramel', '캐러멜', '#e6a058'],
  campfire: ['Campfire', '모닥불', '#f27e48'],
  berry: ['Berries', '베리', '#e87898'],
  nuts: ['Nuts', '견과', '#d6b68c'],
  raisin: ['Raisins', '건포도', '#b486ce'],
} as const;
export type Taste = keyof typeof TASTE;
export const TASTES = Object.keys(TASTE) as Taste[];
export const tasteName = (t: Taste): string => tr(TASTE[t][0], TASTE[t][1]);
export const tasteColor = (t: Taste): string => TASTE[t][2];
export const PICKS = 3; // 고르는 맛의 수
const isTaste = (v: unknown): v is Taste => TASTES.includes(v as Taste);

// 기기에 저장해 둔 맛 읽기 — 깨졌거나 이제 없는 맛이 섞여 있으면 고르기 전으로
export function readTastes(raw: string | null): Taste[] {
  try {
    const v: unknown = JSON.parse(raw ?? 'null');
    const picks = Array.isArray(v) ? [...new Set<unknown>(v)].filter(isTaste) : [];
    return picks.length === PICKS ? picks : [];
  } catch { return []; }
}

// ── 술 ── 도감 소개 글에 그 맛이 적혀 있는 것만 넣었다. 똑같이 어울리면 앞에 있는 술을 먼저 보여 준다
const ROWS: [string, string][] = [
  ['beer_3101', 'citrus'], ['beer_2619', 'coffee caramel'], ['beer_2618', 'coffee'], ['beer_13305', 'peach'], ['beer_2817', 'orchard citrus'],
  ['beer_2818', 'orchard'], ['beer_0588', 'raisin caramel'], ['beer_18363', 'raisin caramel'], ['beer_0802', 'citrus'], ['beer_07217', 'peach'],
  ['beer_07567', 'berry'], ['beer_20313', 'honey'], ['beer_22960', 'chocolate'], ['beer_1492', 'campfire'], ['beer_2982', 'caramel nuts'],
  ['beer_24288', 'vanilla'], ['beer_1984', 'chocolate caramel coffee'],

  ['wine_030728', 'orchard citrus'], ['wine_033554', 'citrus nuts'], ['wine_114347', 'citrus'], ['wine_072420', 'berry'], ['wine_037250', 'berry'],
  ['wine_124788', 'honey peach'], ['sake_0474', 'orchard'], ['sake_0010', 'orchard'], ['sake_0413', 'citrus'], ['wine_069666', 'berry chocolate'],
  ['wine_069275', 'berry campfire'], ['wine_098238', 'orchard peach vanilla'], ['wine_037440', 'honey nuts raisin caramel'],
  ['wine_005240', 'raisin chocolate'], ['wine_038911', 'honey nuts caramel coffee'], ['wine_050448', 'coffee berry vanilla'],
  ['wine_092651', 'citrus orchard vanilla'], ['wine_049252', 'orchard nuts vanilla'], ['wine_094598', 'vanilla honey'],
  ['wine_093940', 'coffee chocolate vanilla berry'], ['wine_110907', 'campfire vanilla'], ['wine_080169', 'nuts orchard citrus campfire'],
  ['wine_087743', 'caramel campfire'], ['wine_063758', 'caramel vanilla peach honey'], ['wine_055559', 'vanilla peach citrus'],

  ['whisky_wd_0547', 'honey nuts raisin'], ['whisky_wp_0329', 'vanilla caramel orchard'], ['whisky_0777', 'caramel nuts campfire'],
  ['jpwhisky_001', 'honey orchard'], ['whisky_1260', 'orchard raisin nuts'], ['whisky_wd_0695', 'raisin caramel vanilla'],
  ['whisky_0731', 'caramel honey chocolate'], ['whisky_wp_0438', 'citrus chocolate caramel nuts'], ['whisky_wp_0152', 'honey vanilla chocolate'],
  ['whisky_wp_0262', 'honey vanilla'], ['whisky_wp_0113', 'vanilla caramel'], ['whisky_wd_0273', 'campfire peach honey citrus'],
  ['whisky_wd_0467', 'vanilla honey nuts chocolate'], ['whisky_wp_0395', 'campfire citrus'], ['whisky_wp_0293', 'campfire caramel citrus'],
  ['whisky_wd_0162', 'campfire chocolate coffee citrus'], ['whisky_wp_0231', 'orchard honey caramel vanilla'],
  ['whisky_wd_0582', 'chocolate coffee caramel raisin'], ['whisky_1197', 'vanilla caramel chocolate nuts'],
  ['whisky_wp_0002', 'honey vanilla chocolate citrus'], ['whisky_wd_0561', 'vanilla peach honey campfire'],
  ['whisky_wd_0186', 'chocolate nuts orchard berry'],
];

export interface Glass extends Starter { tastes: Taste[] }
export const GLASSES: Glass[] = ROWS.flatMap(([id, tastes]) => {
  const d = drinkOf(id);
  return d ? [{ ...d, tastes: tastes.split(' ') as Taste[] }] : [];
});
export const shared = (g: Glass, picks: Taste[]): Taste[] => picks.filter((t) => g.tastes.includes(t));

// ── 글 ── 맛 이름만 그 맛의 색으로 칠할 수 있게 조각으로 나눈 문장(components/TasteText.tsx)
export type Words = (string | { taste: Taste; text: string })[];
export const plain = (words: Words): string => words.map((w) => (typeof w === 'string' ? w : w.text)).join('');
// head = 문장이나 목록의 첫머리(영어는 대문자로 시작한다)
export const inline = (t: Taste, head = false): string => (head || getLang() === 'ko' ? tasteName(t) : tasteName(t).toLowerCase());

// "맥주 · 5.3도", "위스키 · 43도", 추정치면 "와인 · 약 14도". 도수를 모르면 주종만
export function catLine(g: HasAbv): string {
  const a = abvOf(g);
  return BU.cats[g.cat].ko + (!a ? '' : ' · ' + (a.about ? tr(`~${a.v}%`, `약 ${a.v}도`) : tr(`${a.v}%`, `${a.v}도`)));
}
