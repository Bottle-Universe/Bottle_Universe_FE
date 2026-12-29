// tastes.ts — 좋아하는 맛. 리뷰와 같은 향미 항목(reviews/axes.ts) 가운데, 술을 몰라도 답할 수 있는 열둘에서 세 가지를 고른다.
// 고른 맛으로 무엇을 추천할지는 bottleGuide.ts 가 정한다. 화면과 분리해 테스트한다.
import { abvOf } from './abv';
import type { HasAbv } from './abv';
import { BU } from './bottles';
import { AXIS_INFO } from '../reviews/axes';
import type { FlavorAxis } from '../reviews/axes';
import { getLang, tr } from '../i18n';

// ── 맛 ── 타닌·알코올감·여운은 뺐다. 처음 온 사람이 좋아한다고 답하기 어렵다
// [별의 색, 영어 문장에 넣는 이름, 쉬운 예] — 항목의 이름만 보고는 어떤 맛인지 떠올리기 어려워, 맛을 누르면 예를 보여 준다
const TASTE = {
  sweet: ['#f4bc5c', 'sweetness', 'Like honey or caramel', '꿀이나 캐러멜 같은 단맛'],
  carbonation: ['#9fd6ea', 'bubbles', 'A lively, tingly fizz', '입안에서 톡톡 터지는 거품'],
  nutty_roasted: ['#c49874', 'nuts & roast', 'Like coffee, chocolate or nuts', '커피나 초콜릿 같은 고소한 향'],
  floral_herbal: ['#b0d67c', 'flowers & herbs', 'Like blossoms or fresh herbs', '꽃이나 풀잎 같은 향긋함'],
  body: ['#b9a0dc', 'full body', 'Rich and heavy in the mouth', '입안을 채우는 묵직한 느낌'],
  oak_vanilla: ['#fae4b4', 'oak & vanilla', 'Vanilla from oak barrels', '나무통에서 배어든 바닐라 향'],
  fruity: ['#f08ca0', 'fruit', 'Like apple, peach or berries', '사과나 복숭아, 베리 같은 향'],
  umami: ['#f8ac96', 'umami', 'Savory, like a good broth', '진한 국물처럼 깊은 맛'],
  peat_smoky: ['#f27e48', 'peat & smoke', 'Like the smoke of a campfire', '모닥불처럼 피어나는 연기 향'],
  acidity: ['#f2e270', 'acidity', 'Tart, like lemon', '레몬처럼 새콤한 맛'],
  yeast_earthy: ['#d6b68c', 'yeast & earth', 'Like fresh bread or damp earth', '갓 구운 빵이나 흙 같은 향'],
  spicy: ['#e2705c', 'spice', 'Like pepper or cinnamon', '후추나 계피 같은 알싸한 향'],
} as const satisfies Partial<Record<FlavorAxis, readonly [string, string, string, string]>>;
export type Taste = keyof typeof TASTE;
export const TASTES = Object.keys(TASTE) as Taste[];
// 리뷰와 같은 이름. 한국어는 좁은 자리에서도 한 덩어리로 읽히게 가운뎃점에 붙여 쓴다("꽃·허브")
export const tasteName = (t: Taste): string => (getLang() === 'ko' ? AXIS_INFO[t].label.replace(/ · /g, '·') : AXIS_INFO[t].label);
export const tasteColor = (t: Taste): string => TASTE[t][0];
export const tasteHint = (t: Taste): string => tr(TASTE[t][2], TASTE[t][3]);
export const PICKS = 3; // 고르는 맛의 수
const isTaste = (v: unknown): v is Taste => TASTES.includes(v as Taste);

// 맛을 꿀·커피 같은 낱말로 고르던 때에 저장한 답 → 지금 항목. 앞의 것일수록 가깝다
const WORDS: Record<string, Taste[]> = {
  honey: ['sweet', 'floral_herbal', 'fruity'], citrus: ['acidity', 'fruity', 'floral_herbal'], coffee: ['nutty_roasted', 'body', 'spicy'], orchard: ['fruity', 'acidity', 'floral_herbal'],
  vanilla: ['oak_vanilla', 'sweet', 'body'], chocolate: ['nutty_roasted', 'sweet', 'body'], peach: ['fruity', 'sweet', 'floral_herbal'], caramel: ['oak_vanilla', 'sweet', 'nutty_roasted'],
  campfire: ['peat_smoky', 'yeast_earthy', 'spicy'], berry: ['fruity', 'acidity', 'sweet'], nuts: ['nutty_roasted', 'yeast_earthy', 'body'], raisin: ['fruity', 'sweet', 'spicy'],
};
// 셋이 서로 다른 항목이 되는 길 가운데 가장 가까운 것
function renew([a, b, c]: string[]): Taste[] {
  const ways = WORDS[a].flatMap((x, i) => WORDS[b].flatMap((y, j) => WORDS[c].map((z, k) => ({ picks: [x, y, z], far: i + j + k }))));
  return ways.filter((w) => new Set(w.picks).size === PICKS).sort((x, y) => x.far - y.far)[0]?.picks ?? [];
}

// 기기에 저장해 둔 맛 읽기 — 깨졌거나 모르는 맛이 섞여 있으면 고르기 전으로
export function readTastes(raw: string | null): Taste[] {
  try {
    const v: unknown = JSON.parse(raw ?? 'null'), all = Array.isArray(v) ? [...new Set<unknown>(v)] : [];
    if (all.length !== PICKS) return [];
    if (all.every(isTaste)) return all;
    return all.every((w): w is string => typeof w === 'string' && Object.hasOwn(WORDS, w)) ? renew(all) : [];
  } catch { return []; }
}

// ── 글 ── 맛 이름은 그 맛의 색으로, 드신 술의 이름(drank)은 별의 금색으로 칠할 수 있게 조각으로 나눈 문장(components/TasteText.tsx)
export type Words = (string | { taste: Taste; text: string } | { drank: string })[];
export const plain = (words: Words): string => words.map((w) => (typeof w === 'string' ? w : 'drank' in w ? w.drank : w.text)).join('');
// 문장이나 목록에 넣는 이름. head = 첫머리(영어는 대문자로 시작한다)
export function inline(t: Taste, head = false): string {
  if (getLang() === 'ko') return tasteName(t);
  const said = TASTE[t][1];
  return head ? said[0].toUpperCase() + said.slice(1) : said;
}

// "맥주 · 5.3도", "위스키 · 43도", 추정치면 "와인 · 약 14도". 도수를 모르면 주종만
export function catLine(g: HasAbv): string {
  const a = abvOf(g);
  return BU.cats[g.cat].ko + (!a ? '' : ' · ' + (a.about ? tr(`~${a.v}%`, `약 ${a.v}도`) : tr(`${a.v}%`, `${a.v}도`)));
}
