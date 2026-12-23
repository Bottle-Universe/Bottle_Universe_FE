// similar.ts — 서버 추천이 없을 때 상세 화면에 보여 줄 바틀 고르기. 화면과 분리해 테스트한다.
// 미시음 도감 바틀은 이름이 가려지므로(???) 후보는 이름이 공개된 대표 바틀(시드)과 내가 시음한 바틀뿐이다.
import { BU } from './bottles';
import type { Bottle, Cat } from './bottles';

// 스타일 이름으로 맥주 계열을 다시 본다 — 도감의 계열은 소개 글까지 훑어 붙인 값이라
// "hoppy"라는 말이 들어간 벨지안 블론드가 IPA 로 분류되는 일이 있다. 앞의 규칙이 먼저다.
const BEER_STYLES: [string, RegExp][] = [
  ['stout', /stout|porter|스타우트|포터/i],
  ['hoppy', /\bipa\b|india pale|인디아 페일/i],
  ['belgian', /belgian|벨지안|벨기에|saison|세종|tripel|트리펠|dubbel|두벨|quadrupel|쿼드루펠|abbey|trappist|트라피스트|witbier|lambic|람빅/i],
  ['hoppy', /pale ale|페일 에일/i],
  ['lager', /lager|라거|pils|필스|helles|헬레스|bock|복\b/i],
];

export function styleCluster(cat: Cat, cl: string, style: string): string {
  if (cat !== 'beer' || !style) return cl;
  return BEER_STYLES.find(([, re]) => re.test(style))?.[0] ?? cl;
}

// sameStyle=false 면 같은 스타일이 없어 같은 주종에서 고른 것 — 화면 제목을 '비슷한 바틀'로 쓰지 않는다
export interface SimilarPick { sameStyle: boolean; bottles: Bottle[] }

export function similarBottles(b: Pick<Bottle, 'id' | 'cat' | 'cl' | 'en' | 'abv'>, limit = 3): SimilarPick {
  const cl = styleCluster(b.cat, b.cl, b.en);
  const pool = new Map<string, Bottle>();
  for (const s of BU.list) if (s.cat === b.cat) pool.set(s.id, s);
  for (const r of BU.tastedList()) {
    const t = r.cat === b.cat && !pool.has(r.id) ? BU.resolve(r.id) : undefined;
    if (t) pool.set(t.id, t);
  }
  pool.delete(b.id);
  const all = [...pool.values()];
  // 도수가 가까운 순(도수를 모르면 목록 순서 그대로)
  const gap = (o: Bottle) => (b.abv > 0 && o.abv > 0 ? Math.abs(o.abv - b.abv) : 0);
  const byAbv = (x: Bottle, y: Bottle) => gap(x) - gap(y);
  const same = all.filter((o) => styleCluster(o.cat, o.cl, o.en) === cl).sort(byAbv);
  if (same.length) return { sameStyle: true, bottles: same.slice(0, limit) };
  // 같은 스타일이 없는 라거·럼·진 등 — 계열 좌표가 가까운 순, 같은 계열 안에서는 도수순
  const at = BU.clusters[cl]?.c;
  const dist = (o: Bottle) => {
    const c = BU.clusters[o.cl]?.c;
    return at && c ? Math.hypot(at[0] - c[0], at[1] - c[1], at[2] - c[2]) : 99;
  };
  return { sameStyle: false, bottles: all.sort((x, y) => dist(x) - dist(y) || byAbv(x, y)).slice(0, limit) };
}
