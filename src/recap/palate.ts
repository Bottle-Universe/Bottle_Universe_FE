// 내 취향을 이루는 향과 맛 — 여섯 갈래(data/myTaste.ts SIDES)를 행성으로 바꾼다. 행성의 크기가 그 갈래의 세기다.
import type { TastedRecord } from '../data/bottles';
import type { Likes } from '../data/db';
import { ownOf, reach, shiftOf, tasteOf } from '../data/myTaste';
import type { FlavorScores } from '../reviews/axes';
import { W } from './timeline';

// 프로필 탭의 내 취향과 같은 계산 — sides: 갈래마다 보통 술보다 두드러지는 정도 · turn: 취향이 옮겨 간 갈래. 맛을 아는 술이 셋은 있어야 취향이라고 말한다
export interface Palate { sides: number[]; turn: ReturnType<typeof shiftOf> }
export function palateOf(records: TastedRecord[], likes: Likes = {}, rated?: ReadonlyMap<string, FlavorScores>): Palate | null {
  const own = ownOf(records, rated), mine = own.length >= 3 ? tasteOf(own, likes) : null;
  return mine && { sides: mine.sides, turn: shiftOf(own) };
}
// 행성의 크기 — 육각 그래프에서 뻗은 길이의 제곱. 길이 그대로면 여섯이 비슷비슷해 보인다
export const weigh = (sides: number[] | null): number[] | null => sides && sides.map((d) => reach(d) ** 2);

export interface Orb { axis: number; share: number; x: number; y: number; r: number } // axis: 갈래의 번호 · share: 여섯 갈래를 더한 값에서 차지하는 몫(%) · x, y, r: 화면에서의 자리와 반지름(px)

// 몫을 정수로 나눈다 — 더하면 꼭 100이 되게, 버림한 나머지가 큰 것부터 1씩 채운다
export function shares(radar: number[]): number[] {
  const all = radar.reduce((a, b) => a + b, 0), exact = radar.map((v) => (v / all) * 100), whole = exact.map(Math.floor);
  const order = exact.map((v, i) => [v - whole[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0, left = 100 - whole.reduce((a, b) => a + b, 0); k < left; k++) whole[order[k][1]]++;
  return whole;
}

type Spot = [number, number];
// 원을 차례대로 붙인다. 이미 놓인 두 원에 닿는 자리 가운데 무게중심에 가장 가까운 곳
function gather(r: number[], gap: number): Spot[] {
  const at: Spot[] = [];
  r.forEach((own, i) => {
    if (i < 2) return at.push(i ? [r[0] + own + gap, 0] : [0, 0]);
    const mass = at.reduce((s, _, j) => s + r[j] * r[j], 0), mx = at.reduce((s, p, j) => s + p[0] * r[j] * r[j], 0) / mass, my = at.reduce((s, p, j) => s + p[1] * r[j] * r[j], 0) / mass;
    let best: Spot = [0, 0], near = Infinity;
    for (let a = 1; a < i; a++) for (let b = 0; b < a; b++) {
      const ra = r[a] + own + gap, rb = r[b] + own + gap, dx = at[b][0] - at[a][0], dy = at[b][1] - at[a][1], d = Math.hypot(dx, dy);
      if (d > ra + rb) continue;
      const u = (ra * ra - rb * rb + d * d) / (2 * d), v = Math.sqrt(Math.max(0, ra * ra - u * u));
      for (const s of [1, -1]) {
        const x = at[a][0] + (u * dx - s * v * dy) / d, y = at[a][1] + (u * dy + s * v * dx) / d, far = Math.hypot(x - mx, y - my);
        if (far < near && at.every((p, j) => Math.hypot(p[0] - x, p[1] - y) > r[j] + own + gap - 0.001)) { near = far; best = [x, y]; }
      }
    }
    return at.push(best);
  });
  return at;
}
function* orders(rest: number[]): Generator<number[]> {
  if (rest.length < 2) { yield rest; return; }
  for (const [k, first] of rest.entries()) for (const tail of orders([...rest.slice(0, k), ...rest.slice(k + 1)])) yield [first, ...tail];
}

export const CENTER = [W / 2, 1112]; // 행성 무리의 가운데
const ROOM = [964, 880], BIGGEST = 310, LEAST = 0.28; // 무리가 들어갈 넓이 · 가장 큰 행성의 최대 반지름 · 가장 작은 행성도 이름이 들어가게 남겨 두는 크기(가장 큰 것에 견주어)

// 센 것부터 차례로. 붙이는 차례와 방향을 모두 견주어, 가장 크게 그릴 수 있고 큰 행성이 아래쪽 가운데에 오는 모양을 고른다
export function orbsOf(radar: number[] | null): Orb[] {
  if (!radar || Math.max(...radar) <= 0) return [];
  const share = shares(radar), axes = radar.map((_, i) => i).filter((i) => radar[i] > 0).sort((a, b) => radar[b] - radar[a]), r = axes.map((i) => Math.max(LEAST, radar[i] / radar[axes[0]]));
  let best = { score: 0, scale: 0, at: [] as Spot[] };
  for (const rest of orders(axes.map((_, k) => k).slice(1))) {
    const order = [0, ...rest], placed = gather(order.map((k) => r[k]), 0.09);
    for (let turn = 0; turn < 36; turn++) {
      const c = Math.cos((turn * Math.PI) / 18), s = Math.sin((turn * Math.PI) / 18), at: Spot[] = [];
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      order.forEach((k, j) => { const x = placed[j][0] * c - placed[j][1] * s, y = placed[j][0] * s + placed[j][1] * c; at[k] = [x, y]; x0 = Math.min(x0, x - r[k]); x1 = Math.max(x1, x + r[k]); y0 = Math.min(y0, y - r[k]); y1 = Math.max(y1, y + r[k]); });
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, scale = Math.min(BIGGEST, ROOM[0] / (x1 - x0), ROOM[1] / (y1 - y0));
      const score = scale * (1 + 0.06 * Math.min(1, at[0][1] - my) - 0.05 * Math.abs(at[0][0] - mx));
      if (score > best.score) best = { score, scale, at: at.map(([x, y]) => [x - mx, y - my]) };
    }
    if (axes.length === 1) break;
  }
  return axes.map((axis, k) => ({ axis, share: share[axis], x: CENTER[0] + best.at[k][0] * best.scale, y: CENTER[1] + best.at[k][1] * best.scale, r: r[k] * best.scale }));
}
