// alike.ts — 드신 술과 비슷한 술. 시음 기록마다 앱이 이름을 아는 술(starter.ts FAMILIAR) 가운데 가까운 것을 고른다. 화면과 분리해 테스트한다.
//
// 계열이 같은 술만 견주고, 종류·스타일·브랜드·나는 맛이 겹치고 도수가 가까울수록 앞에 둔다. "비슷해요"라고 말해도 될 만큼 가깝지 않으면 고르지 않는다.
// 도감의 계열(cl)은 소개 글로 짐작한 값이라 위스키는 절반이 틀린다(메이커스 마크가 리큐어, 조니워커 블랙이 피트). 그래서 앱이 아는 술은 적어 둔 계열을 쓰고,
// 모르는 술은 이름이나 세부 종류("Bourbon", "Riesling")에서 분명할 때만 계열을 정한다. 그래도 모르면 그 술로는 추천하지 않는다.
// 좋아요한 술은 먼저, 두 번씩 돌아가며 고른다.
// 서버의 비슷한 술은 바틀 하나마다 물어야 해서 이 목록에는 쓰지 않는다(별 하나를 골랐을 때는 guides.ts 가 서버에 묻는다).
import type { Cat, TastedRecord } from './bottles';
import type { Likes } from './db';
import { kindOf } from './guides';
import { nameKey } from './localNames';
import type { Names } from './names';
import { FAMILIAR, familiar } from './starter';
import type { Starter } from './starter';
import { GLASSES } from './tastes';
import type { Taste } from './tastes';

// 한 술의 성격. 모르는 것은 null — family 를 모르면 견주지 않는다
interface Trait { cat: Cat; family: string | null; kind: string | null; style: string | null; brand: string; tastes: Taste[]; abv: number | null }

// ── 이름과 세부 종류에서 읽기 ── 앞의 규칙이 먼저다
type Rules = [string, RegExp][];
const find = (rules: Rules, text: string) => rules.find(([, re]) => re.test(text))?.[0] ?? null;

// 달콤하거나 도수를 높인 와인 — 색이 같아도 식사에 곁들이는 와인과는 다르다
const SWEET: Rules = [['port', /\bport\b|포트$/i], ['sherry', /sherry|xim[eé]nez|셰리/i], ['', /asz[uú]|tokaj|eiswein|ice ?wine|sauternes|late harvest|moscato|madeira|아이스 ?(?:바인|와인)|모스카토/i]];
const ROSE = /\bros[eé]\b|rosad?o\b|rosato|로제/i;
const STYLE: Partial<Record<Cat, Rules>> = {
  // 품종. 품종 대신 산지를 적는 와인은 그 산지로 안다
  wine: [
    ['sauvignon blanc', /sauvignon blanc|sancerre|bordeaux-style white|소비뇽 블랑/i], ['chardonnay', /chardonnay|chablis|샤르도네/i], ['riesling', /riesling|리슬링/i],
    ['cabernet', /cabernet|bordeaux-style red|meritage|opus one|카베르네/i], ['malbec', /malbec|말벡/i], ['pinot noir', /pinot (?:noir|nero)|피노 누아/i],
    ['nebbiolo', /nebbiolo|barolo|네비올로/i], ['pinotage', /pinotage|피노타지/i], ['red blend', /red blend|apothic (?:red|crush)|19 crimes/i], ['white blend', /white blend|apothic white/i],
  ],
  beer: [
    ['ipa', /\bipa\b|india pale|(?<!belgian )pale ale|인디아 페일/i], ['honey', /honeydew/i], ['lambic', /lambic|lindemans|람빅/i], ['wit', /\bwit|white ale|hoegaarden|밀맥주/i],
    ['dubbel', /dubbel|quad|strong dark|chimay|두벨|쿼드/i], ['golden', /belgian pale|blonde?\b|tripel|golden|duvel|delirium|chouffe|트리펠|블론드/i],
    ['imperial', /imperial|russian|rasputin|bourbon county|\bkbs\b|breakfast|임페리얼/i], ['smoked', /rauch|smoke/i], ['dark', /dunkel|schwarz|vienna|m[aä]rzen|bock|dark|amber|둔켈|복\b/i],
  ],
};
// 싱글몰트는 이름에 적힌 피트·셰리가 먼저, 없으면 성격이 뚜렷한 증류소로 안다
const CASK: Rules = [['peat', /peat(?!less)|smok|피트|스모/i], ['sherry', /sherry|oloroso|\bpx\b|port (?:cask|wood|pipe|finish)|셰리|올로로소/i]];
const HOUSE: Rules = [
  ['peat', /ardbeg|laphroaig|lagavulin|talisker|bowmore|caol ila|kilchoman|octomore|port (?:charlotte|askaig|ellen)|longrow|ledaig|ardmore|highland park/i],
  ['sherry', /macallan|glendronach|glenfarclas|aberlour|balvenie|dalmore|glenallachie|tamdhu|edradour|mortlach|glenrothes|bunnahabhain|glengoyne|kavalan/i],
  ['light', /glenfiddich|glenlivet|glenmorangie|aberfeldy|auchentoshan|glenkinchie|dalwhinnie|cardhu|singleton|arran|deanston|speyburn|glen (?:grant|moray|elgin)|tomintoul|cragganmore|bladnoch|balblair|ancnoc|old pulteney|clynelish|tomatin|tullibardine|glencadam|linkwood|scapa/i],
];
const WHISKY: Record<string, string> = { american: 'bourbon', blend: 'light', irish: 'light', japanese: 'light' }; // 종류만 알아도 계열이 정해지는 위스키

