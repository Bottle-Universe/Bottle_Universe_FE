// 시음 기록 → 영상의 별. 자리는 우주·지구본 화면과 같은 계산(three/places)을 쓴다.
import { BU } from '../data/bottles';
import type { Cat, TastedRecord } from '../data/bottles';
import { displayName } from '../data/names';
import { radarOf } from '../analytics/taste';
import { countryFeatures, flavorPos, globePos, GLOBE_R } from '../three/places';
import { short } from './names';
import type { Plan } from './timeline';
import { routeOf } from './tour';

export interface Star {
  id: string; cat: Cat; cl: string; iso: string | null;
  name: string; label: string; // 앱 언어로 보여 주는 이름 · 병의 라벨에 적힌 원래 이름
  at: number; // 기록한 시각(ms). 모르면 0
  sky: number[]; // 별자리에서의 자리
  globe: number[] | null; // 지구본에서의 자리. 원산지를 모르면 null
  taste: number[] | null; // 맛의 여섯 축
}

export function toStars(records: TastedRecord[]): Star[] {
  const land = new Map(countryFeatures().map((f) => [f.id, f]));
  return records.slice().sort((a, b) => (a.at ?? 0) - (b.at ?? 0)).map((r) => {
    const seed = BU.get(r.id), f = r.iso ? land.get(r.iso) : undefined;
    const p = seed?.country ? seed.pos : f ? globePos(r.id, f, r.rg) : null;
    const lift = p ? (GLOBE_R + 0.025) / Math.hypot(p[0], p[1], p[2]) : 1; // 지도에 파묻히지 않게 살짝 띄운다
    return {
      id: r.id, cat: r.cat, cl: r.cl, iso: p ? seed?.country ?? r.iso : null, name: short(displayName(r), r.cat), label: short(r.n, r.cat), at: r.at ?? 0,
      sky: seed ? seed.fpos : flavorPos(r.id, r.cl, r.fpos), globe: p && p.map((v) => v * lift), taste: radarOf(r),
    };
  });
}

// 기록으로 채울 수 있는 장면만 고른다. radar 는 기록이 셋은 있어야 나온다
export const planOf = (stars: Star[], radar: number[] | null, cast: number): Plan => ({
  globe: stars.some((s) => s.globe) ? routeOf(stars).stay : 0, cast, mix: stars.length > 1, taste: !!radar && Math.max(...radar) > 0,
});

// 주종마다 별의 수, 많은 순서대로
export function catsOf(stars: Star[]): { cat: Cat; count: number }[] {
  const count = new Map<Cat, number>();
  stars.forEach((s) => count.set(s.cat, (count.get(s.cat) ?? 0) + 1));
  return [...count].sort((a, b) => b[1] - a[1]).map(([cat, n]) => ({ cat, count: n }));
}

// 내 취향과 닮은 정도(0–1) — 여섯 축의 모양이 비슷할수록 크다
const size = (v: number[]) => Math.hypot(...v);
export const alike = ({ taste }: Star, radar: number[] | null) => (radar && taste && size(taste) && size(radar) ? taste.reduce((sum, v, i) => sum + v * radar[i], 0) / (size(taste) * size(radar)) : 0);
