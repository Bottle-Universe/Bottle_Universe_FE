// 시음 기록 → 영상의 별. 자리는 우주·지구본 화면과 같은 계산(three/places)을 쓴다.
import { BU } from '../data/bottles';
import type { Cat, TastedRecord } from '../data/bottles';
import type { Likes } from '../data/db';
import { sidesOf } from '../data/myTaste';
import { displayName } from '../data/names';
import { flavorOf } from '../data/scores';
import type { FlavorScores } from '../reviews/axes';
import { countryFeatures, flavorPos, globePos, GLOBE_R } from '../three/places';
import { short, shortAll } from './names';
import { FEW, FOCUS, POLE, VIEW } from './timeline';
import type { Plan } from './timeline';
import { routeOf } from './tour';

export interface Star {
  id: string; cat: Cat; cl: string; iso: string | null;
  name: string; label: string; // 앱 언어로 보여 주는 이름 · 병의 라벨에 적힌 원래 이름
  at: number; // 기록한 시각(ms). 모르면 0
  sky: number[]; // 별자리에서의 자리
  globe: number[] | null; // 지구본에서의 자리. 원산지를 모르면 null
  taste: number[] | null; // 맛의 여섯 갈래마다 보통 술보다 두드러지는 정도(data/myTaste.ts). 맛을 모르면 null
  loved: boolean; // 좋아요한 술 — 이름과 사진을 먼저 보여 준다
}

export function toStars(records: TastedRecord[], likes: Likes = {}, rated?: ReadonlyMap<string, FlavorScores>): Star[] {
  const land = new Map(countryFeatures().map((f) => [f.id, f]));
  const list = records.slice().sort((a, b) => (a.at ?? 0) - (b.at ?? 0)), names = shortAll(list.map((r) => ({ name: displayName(r), cat: r.cat })));
  return list.map((r, i) => {
    const seed = BU.get(r.id), f = r.iso ? land.get(r.iso) : undefined, flavor = flavorOf(r, rated?.get(r.id));
    const p = seed?.country ? seed.pos : f ? globePos(r.id, f, r.rg) : null;
    const lift = p ? (GLOBE_R + 0.025) / Math.hypot(p[0], p[1], p[2]) : 1; // 지도에 파묻히지 않게 살짝 띄운다
    return {
      id: r.id, cat: r.cat, cl: r.cl, iso: p ? seed?.country ?? r.iso : null, name: names[i], label: short(r.n, r.cat), at: r.at ?? 0,
      sky: seed ? seed.fpos : flavorPos(r.id, r.cl, r.fpos), globe: p && p.map((v) => v * lift), taste: flavor && sidesOf(flavor.dev), loved: !!likes[r.id],
    };
  });
}

// 별자리가 화면에 꽉 차게 보이는 자리 — 바라보는 곳(center)과 거기서 물러난 거리(far). 모든 별이 room 안에 들어오는 가장 가까운 거리를 찾는다
export const SKY = [425, 500], CHART = [390, 232]; // 가운데에서 별이 놓일 수 있는 가로·세로 거리(px) — 영상에서는 제목과 라벨 사이, 이미지에서는 제목과 수평선 사이
const NEAR = 8; // 별이 몇 개뿐이어도 이보다 다가가지 않는다
const facing = (th: number) => { // 가로각 th 에서 바라볼 때 화면의 오른쪽 · 위 · 안쪽
  const [s, c, sp, cp] = [Math.sin(th), Math.cos(th), Math.sin(POLE), Math.cos(POLE)];
  return [[c, 0, -s], [-cp * s, sp, -cp * c], [-sp * s, -cp, -sp * c]];
};
const along = (axis: number[], at: number[]) => axis.reduce((sum, v, i) => sum + v * at[i], 0);
export function frameOf(stars: Star[], room = SKY, th = VIEW): { center: number[]; far: number } {
  const axes = facing(th), seen = stars.map((x) => axes.map((a) => along(a, x.sky))), deep = seen.reduce((sum, v) => sum + v[2], 0) / seen.length;
  for (let far = NEAR; ; far += 0.1) {
    const spans = room.map((wide, k) => { // 모든 별을 담을 수 있는 가운데의 범위. 몇 개뿐이면 가장자리로 흩어지지 않게 더 안쪽에 모은다
      const w = seen.map((v) => ((wide * (stars.length > FEW ? 1 : 0.7)) / FOCUS) * (far + v[2] - deep));
      return [Math.max(...seen.map((v, i) => v[k] - w[i])), Math.min(...seen.map((v, i) => v[k] + w[i]))];
    });
    if (far > 60 || spans.every(([a, b]) => a <= b)) { const at = [...spans.map(([a, b]) => (a + b) / 2), deep]; return { center: [0, 1, 2].map((i) => axes.reduce((sum, a, k) => sum + a[i] * at[k], 0)), far }; }
  }
}