const brandOf = (n: Names) => (n.ne || n.n).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/^the /, '').split(/[\s,]/)[0];
const TASTES = new Map(GLASSES.map((g) => [g.id, g.tastes]));

function traitOf(d: Starter): Trait {
  const text = `${d.names.n} ${d.names.ne ?? ''}`, sweet = d.cat === 'wine' && (d.kind === 'dessert' || find(SWEET, text) !== null);
  return {
    cat: d.cat, abv: d.abv, brand: brandOf(d.names), tastes: TASTES.get(d.id) ?? [],
    family: sweet ? 'sweet' : d.cl, kind: sweet ? 'sweet' : d.kind || kindOf({ ...d, en: '', abv: 0 }), style: find(sweet ? SWEET : STYLE[d.cat] ?? [], text) || null,
  };
}
// 앱이 모르는 술 — 도감의 세부 종류와 이름에서 분명한 것만
function guess(r: TastedRecord): Trait {
  const text = `${r.n} ${r.ne ?? ''} ${r.sub ?? ''}`, base = { cat: r.cat, abv: r.abv, brand: brandOf(r), tastes: [] };
  const kind = kindOf({ id: r.id, names: r, en: r.sub ?? '', cat: r.cat, cl: r.cl, abv: 0 }) ?? (/single malt|싱글\s?몰트/i.test(text) ? 'malt' : null);
  if (r.cat === 'whisky') return { ...base, kind, style: null, family: kind && (find(CASK, text) ?? (kind === 'malt' ? find(HOUSE, text) : WHISKY[kind])) };
  if (r.cat !== 'wine') return { ...base, kind, style: find(STYLE[r.cat] ?? [], text), family: kind };
  const sweet = find(SWEET, text), style = find(STYLE.wine!, text);
  if (sweet !== null) return { ...base, kind: 'sweet', style: sweet || null, family: 'sweet' };
  // 와인의 계열은 품종과 이름으로 다시 정해 둔 값이다(wine.ts). 레드·화이트는 품종까지 알아야 비슷한지 말할 수 있다
  return { ...base, kind: r.cl, style, family: ROSE.test(text) || (r.cl !== 'spark' && !style) ? null : r.cl };
}

const read = (r: TastedRecord): Trait => { const d = familiar(r); return d ? traitOf(d) : guess(r); };

// ── 가까운 정도 ──
const WEIGHT = new Map<Taste, number>(); // 드문 맛이 겹칠수록 더 비슷하다
for (const t of new Set(GLASSES.flatMap((g) => g.tastes))) WEIGHT.set(t, Math.log(GLASSES.length / GLASSES.filter((g) => g.tastes.includes(t)).length));
const weigh = (list: Taste[]) => list.reduce((sum, t) => sum + WEIGHT.get(t)!, 0);
const smoky = (t: Trait) => t.family === 'peat' || t.tastes.includes('campfire');
const ENOUGH = 2.5; // 이만큼은 가까워야 비슷하다고 말한다. 계열과 종류가 같고 도수가 비슷하면 넘고, 거기서 스타일이나 맛이 어긋나면 못 미친다

