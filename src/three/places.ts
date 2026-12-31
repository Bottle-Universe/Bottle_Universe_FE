// 별과 핀의 자리 — 우주·지구본 화면(UniverseEngine)과 내 우주 영상(recap)이 같은 계산을 써서 별이 같은 곳에 뜬다.
import { feature as topoFeature } from 'topojson-client';
import { BU } from '../data/bottles';
import type { Feature, Ring } from './textures';

export const GLOBE_R = 2.2; // 지구본 반지름

// 원산지 지역 → 좌표 가제티어 (scripts/geocode-regions.js 생성). "<iso>|<region>" → [lat, lon].
function regions(): Record<string, [number, number]> {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const json = require('../../assets/dogam/regions.json');
  return json.default || json;
}

interface RawFeature {
  id: string | number;
  properties?: { name?: string };
  geometry: { type: 'Polygon'; coordinates: number[][][] } | { type: 'MultiPolygon'; coordinates: number[][][][] } | null;
}

// 국가 경계 — world-atlas countries-50m (오프라인 번들). 한 번 푼 결과를 함께 쓴다.
let features: Feature[] | null = null;
export function countryFeatures(): Feature[] {
  if (features) return features;
  // 웹 Metro는 JSON을 { default } 로 감쌀 수 있음 — 양쪽 대응
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const world = require('../../assets/countries-50m.json');
  const topo = (world.default || world) as { objects: { countries: unknown } };
  const fc = topoFeature(topo as never, topo.objects.countries as never) as unknown as { features: RawFeature[] };
  const unwrap = (ring: number[][]): Ring => {
    const out: [number, number][] = [];
    let shift = 0; let prev: number | null = null;
    for (let i = 0; i < ring.length; i++) {
      const lon = ring[i][0];
      if (prev !== null) { const dd = lon + shift - prev; if (dd > 180) shift -= 360; else if (dd < -180) shift += 360; }
      const L = lon + shift; out.push([L, ring[i][1]]); prev = L;
    }
    let mean = 0; for (let m = 0; m < out.length; m++) mean += out[m][0]; mean /= out.length || 1;
    let k = 0; while (mean + k * 360 >= 180) k -= 1; while (mean + k * 360 < -180) k += 1;
    if (k) for (let n = 0; n < out.length; n++) out[n][0] += k * 360;
    return out;
  };
  features = fc.features.map((f, idx): Feature | null => {
    const geom = f.geometry;
    if (!geom) return null;
    const polys: Ring[][] = (geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates).map((poly: number[][][]) => poly.map(unwrap));
    // 최대 폴리곤(본토) 기준 중심·범위
    let best: Ring | null = null, bestA = -1;
    polys.forEach((rings) => {
      const r0 = rings[0]; let a = 0;
      for (let i = 0; i < r0.length; i++) { const p = r0[i], q = r0[(i + 1) % r0.length]; a += p[0] * q[1] - q[0] * p[1]; }
      a = Math.abs(a);
      if (a > bestA) { bestA = a; best = r0; }
    });
    let mnLo = 999, mxLo = -999, mnLa = 999, mxLa = -999;
    (best || [[0, 0]] as Ring).forEach((p) => {
      if (p[0] < mnLo) mnLo = p[0]; if (p[0] > mxLo) mxLo = p[0];
      if (p[1] < mnLa) mnLa = p[1]; if (p[1] > mxLa) mxLa = p[1];
    });
    let cLat = (mnLa + mxLa) / 2, cLon = (mnLo + mxLo) / 2;
    while (cLon >= 180) cLon -= 360; while (cLon < -180) cLon += 360;
    const ext = Math.max((mxLo - mnLo) * Math.cos((cLat * Math.PI) / 180), mxLa - mnLa, 4);
    return { i: idx, id: String(f.id), name: (f.properties && f.properties.name) || '', polys, cLat, cLon, fit: Math.min(7.2, Math.max(3.7, 2.9 + ext * 0.052)), bbox: [mnLo, mnLa, mxLo, mxLa] };
  }).filter((x): x is Feature => !!x);
  return features;
}

// 원산지의 위경도 [위도, 경도] — 산지를 알면 그 산지, 모르면 그 나라의 한가운데(id 가 겹치는 호주는 본토가 먼저 나온다)
export function originOf(iso: string | null | undefined, rg?: string | null): [number, number] | null {
  const at = rg ? regions()[`${iso}|${rg}`] : undefined, f = at ? undefined : countryFeatures().find((x) => x.id === iso);
  return at ?? (f ? [f.cLat, f.cLon] : null);
}

// 점이 고리 안에 있는지 — 구멍(내륙국)은 even-odd 로 자동 배제
function pointInRings(rings: Ring[], lon: number, lat: number): boolean {
  let inside = false;
  for (const r of rings) {
    let was = r[r.length - 1], above = was[1] > lat;
    for (let i = 0; i < r.length; i++) {
      const p = r[i], up = p[1] > lat;
      if (up !== above && lon < ((was[0] - p[0]) * (lat - p[1])) / (was[1] - p[1]) + p[0]) inside = !inside;
      was = p; above = up;
    }
  }
  return inside;
}

