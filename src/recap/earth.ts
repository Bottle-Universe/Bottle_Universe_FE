// 별들의 고향 — 술의 원산지가 있는 나라, 지구를 돌려 그 나라들을 찾아가는 길, 나라 모양대로 달아오르는 지도.
import { countryFeatures } from '../three/places';
import { MAP } from './engine';
import type { Star } from './stars';
import { B, back, clamp, inout, mix, out, pulse, seg, smooth, spring, W } from './time';

const TAU = Math.PI * 2, RAD = Math.PI / 180;
export interface Home { iso: string; stars: number[]; lon: number; lat: number; heat: number; at: number } // stars: 그 나라의 별 번호 · heat: 술이 많을수록 뜨겁다(0.45–1) · at: 켜지는 때(초)
export interface Trip { homes: Home[]; stops: Home[]; wide: number; long: number; view: (t: number) => { r: number; lon: number; lat: number; y: number } } // stops: 차례로 찾아가는 나라 · wide: 물러나 지구를 통째로 보기 시작하는 때
export const TRIP = B(2.5), STAY = B(2); // 첫 나라에 닿는 때 · 한 나라에 머무는 시간
const AWAY = 0.8; // 지구를 통째로 볼 때의 반지름
// 끝에는 지구 속으로 날아 들어간다 — 가까워질수록 빠르게 커져 화면 밖으로 지나간다. 다음 장면의 빛도 이 테두리를 따라 퍼진다(scenes.ts). t: 다음 장면의 시각
export const DIVE = [-0.66, 0.6], rimOf = (t: number) => AWAY / (1 - 0.7 * smooth(seg(t, DIVE[0], DIVE[1])));

const turn = (from: number, to: number) => ((((to - from + Math.PI) % TAU) + TAU) % TAU) - Math.PI; // 더 가까운 쪽으로 돌 각
const apart = (a: { lon: number; lat: number }, b: { lon: number; lat: number }) => Math.acos(clamp(Math.sin(a.lat) * Math.sin(b.lat) + Math.cos(a.lat) * Math.cos(b.lat) * Math.cos(a.lon - b.lon), -1, 1)); // 지구 위에서 떨어진 각

export function tripOf(stars: Star[]): Trip {
  const by = new Map<string, number[]>(); stars.forEach((s, i) => { if (s.iso && s.globe) by.set(s.iso, [...(by.get(s.iso) ?? []), i]); });
  const most = Math.max(...[...by.values()].map((l) => l.length)), homes: Home[] = [...by].map(([iso, list]) => {
    const [x, y, z] = [0, 1, 2].map((k) => list.reduce((sum, i) => sum + stars[i].globe![k], 0)), l = Math.hypot(x, y, z) || 1;
    return { iso, stars: list, lon: Math.atan2(-z / l, x / l), lat: Math.asin(y / l), heat: 0.45 + 0.55 * Math.sqrt(list.length / most), at: 0 };
  });
  const first = homes.find((h) => h.stars.length === most)!, east = (h: Home) => (h.lon - first.lon + TAU) % TAU; homes.sort((a, b) => b.stars.length - a.stars.length || east(a) - east(b)); // 술이 많은 나라부터, 수가 같으면 동쪽으로 돌며 만나는 차례로
  // 찾아갈 나라 — 술이 많은 차례로 셋까지. 넓은 나라는 조금 더 물러나서 본다
  const lands = countryFeatures(), stops = homes.slice(0, 3), views = stops.map((h) => {
    const f = lands.find((x) => x.id === h.iso), size = f ? Math.max((f.bbox[2] - f.bbox[0]) * Math.cos(f.cLat * RAD), f.bbox[3] - f.bbox[1]) : 10, r = clamp(1.55 - size * 0.0095, 1.05, 1.5), lat = f ? f.cLat * RAD : h.lat;
    return { lon: f ? f.cLon * RAD : h.lon, lat: lat - Math.asin((r - 0.955) / r), r }; // 그 나라가 화면의 가운데보다 조금 위에 오도록
  });
  views.forEach((v, i) => { if (i) v.lon = views[i - 1].lon + turn(views[i - 1].lon, v.lon); });
  const wide = TRIP + STAY * stops.length, last = views[views.length - 1], way = views.length > 1 ? Math.sign(last.lon - views[views.length - 2].lon) || 1 : 1;
  // 마지막에는 돌던 쪽으로 계속 돌아, 내 고향들이 가장 많이 보이는 쪽에서 멈춘다
  const drift = (t: number) => 0.04 * t + 0.3 * Math.max(0, t - wide), long = wide + B(4); // 멈춘 듯할 때도 천천히 돈다
  const shown = (lon: number, t: number) => homes.reduce((sum, h) => sum + h.heat * clamp((1.25 - apart({ lon: lon + drift(t), lat: 0.4 }, h)) / 0.5), 0);
  let end = 0, best = -1; for (let k = 0; k < 60; k++) { const go = 0.8 + (k * TAU) / 60, lon = last.lon + way * go, v = shown(lon, wide + 0.85) + shown(lon, long) - 0.04 * go; if (v > best) { best = v; end = way * go; } }
  const view = (t: number) => {
    const go = inout(seg(t, TRIP - 0.55, TRIP + 0.35)), pull = inout(seg(t, wide - 0.42, wide + 0.85)); let { lon, lat } = views[0], r = mix(1.3, views[0].r, go), hop = 0; lon -= 0.9 * (1 - out(seg(t, 0, TRIP + 0.3)));
    for (let i = 1; i < views.length; i++) { const u = seg(t, TRIP + STAY * i - 0.5, TRIP + STAY * i + 0.52), k = inout(u); lon += (views[i].lon - views[i - 1].lon) * k; lat += (views[i].lat - views[i - 1].lat) * k; r += (views[i].r - views[i - 1].r) * k; hop += Math.sin(Math.PI * u) ** 2; } // 건너갈 때는 한 걸음 물러섰다가 다시 다가간다
    r = mix(r - 0.26 * hop, AWAY, pull);
    const below = 2.42 * (1 - spring(t + 0.6, 4.8, 1.12)), near = rimOf(t - long) / AWAY; // below: 아직 화면 아래에 있는 만큼. 하늘이 위로 물러난 자리로 쫀득하게 떠올라, 조금 지나쳤다가 내려앉는다 · near: 끝에 다가간 만큼
    return { r: r * near, lon: lon + end * pull + drift(t), lat: mix(lat, 0.4, pull), y: (mix(0.62 - r, -0.03, pull) - 0.16 * (1 - go) - below) * (1 - smooth(seg(near, 1, 1.5))) };
  };
  // 찾아가는 나라는 닿을 때, 나머지는 지나가며 보일 때 켜진다. 끝까지 보이지 않는 나라도 물러날 때는 켠다
  homes.forEach((h, k) => {
    const i = stops.indexOf(h); h.at = i >= 0 ? TRIP + STAY * i : wide + 0.1; if (i >= 0) return;
    for (let t = TRIP + 0.4; t < wide; t += 0.1) { const v = view(t); if (apart({ lon: v.lon, lat: v.lat + Math.asin(clamp((v.r - 0.955) / v.r)) }, h) < 0.9) { h.at = t + 0.12 * (k % 4); break; } }
  });
  return { homes, stops, wide, long, view };
}