function closeness(a: Trait, b: Trait): number {
  if (a.cat !== b.cat || !a.family || a.family !== b.family) return 0;
  const both = a.tastes.filter((t) => b.tastes.includes(t));
  return 2
    + (a.kind && b.kind ? Number(a.kind === b.kind) : 0.5)
    + (a.style || b.style ? (a.style === b.style ? 1.5 : -0.6) : 0)
    + Number(a.brand === b.brand)
    + (!a.tastes.length || !b.tastes.length ? 0 : both.length ? (3 * weigh(both)) / weigh([...new Set([...a.tastes, ...b.tastes])]) : -1)
    - (smoky(a) === smoky(b) ? 0 : 1.5)
    - (a.abv && b.abv ? 1.5 * Math.abs(Math.log(a.abv / b.abv)) : 0);
}

// ── 고르기 ──
const KNOWN = FAMILIAR.filter((d) => d.cat !== 'wine' || !/\b(19|20)\d{2}\b/.test(d.names.n)).map((d) => ({ d, t: traitOf(d) })); // 빈티지까지 적힌 와인은 지금 구하기 어려워 권하지 않는다
const EACH = 5, BASES = 20; // 한 술과 비슷하다고 추천하는 최대 수, 살펴보는 드신 술의 최대 수

export interface Near { like: Names; near: Starter[]; loved?: boolean } // 드신 술의 이름과, 그 술과 비슷한 술(가까운 순서로). loved = 좋다고 한 술
// 비슷한 술을 고를 때 함께 보는 답 — 마신 술의 좋아요, 관심에 담은 술과 추천에서 뺀 술의 id
export interface Said { likes?: Likes; wanted?: ReadonlySet<string>; hidden?: ReadonlySet<string> }
const LEAN = 0.5; // 관심에 담은 술과 비슷하면 이만큼 앞으로, 추천에서 뺀 술과 비슷하면 뒤로

// 좋다고 한 술부터, 그 안에서는 최근에 마신 술부터
export function nearTo(tasted: TastedRecord[], skip: (d: Starter) => boolean, { likes = {}, wanted, hidden }: Said = {}): Near[] {
  const pool = KNOWN.filter(({ d }) => !skip(d)), seen = new Set<string>(), out: Near[] = [];
  const traits = (ids?: ReadonlySet<string>) => (ids?.size ? KNOWN.filter(({ d }) => ids.has(d.id)).map((o) => o.t) : []), close = (list: Trait[], t: Trait) => Number(list.some((x) => closeness(x, t) >= ENOUGH));
  const want = traits(wanted), not = traits(hidden), loved = (r: TastedRecord) => !!likes[r.id];
  for (const r of [...tasted].sort((a, b) => Number(loved(b)) - Number(loved(a)) || (b.at ?? 0) - (a.at ?? 0))) {
    if (out.length === BASES) break;
    const d = familiar(r), key = d?.id ?? nameKey(r);
    if (seen.has(key)) continue; // 같은 술을 두 번 기록했다
    seen.add(key);
    const t = read(r);
    const near = pool.map((o) => ({ ...o, s: closeness(t, o.t) })).filter((o) => o.s >= ENOUGH)
      .map(({ d: drink, t: x, s }) => ({ drink, s: s + LEAN * (close(want, x) - close(not, x)) })).sort((a, b) => b.s - a.s).map((o) => o.drink);
    if (near.length) out.push({ like: { n: r.n, nk: r.nk ?? d?.names.nk, ne: r.ne ?? d?.names.ne }, near, loved: loved(r) });
  }
  return out;
}

// 드신 술마다 돌아가며 가장 비슷한 술을 하나씩, 모두 max 개까지 — 한 술과 비슷한 것만 줄줄이 나오지 않게. 좋다고 한 술은 한 번 더 돌아 두 배로 나온다. not = 다른 묶음에 있는 술
export function deal(list: Near[], max: number, not: ReadonlySet<string> = new Set()): { drink: Starter; like: Names }[] {
  const out: { drink: Starter; like: Names }[] = [], used = new Set(not);
  const turn = [...list.filter((x) => x.loved), ...list];
  for (let i = 0; i < EACH; i++) for (const { like, near } of turn) {
    const drink = near.find((d) => !used.has(d.id));
    if (!drink || out.length === max) continue;
    used.add(drink.id); out.push({ drink, like });
  }
  return out;
}
