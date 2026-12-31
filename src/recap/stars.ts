// 시음 기록 → 영상의 별. 자리는 우주·지구본 화면과 같은 계산(three/places)을 쓴다.
import { BU } from '../data/bottles';
import type { Cat, TastedRecord } from '../data/bottles';
import type { Likes } from '../data/db';
import { displayName } from '../data/names';
import { constellationPairs } from '../three/constellation';
import { countryFeatures, flavorPos, globePos, GLOBE_R } from '../three/places';
import { short, shortAll } from './names';
import { H } from './time';

export const FEW = 6; // 별이 이만큼 이하면 흩어지지 않게 모으고, 더 크게 그린다

export interface Star {
  id: string; cat: Cat; cl: string; iso: string | null;
  name: string; label: string; // 앱 언어로 보여 주는 이름 · 병의 라벨에 적힌 원래 이름
  at: number; // 기록한 시각(ms). 모르면 0
  sky: number[]; // 별자리에서의 자리
  globe: number[] | null; // 지구본에서의 자리. 원산지를 모르면 null
  loved: boolean; // 좋아요한 술 — 이름과 사진을 먼저 보여 준다
}

export function toStars(records: TastedRecord[], likes: Likes = {}): Star[] {
  const land = new Map(countryFeatures().map((f) => [f.id, f] as const).reverse()); // 번호가 겹치는 나라는 앞의 것(호주는 본토)
  const list = records.slice().sort((a, b) => (a.at ?? 0) - (b.at ?? 0)), names = shortAll(list.map((r) => ({ name: displayName(r), cat: r.cat })));
  return list.map((r, i) => {
    const seed = BU.get(r.id), f = r.iso ? land.get(r.iso) : undefined;
    const p = seed?.country ? seed.pos : f ? globePos(r.id, f, r.rg) : null;
    const lift = p ? (GLOBE_R + 0.025) / Math.hypot(p[0], p[1], p[2]) : 1; // 지도에 파묻히지 않게 살짝 띄운다
    return {
      id: r.id, cat: r.cat, cl: r.cl, iso: p ? seed?.country ?? r.iso : null, name: names[i], label: short(r.n, r.cat), at: r.at ?? 0,
      sky: seed ? seed.fpos : flavorPos(r.id, r.cl, r.fpos), globe: p && p.map((v) => v * lift), loved: !!likes[r.id],
    };
  });
}

export const homesOf = (stars: Star[]) => [...new Set(stars.flatMap((s) => (s.iso && s.globe ? [s.iso] : [])))]; // 원산지를 아는 나라들
// 날짜별로 보여 줄 술 셋 — 기록한 날들을 앞에서부터 셋으로 나눠, 좋아요한 술이 있는 날을 먼저 고른다. 없으면 처음은 첫날, 끝은 마지막 날, 그 사이는 한가운데 날이다. 날짜를 모르면 첫 술 하나만
export function daysOf(stars: Star[]): number[] {
  const by = new Map<string, number[]>(); stars.forEach((s, i) => { if (s.at) { const day = new Date(s.at).toDateString(); by.set(day, [...(by.get(day) ?? []), i]); } });
  const best = [...by.values()].map((l) => l.find((i) => stars[i].loved) ?? l[0]), n = Math.min(3, best.length); if (!n) return [0];
  return Array.from({ length: n }, (_, k) => { const part = best.slice(Math.floor((k * best.length) / n), Math.floor(((k + 1) * best.length) / n)), want = Math.round(((part.length - 1) * k) / Math.max(1, n - 1)), near = part.map((i, j) => ({ i, off: Math.abs(j - want) + (stars[i].loved ? 0 : 1e3) })); return near.sort((x, y) => x.off - y.off)[0].i; });
}
// 별자리를 이루는 선 — 주종마다 가장 가까운 별끼리 잇는다(우주 화면과 같다). 별의 번호 두 개씩
export function linksOf(stars: Star[]): [number, number][] {
  return [...new Set(stars.map((s) => s.cat))].flatMap((cat) => { const own = stars.flatMap((s, i) => (s.cat === cat ? [i] : [])); return constellationPairs(own.map((i) => stars[i].sky)).map(([a, b]): [number, number] => [own[a], own[b]]); });
}

// ── 바라보는 곳 ──
export const VIEW = 0.62, POLE = 1.15; // 별자리를 바라보는 가로각과 세로각
export const FOCUS = H / 2 / Math.tan((25 * Math.PI) / 180); // 거리 1에서 길이 1이 화면에 보이는 크기(px)
export const facing = (th: number, ph = POLE) => { // 그 각에서 바라볼 때 화면의 오른쪽 · 위 · 안쪽
  const [s, c, sp, cp] = [Math.sin(th), Math.cos(th), Math.sin(ph), Math.cos(ph)];
  return [[c, 0, -s], [-cp * s, sp, -cp * c], [-sp * s, -cp, -sp * c]];
};
const along = (axis: number[], at: number[]) => axis.reduce((sum, v, i) => sum + v * at[i], 0);

// 별자리가 화면에 꽉 차게 보이는 자리 — 바라보는 곳(center)과 거기서 물러난 거리(far). 모든 별이 room 안에 들어오는 가장 가까운 거리를 찾는다.
// room: 가운데에서 별이 놓일 수 있는 가로·세로 거리(px) · also: 도는 동안 지나갈 가로각 — 거기서 보아도 벗어나지 않게 한다
const NEAR = 8; // 별이 몇 개뿐이어도 이보다 다가가지 않는다
export function frameOf(stars: Star[], room: number[], th: number, also: number[]): { center: number[]; far: number } {
  const axes = facing(th), seen = stars.map((x) => axes.map((a) => along(a, x.sky))), deep = seen.reduce((sum, v) => sum + v[2], 0) / seen.length, wide = room.map((v) => (v * (stars.length > FEW ? 1 : 0.7)) / FOCUS), views = also.map((t) => facing(t)); // 몇 개뿐이면 가장자리로 흩어지지 않게 더 안쪽에 모은다
  for (let far = NEAR; ; far += 0.1) {
    const spans = wide.map((w, k) => { const r = seen.map((v) => w * (far + v[2] - deep)); return [Math.max(...seen.map((v, i) => v[k] - r[i])), Math.min(...seen.map((v, i) => v[k] + r[i]))]; }); // 모든 별을 담을 수 있는 가운데의 범위
    const at = [...spans.map(([a, b]) => (a + b) / 2), deep], center = [0, 1, 2].map((i) => axes.reduce((sum, a, k) => sum + a[i] * at[k], 0));
    const holds = (view: number[][]) => stars.every((s) => { const v = s.sky.map((x, i) => x - center[i]), z = far + along(view[2], v); return wide.every((w, k) => Math.abs(along(view[k], v)) / z <= w + 14 / FOCUS); });
    if (far > 60 || (spans.every(([a, b]) => a <= b) && views.every(holds))) return { center, far };
  }
}

// 주종마다 별의 수, 많은 순서대로
export function catsOf(stars: Star[]): { cat: Cat; count: number }[] {
  const count = new Map<Cat, number>();
  stars.forEach((s) => count.set(s.cat, (count.get(s.cat) ?? 0) + 1));
  return [...count].sort((a, b) => b[1] - a[1]).map(([cat, n]) => ({ cat, count: n }));
}
