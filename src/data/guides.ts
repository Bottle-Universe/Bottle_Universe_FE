// guides.ts — 길잡이 별. 내 별 하나를 골랐을 때 둘레에 띄울 비슷한 술을 고른다. 화면과 분리해 테스트한다.
//
// 고르는 순서
//   ① 서버 추천(향미 점수가 비슷한 술) 가운데 같은 주종만 — 사진 있는 술 먼저, 그 안에서는 서버 순서 그대로
//   ② 위스키는 한쪽만 아주 스모키한 짝을 뺀다. 서버는 겹치는 축만 견주어 이 차이를 놓치는데, 마셔 보면 가장 크게 다르다
//   ③ 서버에 점수가 없는 술은 같은 종류(라거·레드 와인 등)의 널리 알려진 술. 종류도 모르면 아무것도 띄우지 않는다
// 점수가 쌓이면 ①이 저절로 늘어난다 — 앱을 고칠 필요가 없다.
import { BU } from './bottles';
import type { Cat } from './bottles';
import { styleCluster } from './similar';
import { STARTERS, starterOf } from './starter';
import { nameKey, withKoName } from './localNames';
import type { Names } from './names';
import { getFlavor, getRecommendations } from '../catalog/api';
import type { ProductFlavor, ProductRef, Recommendation } from '../catalog/api';
import { isSyncableId } from '../collection/api';
import type { ServerProduct } from '../collection/api';
import type { FlavorAxis } from '../reviews/axes';
import { getLang, josa, tr } from '../i18n';

const GUIDE_MAX = 3;
const ASK = 30; // 서버 추천 최대 개수
const LOOK = 6; // 스모키 차이를 한 번에 살펴볼 후보 수
const SMOKY = 5, CLEAN = 3; // 0~10점. 5점 이상이면 스모키한 술, 3점 아래면 스모키하지 않은 술

export type GuideWhy = { axes: FlavorAxis[] } | { kind: string };
export interface Guide {
  id: string;
  names: Names;
  cat: Cat;
  near: number; // 0(멀리)~1(바로 곁)
  why: GuideWhy;
  product: ServerProduct; // [마셔봤어요]로 기록할 때 쓰는 상품 정보
}
// 고른 별 — BU.resolve(id) 가 주는 바틀에서 필요한 것만
export interface GuideBase { id: string; names: Names; en: string; cat: Cat; cl: string; abv: number; country?: string | null }

// ── 같은 종류 ──
const KIND: Record<string, [string, string]> = {
  malt: ['Also a single malt Scotch.', '같은 싱글몰트 스카치예요.'],
  blend: ['Also a blended Scotch.', '같은 블렌디드 스카치예요.'],
  american: ['Also an American whiskey.', '같은 아메리칸 위스키예요.'],
  irish: ['Also an Irish whiskey.', '같은 아이리시 위스키예요.'],
  japanese: ['Also a Japanese whisky.', '같은 재패니즈 위스키예요.'],
  lager: ['Also a lager.', '같은 라거예요.'],
  hoppy: ['Also a hoppy pale ale.', '같은 페일 에일 계열이에요.'],
  stout: ['Also a stout.', '같은 스타우트 계열이에요.'],
  belgian: ['Also a Belgian-style ale.', '같은 벨기에 에일 계열이에요.'],
  red: ['Also a red wine.', '같은 레드 와인이에요.'],
  white: ['Also a white wine.', '같은 화이트 와인이에요.'],
  spark: ['Also a sparkling wine.', '같은 스파클링 와인이에요.'],
  ginjo: ['Also a ginjo-style sake.', '같은 긴조 계열 사케예요.'],
  junmai: ['Also a junmai-style sake.', '같은 준마이 계열 사케예요.'],
};