// 향미 좌표 — 백엔드 명시 좌표(explicit)가 있으면 그걸 쓰고, 없으면 계열 중심 + 결정적 지터 폴백.
// [0, 0, 0]은 좌표가 아니라 빈칸이다: 예전 앱이 상세 화면에서 등록한 기록에 그렇게 남아 있다.
// 와인은 다른 계열의 자리에 있는 백엔드 좌표를 쓰지 않는다: 서버는 와인의 계열을 아직 소개 글로 짐작해, 레드 와인의 좌표가 화이트 자리에 있기도 하다.
const WINES = ['red', 'white', 'spark'];
const IN_FAMILY = 1.5; // 서버는 같은 계열의 술을 중심에서 1.3 안에 놓는다(flavor_layout.py)
const inCube = (v: number) => Math.max(-4.4, Math.min(4.4, v));
export function flavorPos(id: string, cl: string, explicit?: number[] | null): number[] {
  const c = BU.clusters[cl];
  if (explicit && explicit.length === 3 && explicit.some((n) => n !== 0) && explicit.every((n) => typeof n === 'number' && isFinite(n))) {
    const at = explicit.map(inCube);
    if (!WINES.includes(cl) || Math.hypot(...at.map((v, ax) => v - inCube(c.c[ax] * 1.25))) <= IN_FAMILY) return at;
  }
  return [0, 1, 2].map((ax) => inCube((c ? c.c[ax] * 1.25 : 0) + BU.hash(id, 3 + ax) * 2.3 * (c ? c.s : 1)));
}
// 위경도 → 지구본 표면에 밀착된 3D 좌표. 기존 BU.ll(반경 2.27)은 globe(GR=2.2)보다 0.07 떠서
// 회전 시 핀이 지도에서 떨어져 보이는 시차가 생겼음 → 표면 바로 위(GR+0.015)로 스냅해 붙인다.
function surface(lat: number, lon: number): number[] {
  const v = BU.ll(lat, lon);
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  const s = (GLOBE_R + 0.015) / len;
  return [v[0] * s, v[1] * s, v[2] * s];
}

// 지구본 좌표 — 실제 산지(원산지_지역) 좌표의 표면 위치. 지역 미상이면 국경 안 랜덤 분포로 폴백.
export function globePos(id: string, f: Feature, rg?: string | null): number[] {
  // 1) 지역 좌표(가제티어)가 있으면 그 산지에 배치 + 소량 결정적 지터(국경 내 검증)
  const rl = rg ? regions()[f.id + '|' + rg] : undefined;
  if (rl) {
    for (let k = 0; k < 3; k++) {
      const j = 0.5 * (1 - k * 0.3); // 지터 점점 축소 — 국경 밖이면 더 좁혀 재시도
      const lat = rl[0] + BU.hash(id, k) * 2 * j;
      const lon = rl[1] + BU.hash(id, 10 + k) * 2 * j;
      if (inFeature(f, lon, lat)) return surface(lat, lon);
    }
    return surface(rl[0], rl[1]); // 지터가 다 국경 밖이면 산지 중심
  }
  // 2) 지역 미상 → 국경 안 랜덤 분포(bbox 후보를 point-in-polygon으로 채택, 내륙국 구멍 배제)
  const [mnLo, mnLa, mxLo, mxLa] = f.bbox;
  const wLo = mxLo - mnLo, wLa = mxLa - mnLa;
  if (wLo > 0 && wLa > 0) {
    for (let k = 0; k < 12; k++) {
      const lon = mnLo + (BU.hash(id, k * 2) + 0.5) * wLo;
      const lat = mnLa + (BU.hash(id, k * 2 + 1) + 0.5) * wLa;
      if (inFeature(f, lon, lat)) return surface(lat, lon);
    }
  }
  // 폴백(폴리곤이 매우 얇아 12회 모두 놓친 경우): 중심 + 소량 지터
  return surface(f.cLat + BU.hash(id, 30) * 1.2, f.cLon + BU.hash(id, 31) * 1.2);
}

// 점이 국가(어느 폴리곤이든) 내부인지 — 구멍(내륙국) 은 even-odd로 자동 배제.
// 섬이 많은 나라는 폴리곤이 수백 개라(핀 600개를 놓는 데 0.1초), 점이 그 폴리곤을 두르는 네모 안에 있을 때만 해안선을 따라가 본다
export function inFeature(f: Feature, lon: number, lat: number): boolean {
  return f.polys.some((rings) => {
    const [west, south, east, north] = boxOf(rings);
    return lon >= west && lon <= east && lat >= south && lat <= north && pointInRings(rings, lon, lat);
  });
}
const boxes = new WeakMap<Ring[], [number, number, number, number]>();
function boxOf(rings: Ring[]): [number, number, number, number] {
  let box = boxes.get(rings);
  if (!box) {
    box = [Infinity, Infinity, -Infinity, -Infinity];
    for (const [lon, lat] of rings.flat()) box = [Math.min(box[0], lon), Math.min(box[1], lat), Math.max(box[2], lon), Math.max(box[3], lat)];
    boxes.set(rings, box);
  }
  return box;
}