// 켜진 정도(0에서 살짝 넘쳤다가 1로)와, 그 나라를 보여 주는 동안 박마다 뛰는 정도
const litOf = (h: Home, t: number) => back(seg(t, h.at - 0.12, h.at + 0.5));
const beatOf = (h: Home, trip: Trip, t: number) => (trip.stops.includes(h) && t > h.at && t < h.at + STAY ? 0.12 * pulse(t - h.at) : t > trip.wide ? 0.05 * pulse(t) : 0);
// 나라마다 번지는 빛 — 경도, 위도, 뜨거움, 넓이. 셰이더가 스물네 나라까지 받는다(fields.ts globe)
export const HOTTEST = 24;
export const glowsOf = (trip: Trip, t: number) => { const all = new Float32Array(HOTTEST * 4); trip.homes.slice(0, HOTTEST).forEach((h, i) => { const lit = litOf(h, t); all.set([h.lon, h.lat, h.heat * (0.12 + 0.88 * lit) + beatOf(h, trip, t), (0.1 + 0.15 * h.heat) * (0.6 + 0.4 * lit)], i * 4); }); return all; };

// 지도 — 나라의 모양은 지구본과 같은 자료(assets/globe-ranges.json, 4096×2048, 남쪽 행부터)를 네 칸씩 묶어 줄인다. 점마다 두 값: 땅 · 나라의 뜨거움
const FINE = 4;
export function chartOf(trip: Trip): (t: number) => Uint8Array | null { // 그 시각의 지도. 앞에 돌려준 것과 같으면 null
  const json = require('../../assets/globe-ranges.json'), { width, ranges } = (json.default || json) as { width: number; ranges: Record<string, number[]> }, [w, h] = MAP, px = new Uint8Array(w * h * 2), part = 255 / (FINE * FINE);
  const lay = (runs: number[], add: (cell: number, much: number) => void) => { for (let i = 0; i < runs.length; i += 2) for (let a = runs[i]; a < runs[i + 1];) { const b = Math.min(runs[i + 1], (Math.floor(a / FINE) + 1) * FINE), y = Math.floor(a / width); add(Math.floor(y / FINE) * w + Math.floor((a - y * width) / FINE), b - a); a = b; } }; // runs: 이어진 점들의 처음과 끝
  const land = new Uint16Array(w * h); for (const id in ranges) lay(ranges[id], (c, n) => { land[c] += n; });
  for (let i = 0; i < land.length; i++) px[i * 2] = Math.min(255, land[i] * part);
  const cells = trip.homes.map((home) => { // 본토에서 먼 섬과 영토는 뺀다 — 프랑스를 켤 때 남미에 외딴 점이 찍히지 않게
    const own = new Map<number, number>(), [x0, , x1] = countryFeatures().find((f) => f.id === home.iso)?.bbox ?? [-180, 0, 180], far = (c: number) => Math.abs(turn(((x0 + x1) / 2) * RAD, ((c % w) / w - 0.5) * TAU)) > ((x1 - x0) / 2 + 45) * RAD;
    lay(ranges[home.iso] ?? [], (c, n) => { if (!far(c)) own.set(c, (own.get(c) ?? 0) + n); }); return { home, at: [...own.keys()], much: [...own.values()], now: -1 };
  });
  return (t) => {
    let changed = false;
    for (const c of cells) { const v = clamp((0.72 + 0.28 * c.home.heat) * (0.05 + 0.95 * litOf(c.home, t))); if (Math.abs(v - c.now) < 0.002) continue; c.now = v; changed = true; for (let i = 0; i < c.at.length; i++) px[c.at[i] * 2 + 1] = Math.min(255, c.much[i] * part * v); }
    return changed ? px : null;
  };
}