const WHISKY: [string, RegExp][] = [
  ['american', /bourbon|버번|tennessee|테네시|\brye\b|라이|american|아메리칸/i],
  ['japanese', /japanese|재패니즈|일본/i],
  ['irish', /irish|아이리시/i],
  ['malt', /single malt scotch|싱글\s?몰트 스카치/i],
  ['blend', /blended scotch|블렌디드 스카치/i],
];
// 품종 이름 → 와인 색. 앞의 규칙이 먼저 — 로제는 어느 쪽도 아니다
const WINE: [string, RegExp][] = [
  ['', /ros[eé]|로제/i],
  ['spark', /sparkling|스파클링|champagne|샴페인|prosecco|프로세코|glera|글레라|\bcava\b|카바/i],
  ['white', /sauvignon blanc|소비뇽 블랑|chardonnay|샤르도네|riesling|리슬링|pinot (gris|grigio|blanc|bianco)|피노 (그리|블랑)|gew[uü]rz|게뷔르츠|viognier|비오니에|gr[uü]ner|그뤼너|albari[nñ]o|알바리뇨|chenin|슈냉|s[eé]millon|세미용|verdejo|vermentino|torront[eé]s|white|화이트/i],
  ['red', /cabernet|카베르네|merlot|메를로|pinot (noir|nero)|피노 누아|syrah|shiraz|시라|쉬라즈|malbec|말벡|nebbiolo|네비올로|sangiovese|산지오베제|tempranillo|템프라니요|zinfandel|진판델|primitivo|grenache|garnacha|그르나슈|gamay|가메|barbera|바르베라|carmen[eè]re|카르메네르|petite? (sirah|verdot)|mourv[eè]dre|tannat|aglianico|nero d'avola|montepulciano|corvina|touriga|portuguese red|meritage|\bred\b|레드/i],
];
const find = (rules: [string, RegExp][], v: string) => rules.find(([, re]) => re.test(v))?.[0] || null;

// 자신 있게 말할 수 있을 때만 종류를 돌려준다. 도감의 계열(cl)은 소개 글에서 추정한 값이라 믿지 않는다
export function kindOf(b: GuideBase): string | null {
  const s = starterOf(b.id);
  if (s) return s.kind;
  const seed = BU.get(b.id);
  if (b.cat === 'beer') return styleCluster('beer', seed?.cl ?? '', b.en) || null;
  if (b.cat === 'wine') return seed ? seed.cl : find(WINE, b.en);
  if (b.cat === 'sake') return seed ? seed.cl : null; // 서버의 사케는 긴조·준마이를 나누지 않는다
  if (seed) return seed.cl === 'bourbon' ? 'american' : seed.country === '392' ? 'japanese' : seed.country === '826' ? (seed.id === 'whisky_wp_0274' ? 'blend' : 'malt') : null;
  return find(WHISKY, b.en);
}

const asProduct = (id: string, names: Names, category: string, abv: number | null): ServerProduct =>
  ({ id, name: names.n, names, brand: '', category, country: '', region: '', abv, image_url: null, is_active: true });
const CAT_SERVER: Record<Cat, string> = { whisky: '위스키', wine: '와인', beer: '맥주', sake: '사케' };

// 점수가 없는 술 — 같은 종류에서 도수가 가까운 순. 와인은 도수가 대부분 추정치라(abv.ts) 견주지 않고, 널리 알려진 순서(starter.ts) 그대로
export function kindGuides(b: GuideBase, skip: Skip): Guide[] {
  const kind = kindOf(b);
  if (!kind || !KIND[kind]) return [];
  const pool = STARTERS.filter((s) => s.cat === b.cat && s.kind === kind).map((s) => ({ id: s.id, names: s.names, abv: s.abv }));
  for (const s of BU.list) {
    if (s.cat === b.cat && !starterOf(s.id) && kindOf(s) === kind) pool.push({ id: s.id, names: s.names, abv: s.abv || null });
  }
  const gap = (v: number | null) => (b.cat !== 'wine' && v && b.abv > 0 ? Math.abs(v - b.abv) : 0);
  return keep(pool.sort((x, y) => gap(x.abv) - gap(y.abv)), b, skip).slice(0, GUIDE_MAX)
    .map((o, i) => ({ id: o.id, names: o.names, cat: b.cat, near: 0.5 - i * 0.12, why: { kind }, product: asProduct(o.id, o.names, CAT_SERVER[b.cat], o.abv) }));
}

// ── 빼는 술: 고른 술 자신, 이미 마신 술, "내 취향 아님"으로 숨긴 술. id 가 달라도 같은 술이면 함께 뺀다 ──
export interface Skip { ids: ReadonlySet<string>; keys: ReadonlySet<string> }
export function skipOf(hidden: Iterable<string> = []): Skip {
  const ids = new Set(hidden), keys = new Set<string>();
  for (const r of BU.tastedList()) { ids.add(r.id); keys.add(nameKey(r)); }
  return { ids, keys };
}
function keep<X extends { id: string; names: Names }>(list: X[], b: GuideBase, skip: Skip): X[] {
  const seen = new Set(skip.keys).add(nameKey(BU.getTasted(b.id) ?? b.names));
  return list.filter((o) => {
    const k = nameKey(o.names);
    if (o.id === b.id || skip.ids.has(o.id) || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// ── 서버 추천 ──
export function smokeClash(a: number | null, b: number | null): boolean {
  const one = (x: number | null, y: number | null) => x != null && x >= SMOKY && (y == null || y < CLEAN);
  return one(a, b) || one(b, a);
}
const smoke = (f: ProductFlavor | null) => f?.axes.find((x) => x.axis === 'peat_smoky')?.average ?? null;

const nearOf = (similarity: number) => Math.max(0, Math.min(1, 1 - (0.95 - similarity) / 0.14));
// 둘 다 또렷한 맛만 이유로 말한다 — "감칠맛이 (둘 다 거의 없어서) 비슷해요"는 도움이 되지 않는다
function axesOf(r: Recommendation): FlavorAxis[] {
  const ok = r.reasons.filter((x) => x.baseLevel !== 'low' && x.candidateLevel !== 'low');
  const strong = ok.filter((x) => x.baseLevel === 'high' && x.candidateLevel === 'high');
  return [...strong, ...ok.filter((x) => !strong.includes(x))].slice(0, 2).map((x) => x.axis);
}
export function serverPool(b: GuideBase, items: Recommendation[]): Guide[] {
  const same = items.filter((r) => !r.crossCategory && r.product.id !== b.id);
  const sorted = [...same.filter((r) => r.product.imageUrl), ...same.filter((r) => !r.product.imageUrl)];
  return sorted.map((r) => {
    const names = withKoName(r.product.id, r.product.names);
    return { id: r.product.id, names, cat: b.cat, near: nearOf(r.similarity), why: { axes: axesOf(r) }, product: refToProduct(r.product, names) };
  });
}
const refToProduct = (p: ProductRef, names: Names): ServerProduct =>
  ({ id: p.id, name: p.name, names, brand: p.brand, category: p.category, country: p.country, region: p.region, abv: p.abv, image_url: p.imageUrl, is_active: true });

// 서버의 답은 기억해 두고 다시 묻지 않는다. 실패한 답은 잊어 다음에 다시 묻는다
function once<V>(ask: (id: string) => Promise<V>) {
  const got = new Map<string, Promise<V>>();
  const get = (id: string) => {
    let p = got.get(id);
    if (!p) { p = ask(id); got.set(id, p); p.catch(() => got.delete(id)); }
    return p;
  };
  return Object.assign(get, { clear: () => got.clear() });
}
const similarTo = once((id) => getRecommendations(id, ASK).then((r) => r.items));
const smokeOf = once((id) => getFlavor(id).then((f) => ({ v: smoke(f) })));
export const forgetGuides = () => { similarTo.clear(); smokeOf.clear(); }; // 테스트용

// 앞에서부터 셋이 찰 때까지 살핀다. 향미를 못 받은 술은 거르지 않는다 — 추천 자체가 사라지는 것보다 낫다
async function alike(b: GuideBase, list: Guide[]): Promise<Guide[]> {
  const out: Guide[] = [], ask = (id: string) => smokeOf(id).catch(() => null);
  for (let i = 0; i < list.length && out.length < GUIDE_MAX; i += LOOK) {
    const part = list.slice(i, i + LOOK);
    const [mine, ...theirs] = await Promise.all([b.id, ...part.map((g) => g.id)].map(ask));
    out.push(...part.filter((_, k) => !mine || !theirs[k] || !smokeClash(mine.v, theirs[k].v)));
  }
  return out;
}

// 고른 술의 길잡이 별. 서버에 못 닿으면 같은 종류로 대신하고, 다음에 고르면 다시 묻는다.
export async function guidesFor(b: GuideBase, skip: Skip = skipOf()): Promise<Guide[]> {
  let pool: Guide[] = [];
  if (isSyncableId(b.id)) {
    try { pool = keep(serverPool(b, await similarTo(b.id)), b, skip); } catch { /* 같은 종류로 */ }
    if (b.cat === 'whisky') pool = await alike(b, pool);
  }
  return pool.length ? pool.slice(0, GUIDE_MAX) : kindGuides(b, skip);
}

// ── 한 줄 이유 ──
const AXIS_WORD: Record<FlavorAxis, [string, string]> = {
  sweet: ['sweetness', '단맛'], acidity: ['acidity', '산미'], umami: ['umami', '감칠맛'], tannin: ['tannin', '타닌'], body: ['body', '바디감'],
  carbonation: ['fizz', '탄산감'], alcohol: ['alcohol heat', '알코올감'], finish: ['finish', '여운'], fruity: ['fruit', '과일향'],
  floral_herbal: ['floral notes', '꽃·허브향'], nutty_roasted: ['roasted notes', '견과·로스팅향'], oak_vanilla: ['oak and vanilla', '오크·바닐라향'],
  spicy: ['spice', '스파이시함'], yeast_earthy: ['earthy notes', '효모·흙내음'], peat_smoky: ['smokiness', '스모키함'],
};

export function guideReason(g: Pick<Guide, 'why'>): string {
  if ('kind' in g.why) { const t = KIND[g.why.kind]; return t ? tr(t[0], t[1]) : ''; }
  const w = g.why.axes.map((a) => AXIS_WORD[a][getLang() === 'ko' ? 1 : 0]);
  if (!w.length) return tr('A similar overall balance.', '전체적인 맛의 균형이 비슷해요.');
  const last = w[w.length - 1];
  return tr(`Similar ${w.join(' and ')}.`, `${w.length > 1 ? w[0] + josa(w[0], '과 ', '와 ') : ''}${last}${josa(last, '이', '가')} 비슷해요.`);
}
