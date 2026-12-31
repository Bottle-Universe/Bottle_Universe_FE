// alike.ts — 좋아요한 술과 닮은 술. 향미 점수가 있는 술 전체에서, 두드러진 맛의 모양이 닮은 술을 찾는다(scores.ts). 화면과 분리해 테스트한다.
//
//   ① 좋아요한 술마다 돌아가며 하나씩 — 한 술과 닮은 것만 줄줄이 나오지 않게. 좋아요가 모자라 드신 술까지 볼 때는 좋아요한 술을 두 번씩
//   ② 세 줄에 하나는 다른 주종에서 — 충분히 닮은 술이 있을 때만
//   ③ 비슷하게 닮았으면 취향 전체와도 닮은 술, 사진이 있고 구하기 쉬운 술 먼저
//   ④ 한 브랜드는 한 병만
// 서버의 비슷한 술은 바틀 하나마다 물어야 해서 이 목록에는 쓰지 않는다(별 하나를 골랐을 때는 guides.ts 가 서버에 묻는다).
import type { Cat, TastedRecord } from './bottles';
import type { Likes } from './db';
import { nameKey } from './localNames';
import type { Names } from './names';
import { blend, drinkFrom, flavorOf, leaning, likeness, scored, scoredOf, traits, warmScores } from './scores';
import type { Flavor, Scored } from './scores';
import { familiar } from './starter';
import type { Starter } from './starter';
import type { FlavorScores } from '../reviews/axes';

const SAME = 0.45, OTHER = 0.6; // 이만큼은 닮아야 권한다
// 주종이 다르면 더 닮아야 하고, 함께 나는 맛을 짚을 수 있어야 한다 — 둘 다 순하다는 까닭만으로 위스키를 좋아하는 사람에게 라거를 권하지 않게
const close = (a: Flavor, b: Flavor, like: number) => (a.cat === b.cat ? like >= SAME : like >= OTHER && traits(a, b).some((t) => !t.low));
const WHOLE = 0.3; // 취향 전체와 닮은 정도를 얼마나 보태는지
const LEAN = 0.5; // 관심에 담은 술과 추천에서 뺀 술은 좋아요의 절반만큼만 취향으로 본다
const BASES = 20; // 살펴보는 술의 최대 수

// 닮은 술을 고를 때 함께 보는 내 답 — 마신 술의 좋아요, 관심에 담은 술과 추천에서 뺀 술의 id, 내가 리뷰에 매긴 점수
export interface Said { likes?: Likes; wanted?: ReadonlySet<string>; hidden?: ReadonlySet<string>; rated?: ReadonlyMap<string, FlavorScores> }
export interface Base { names: Names; cat: Cat; taste: Flavor; loved: boolean } // 닮은 술을 찾을 바탕이 되는 술. loved = 좋아요한 술
export interface Near { base: Base; near: { s: Scored; score: number }[] } // 가장 잘 맞는 술부터
export interface Alike { drink: Starter; taste: Flavor; base: Base }

// 맛을 아는 술만 — 좋아요한 술부터, 그 안에서는 최근에 마신 술부터
export function basesOf(tasted: TastedRecord[], { likes = {}, rated }: Said = {}): Base[] {
  const loved = (r: TastedRecord) => !!likes[r.id], seen = new Set<string>(), out: Base[] = [];
  for (const r of [...tasted].sort((a, b) => Number(loved(b)) - Number(loved(a)) || (b.at ?? 0) - (a.at ?? 0))) {
    if (out.length === BASES) break;
    const d = familiar(r), key = d?.id ?? `${r.cat} ${nameKey(r)}`;
    if (seen.has(key)) continue; // 같은 술을 두 번 기록했다
    seen.add(key);
    const taste = flavorOf(r, rated?.get(r.id));
    if (taste) out.push({ names: { n: r.n, nk: r.nk ?? d?.names.nk, ne: r.ne ?? d?.names.ne }, cat: r.cat, taste, loved: loved(r) });
  }
  return out;
}

