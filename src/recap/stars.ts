// 시음 기록 → 영상의 별. 자리는 우주·지구본 화면과 같은 계산(three/places)을 쓴다.
import { BU } from '../data/bottles';
import type { Cat, TastedRecord } from '../data/bottles';
import { countryFeatures, flavorPos, globePos, GLOBE_R } from '../three/places';
import { short } from './names';

export interface Star {
  id: string; name: string; cat: Cat; cl: string; iso: string | null;
  at: number; // 기록한 시각(ms). 모르면 0
  sky: number[]; // 별자리에서의 자리
  globe: number[] | null; // 지구본에서의 자리. 원산지를 모르면 null
}

export function toStars(records: TastedRecord[]): Star[] {
  const land = new Map(countryFeatures().map((f) => [f.id, f]));
  return records.slice().sort((a, b) => (a.at ?? 0) - (b.at ?? 0)).map((r) => {
    const seed = BU.get(r.id), f = r.iso ? land.get(r.iso) : undefined;
    const p = seed?.country ? seed.pos : f ? globePos(r.id, f, r.rg) : null;
    const lift = p ? (GLOBE_R + 0.025) / Math.hypot(p[0], p[1], p[2]) : 1; // 지도에 파묻히지 않게 살짝 띄운다
    return {
      id: r.id, name: short(r.n, r.cat), cat: r.cat, cl: r.cl, iso: p ? seed?.country ?? r.iso : null, at: r.at ?? 0,
      sky: seed ? seed.fpos : flavorPos(r.id, r.cl, r.fpos), globe: p && p.map((v) => v * lift),
    };
  });
}