// 이미지에서 별자리를 바라보는 가로각 — 하늘에 넓게 펼쳐지고, 별이 앞뒤로 겹쳐 한 점으로 보이지 않는 쪽. 앱의 우주도 돌려 볼 수 있어, 어느 쪽에서 보아도 내 별자리다
export function broadside(all: Star[], room = CHART): number {
  const step = Math.ceil(all.length / 160), stars = all.filter((_, i) => i % step === 0); // 아주 많으면 골고루 추려 재도 고르는 방향은 거의 같다
  const score = (th: number) => {
    const [x, y] = facing(th).map((a) => stars.map((s) => along(a, s.sky))), [wide, tall] = [x, y].map((v) => Math.max(...v) - Math.min(...v));
    const scale = 2 / Math.max(wide / room[0], tall / room[1], 1e-6); // 자리에 꼭 맞게 키우는 배율
    let apart = 0;
    for (let i = 0; i < x.length; i++) {
      let near = Infinity;
      for (let j = 0; j < x.length; j++) if (i !== j) near = Math.min(near, Math.hypot(x[i] - x[j], y[i] - y[j]));
      apart += Math.min(1, (near * scale) / 30); // 가장 가까운 별과 30px 넘게 떨어져 있으면 충분하다
    }
    return wide * tall * scale ** 2 * apart;
  };
  let best = VIEW, most = score(VIEW) * 1.02; // 비슷하면 영상에서 본 방향을 지킨다
  for (let k = 1; k < 12; k++) { const th = VIEW + (k * Math.PI) / 12, v = score(th); if (v > most) { best = th; most = v; } }
  return best;
}

// 기록으로 채울 수 있는 장면만 고른다. sides 는 내 취향의 여섯 갈래(palate.ts palateOf) — 기록이 적으면 없다
export const planOf = (stars: Star[], sides: number[] | null, cast: number): Plan => ({
  far: frameOf(stars).far, globe: stars.some((s) => s.globe) ? routeOf(stars).stay : 0, cast, mix: stars.length > 1, taste: !!sides,
});

// 주종마다 별의 수, 많은 순서대로
export function catsOf(stars: Star[]): { cat: Cat; count: number }[] {
  const count = new Map<Cat, number>();
  stars.forEach((s) => count.set(s.cat, (count.get(s.cat) ?? 0) + 1));
  return [...count].sort((a, b) => b[1] - a[1]).map(([cat, n]) => ({ cat, count: n }));
}

// 내 취향과 닮은 정도(-1–1) — 여섯 갈래에서 두드러지는 모양이 비슷할수록 크다
const size = (v: number[]) => Math.hypot(...v);
export const alike = ({ taste }: Star, sides: number[] | null) => (sides && taste && size(taste) && size(sides) ? taste.reduce((sum, v, i) => sum + v * sides[i], 0) / (size(taste) * size(sides)) : 0);