// 한 술과 닮은 술은 늘 같다. 추천은 탭을 열 때마다 다시 고르므로 술마다 한 번만 표 전체와 견준다
const kin = new Map<string, { s: Scored; like: number }[]>();
function kinOf(taste: Flavor) {
  const key = `${taste.cat} ${taste.bold} ${taste.v.join()}`;
  let got = kin.get(key);
  if (!got) {
    got = scored().flatMap((s) => { const like = likeness(taste, s); return close(taste, s, like) ? [{ s, like }] : []; });
    if (kin.size >= BASES * 3) kin.clear();
    kin.set(key, got);
  }
  return got;
}

// 쉬는 틈에 조금씩 할 일(lib/idle.ts) — 탐색과 프로필 탭을 열 때 기다리지 않게, 점수표를 읽고 내 술의 맛을 찾고 추천의 바탕이 될 술을 표와 견주어 둔다
export function* warmTaste(tasted: TastedRecord[], said: Said): Generator<void> {
  yield* warmScores();
  for (const r of tasted) { flavorOf(r); yield; }
  for (const { taste } of basesOf(tasted, said)) { kinOf(taste); yield; }
}

export function nearTo(bases: Base[], { wanted, hidden }: Said = {}): Near[] {
  const of = (ids?: ReadonlySet<string>) => [...(ids ?? [])].flatMap((id) => scoredOf(id) ?? []), want = of(wanted), not = of(hidden);
  // 좋아하는 술이 하나뿐이고 다른 답도 없으면 그 술과 닮은 정도가 곧 취향이다
  const whole = bases.length > 1 || want.length || not.length ? leaning(blend([[1, bases.map((b) => b.taste)], [LEAN, want], [-LEAN, not]])) : () => 0;
  return bases.map((base) => ({ base, near: kinOf(base.taste).map(({ s, like }) => ({ s, score: like + s.lead / 100 + WHOLE * whole(s) })).sort((a, b) => b.score - a.score) }));
}

// 이름의 첫 낱말을 브랜드로 본다. 여러 집이 함께 쓰는 말로 시작하면 두 낱말까지
const PLAIN = /^(?:the|glen|old|port|loch|ben|royal|highland|chateau|domaine|bodegas?|casa|cave|caves|marchesi|marques|villa|vina|san|santa|saint|st|la|le|les|el|il|de|di|del|dom|dr|j|clos|mas|tenuta|castello|fattoria|quinta|monte|cote|mount|big|blue|black|red|white|golden|grand|new)$/;
export const brandOf = (b: Names): string => {
  const [one, two = ''] = (b.ne || b.n).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f.]/g, '').replace(/^the /, '').split(/[\s,-]+/);
  return PLAIN.test(one) ? `${one} ${two}` : one;
};

// off = 권하지 않을 술(이미 마셨거나 추천에서 뺀 술), not = 다른 묶음에 있는 술
export function deal(list: Near[], max: number, off: (d: Starter) => boolean, not: ReadonlySet<string> = new Set()): Alike[] {
  const turn = [...list.filter((x) => x.base.loved), ...list], n = turn.length, out: Alike[] = [], used = new Set(not), brands = new Set<string>();
  const fits = ({ s }: Near['near'][number]) => { if (used.has(s.id)) return false; const d = drinkFrom(s); return !brands.has(brandOf(d.names)) && !off(d); };
  for (let i = 0; n && out.length < max; i++) {
    // 세 번째 줄마다 다른 주종을 찾는다. 술의 수가 3의 배수면 늘 같은 술의 차례가 되므로 한 칸씩 밀며 돈다
    const other = out.length % 3 === 2 && out.slice(-2).every((x) => x.drink.cat === x.base.cat), from = n % 3 ? i : i + Math.floor(i / 3), before = out.length;
    for (let k = 0; k < n && out.length === before; k++) {
      const { base, near } = turn[(from + k) % n], hit = (other && near.find((x) => x.s.cat !== base.cat && fits(x))) || near.find(fits);
      if (!hit) continue;
      const drink = drinkFrom(hit.s);
      used.add(hit.s.id); brands.add(brandOf(drink.names)); out.push({ drink, taste: hit.s, base });
    }
    if (out.length === before) break; // 권할 술이 더 없다
  }
  return out;
}
