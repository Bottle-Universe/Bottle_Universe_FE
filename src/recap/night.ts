// 내 별자리 — 제목 아래의 작은 빛이 첫 별이 되고, 카메라가 물러나며 별이 기록한 차례대로 켜져 주종끼리 이어진다. 여기서는 별과 이름표의 자리를 정하고, 장면은 scenes.ts 가 만든다.
// 별의 자리는 앱의 우주와 같다(three/places.ts).
import { show, SEMI } from './marks';
import type { Dot, Lights, Pen } from './marks';
import { rgb } from './palette';
import { facing, FEW, FOCUS, frameOf, linksOf, POLE, VIEW } from './stars';
import type { Star } from './stars';
import { CAT_INK } from '../theme/tokens';
import { B, BEAT, clamp, mix, seg, smooth, W } from './time';

export const SKY = { rise: B(1.6), go: B(2.5), full: B(8.5), long: B(12.5) }; // 제목이 올라가기 시작하는 때 · 첫 별이 켜지는 때 · 별자리가 다 이어진 때 · 끝
const NEAR = 4.6, TURN = 0.075, ROOM = [432, 478], LOW = -176; // 첫 별에서의 거리 · 천천히 도는 빠르기(초당 라디안) · 별이 놓일 자리의 절반(px) · 제목 아래로 내리는 만큼
const TAG = 41, LEFT = 62, WIDE = 460, BIG = 1.16; // 이름표의 글자 크기, 화면 양옆에서 비우는 폭, 두 줄로 나누는 폭 · 별의 크기

type Spot = [number, number, number]; // 화면의 x, y 와 카메라에서의 거리
interface Tag { i: number; side: keyof typeof SIDES; from: number; to: number; w: number; h: number; cost: number }
export interface Night {
  births: number[]; tags: { star: number; at: number; stays: boolean }[]; count: (t: number) => number; at: (i: number, t: number) => Spot;
  lights: (t: number, alpha?: number, up?: number) => Lights; names: (t: number, ink: string, bye?: number, up?: number) => ReturnType<Pen['line']>; // alpha: 스러지고 남은 정도 · up: 하늘째 위로 옮겨 간 만큼(px)
}

const clock = (k: number) => mix(SKY.go, SKY.full, k); // 첫 별(0)에서 다 이어질 때(1)까지
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const turned = (t: number) => VIEW + TURN * (t - SKY.full);

// 카메라의 길 — [진행, 물러난 정도, 세로각, 첫 별을 보는 정도, 내려 놓는 만큼(px)]
const KEYS = [[-0.483, -0.11, 1.32, 1, -190], [0, 0, 1.3, 1, -190], [0.15, 0.1, 1.28, 0.95, -186], [0.4, 0.54, 1.24, 0.5, -180], [0.567, 0.88, 1.19, 0.14, -177], [0.733, 0.985, 1.16, 0.02, LOW], [1, 1, POLE, 0, LOW], [3, 1, POLE, 0, LOW]];
const track = (u: number, col: number) => { // 키 사이를 매끄럽게 잇는다(Catmull–Rom)
  let i = 0; while (i < KEYS.length - 2 && u > KEYS[i + 1][0]) i++;
  const p0 = KEYS[Math.max(0, i - 1)], p1 = KEYS[i], p2 = KEYS[i + 1], p3 = KEYS[Math.min(KEYS.length - 1, i + 2)], h = p2[0] - p1[0], k = clamp((u - p1[0]) / h), m1 = ((p2[col] - p0[col]) / (p2[0] - p0[0])) * h, m2 = ((p3[col] - p1[col]) / (p3[0] - p1[0])) * h;
  return (2 * k ** 3 - 3 * k * k + 1) * p1[col] + (k ** 3 - 2 * k * k + k) * m1 + (-2 * k ** 3 + 3 * k * k) * p2[col] + (k ** 3 - k * k) * m2;
};

// ── 이름표 ── 별 옆 여덟 자리 가운데 별·선·다른 이름을 가장 덜 가리는 곳에 단다
const SIDES = { r: [1, 0], l: [-1, 0], u: [0, -1], d: [0, 1], ur: [1, -1], dr: [1, 1], ul: [-1, -1], dl: [-1, 1] };
type Box = [number, number, number, number];
type Seated = Pick<Tag, 'i' | 'side' | 'w' | 'h'>; // w, h: 이름의 폭과, 높이의 절반
const boxOf = ({ side, w, h }: Seated, x: number, y: number, z: number): Box => { const [sx, sy] = SIDES[side], r = 170 / z, cx = sx ? x + sx * (sy ? w / 2 + 12 : w / 2 + 20 + r) : clamp(x, LEFT + w / 2, W - LEFT - w / 2), cy = y + sy * (12 + h + (sx ? 0 : r)); return [cx - w / 2, cy - h, cx + w / 2, cy + h]; };
const crosses = (ax: number, ay: number, bx: number, by: number, x0: number, y0: number, x1: number, y1: number) => { // 선분이 상자를 지나는지
  if (Math.max(ax, bx) < x0 || Math.min(ax, bx) > x1 || Math.max(ay, by) < y0 || Math.min(ay, by) > y1) return false;
  const dx = bx - ax, dy = by - ay; let lo = 0, hi = 1;
  if (Math.abs(dx) > 1e-6) { const u = (x0 - ax) / dx, v = (x1 - ax) / dx; lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v)); }
  if (Math.abs(dy) > 1e-6) { const u = (y0 - ay) / dy, v = (y1 - ay) / dy; lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v)); }
  return lo < hi;
};
const ALL = Object.keys(SIDES) as Tag['side'][], MESSY = 3, LOST = 8, STEP = 0.24; // 이보다 많이 가리면 이름표를 달지 않는다(LOST 는 별이 몇 개뿐일 때) · 자리를 살피는 간격(초)

export function makeNight(stars: Star[], pen: Pen): Night {
  const n = stars.length, colors = stars.map((s) => rgb(CAT_INK[s.cat]));
  const mid = turned((SKY.full + SKY.long) / 2), { center, far } = frameOf(stars, ROOM, mid, [turned(SKY.full), turned(SKY.long)]);
  let eye = { t: NaN, r: 0, shift: 0, axes: [] as number[][], at: [] as number[], wide: 0 };
  const camera = (t: number) => {
    if (eye.t === t) return eye;
    const u = (t - SKY.go) / (SKY.full - SKY.go), first = track(u, 3);
    return eye = { t, r: NEAR * (far / NEAR) ** track(u, 1), shift: track(u, 4), axes: facing(turned(t), track(u, 2)), at: stars[0].sky.map((v, i) => mix(center[i], v, first)), wide: smooth(seg(t, clock(0.2), SKY.full)) };
  };
  const at = (i: number, t: number): Spot => { const { r, at: from, axes, shift } = camera(t), v = stars[i].sky.map((x, k) => x - from[k]), z = r + dot(axes[2], v); return z < 0.1 ? [-1e4, -1e4, 99] : [W / 2 + (FOCUS * dot(axes[0], v)) / z, 960 - (FOCUS * dot(axes[1], v)) / z - shift, z]; };

  // 별이 켜지는 때 — 갈수록 촘촘하게. 카메라가 물러나 자리 안에 들어온 다음에 켠다(제목 위에서 켜지지 않게)
  const births = stars.map((_, i) => (i ? clock(0.27 + 0.563 * ((i - 1) / Math.max(1, n - 2)) ** (1 / 1.35)) : SKY.go));
  for (let i = 1; i < n; i++) for (let k = 0; k < 24; k++) { const [x, y] = at(i, births[i]); if (x > 40 && x < 1040 && y > 625 && y < 1690) break; births[i] += 0.03; }
  const links = linksOf(stars).map(([i, j]) => { const [a, b] = births[i] <= births[j] ? [i, j] : [j, i]; return { a, b, at: births[b] + 0.15 }; });
  const away = stars.map((s) => Math.hypot(...s.sky.map((v, k) => v - stars[0].sky[k]))), last = Math.max(...away, 1e-6); // 첫 별에서 떨어진 정도
  const wave = (i: number, t: number) => { const a = t - SKY.full - (0.45 * away[i]) / last; return a > 0 ? clamp(a * 14) * Math.exp(-a * 3) : 0; }; // 다 이어지는 순간 첫 별에서 바깥으로 번지는 반짝임
  const crowd = Math.min(1, (45 / n) ** 0.45); // 별이 아주 많으면 뭉치지 않게 조금씩 작게

  // 이름표의 자리를 견준다. 같은 때의 별자리를 여러 번 쓰므로 시각마다 한 번만 셈한다
  const seen = new Map<number, Float32Array>(), all = (t: number) => { const key = Math.round(t * 1000); let p = seen.get(key); if (!p) { p = new Float32Array(n * 3); for (let i = 0; i < n; i++) p.set(at(i, t), i * 3); seen.set(key, p); } return p; };
  const times = (from: number, to: number) => { const list: number[] = []; for (let t = from; t <= Math.min(to, SKY.long); t += STEP) list.push(t); return list; };
  const mess = (g: Seated, when: number[], most: number) => { // 가장자리와 별과 선을 가리는 정도. most 를 넘으면 그만 센다
    let sum = 0;
    for (const t of when) {
      const p = all(t), [x0, y0, x1, y1] = boxOf(g, p[g.i * 3], p[g.i * 3 + 1], p[g.i * 3 + 2]);
      sum += Math.max(0, LEFT - x0) + Math.max(0, x1 - W + LEFT) + Math.max(0, 590 - y0) + Math.max(0, y1 - 1712);
      for (let i = 0; i < n && sum <= most; i++) { if (i === g.i || births[i] >= t + 0.2) continue; const x = p[i * 3], y = p[i * 3 + 1], dx = Math.max(x0 - x, 0, x - x1), dy = Math.max(y0 - y, 0, y - y1); if (dx * dx + dy * dy < 324) sum += 4; }
      for (let k = 0; k < links.length && sum <= most; k++) { const l = links[k]; if (l.at >= t) continue; const own = l.a === g.i || l.b === g.i, px = own ? 0 : 12, py = own ? 0 : 6; if (crosses(p[l.a * 3], p[l.a * 3 + 1], p[l.b * 3], p[l.b * 3 + 1], x0 - px, y0 - py, x1 + px, y1 + py)) sum += 3; }
      if (sum > most) return Infinity;
    }
    return sum / Math.max(1, when.length);
  };
  const [gap, apart] = n > FEW ? [24, 2.4] : [12, 0.5]; // 이름 사이를 띄우는 폭(px) · 이름끼리 멀리 두려는 정도
  const clash = (g: Seated, tags: Tag[], when: number[]) => { // 함께 떠 있는 다른 이름과 겹치거나 가까운 정도
    let sum = 0;
    for (const t of when) {
      const p = all(t), b = boxOf(g, p[g.i * 3], p[g.i * 3 + 1], p[g.i * 3 + 2]);
      for (const h of tags) {
        if (h.from >= t + 0.3 || h.to <= t - 0.3) continue; const o = boxOf(h, p[h.i * 3], p[h.i * 3 + 1], p[h.i * 3 + 2]);
        sum += o[0] < b[2] + gap && b[0] < o[2] + gap && o[1] < b[3] + gap * 0.6 && b[1] < o[3] + gap * 0.6 ? 60 : apart * clamp(1 - Math.hypot((b[0] + b[2] - o[0] - o[2]) / 840, (b[1] + b[3] - o[1] - o[3]) / 420));
      }
    }
    return sum / Math.max(1, when.length);
  };
  const plates = stars.map((s) => { const { lines, size } = pen.wrap(s.name, TAG, TAG, WIDE, SEMI); return { lines, size, w: Math.max(...lines.map((l) => pen.width(l, size, SEMI))), h: 22 + (lines.length - 1) * 0.58 * size }; }); // 긴 이름은 두 줄로 나눈다
  const fond = (i: number, side: Tag['side']) => (stars[i].loved ? 0 : 1) + (SIDES[side][1] ? 0.25 : 0) + (plates[i].w * plates[i].lines.length) / 900; // 좋아요한 술, 별의 바로 옆, 짧은 이름부터
  type Seat = Tag & { base: number }; // base: 다른 이름과 상관없는 값
  const seats = (list: number[], from: number, to: number, most = Infinity): Seat[] => { const when = times(from, to); return list.flatMap((i) => ALL.map((side) => { const g = { i, side, from, to, w: plates[i].w, h: plates[i].h, cost: 0 }; return { ...g, base: mess(g, when, most * when.length) + fond(i, side) }; })).filter((g) => g.base < Infinity); };
  const best = (list: Seat[], tags: Tag[], said: Set<number> = new Set()): Tag | null => {
    let top: Tag | null = null; const when = list.length ? times(list[0].from, list[0].to) : [];
    for (const g of list.slice().sort((a, b) => a.base - b.base)) { if (top && g.base >= top.cost) break; const cost = g.base + clash(g, tags, when) + (said.has(g.i) ? 0.5 : 0); if (!top || cost < top.cost) top = { ...g, cost }; }
    return top;
  };
  const some = (list: number[], max: number) => (list.length <= max ? list : list.sort((a, b) => Number(stars[b].loved) - Number(stars[a].loved) || b - a).slice(0, max)), many = n > 60 ? 40 : n; // 별이 아주 많으면 좋아요한 술과 최근의 술만 견준다
  const order = stars.map((_, i) => i), tags: Tag[] = [], first = best(seats([0], SKY.go + 0.12, clock(0.36)), tags); if (first) tags.push(first);
  for (let t = clock(0.3); t < SKY.full - 0.9; t += BEAT * 0.75) { // 갓 켜진 별 하나에 잠깐 이름을 단다
    const fresh = order.filter((i) => i && births[i] <= t && births[i] > t - 0.6 && !tags.some((g) => g.i === i)), g = best(seats(some(fresh, many), t, Math.min(t + 1.6, SKY.full - 0.02)), tags); if (g) tags.push(g);
  }
  const from = SKY.full + 0.05;
  // 별이 몇 개뿐이면 되도록 모두 이름을 남긴다 — 자리를 다 견주어 가장 덜 부딪치는 배치를 고른다
  const everyone = (): Tag[] => {
    const when = times(from, 99), list = order.map((i) => seats([i], from, 99, LOST).map((g) => ({ ...g, cost: g.base + clash(g, tags.filter((h) => h.i !== i), when) })).sort((a, b) => a.cost - b.cost));
    const known = new Map<string, number>(), pair = (a: Tag, b: Tag) => { const key = `${a.i}${a.side}${b.i}${b.side}`; if (!known.has(key)) known.set(key, clash(a, [b], when)); return known.get(key)!; };
    const least = list.map((l) => Math.min(LOST, l[0]?.cost ?? LOST)), after = (i: number) => least.slice(i).reduce((a, b) => a + b, 0); // 아직 자리를 정하지 않은 이름들이 적어도 가릴 만큼
    let win = { sum: Infinity, got: [] as Tag[] };
    const seat = (i: number, got: Tag[], sum: number) => {
      if (sum + after(i) >= win.sum) return; if (i === n) { win = { sum, got }; return; }
      for (const g of list[i]) seat(i + 1, [...got, g], got.reduce((a, h) => a + pair(g, h), sum + g.cost));
      seat(i + 1, got, sum + LOST + (tags.some((h) => h.i === i) ? 0 : 2)); // 빠져야 한다면 앞에서 한 번 보여 준 이름이
    };
    seat(0, [], 0); return win.got;
  };
  // 많으면 주종마다 하나씩 남긴다. 놓는 차례를 바꿔 가며 가장 덜 부딪치는 배치를 고르고, 자리가 있으면 다섯까지 채운다
  const chosen = (): Tag[] => {
    const said = new Set(tags.map((g) => g.i)), cats = [...new Set(stars.map((s) => s.cat))], choice = new Map(cats.map((c) => [c, seats(some(order.filter((i) => stars[i].cat === c), many), from, 99, n > 60 ? MESSY : Infinity)]));
    const orders = <T,>(l: T[]): T[][] => (l.length < 2 ? [l] : l.flatMap((c, i) => orders([...l.slice(0, i), ...l.slice(i + 1)]).map((o) => [c, ...o])));
    let win = { sum: Infinity, got: [] as Tag[] };
    for (const o of orders(cats)) { const got: Tag[] = []; for (const c of o) { const g = best(choice.get(c)!, [...tags, ...got], said); if (g) got.push(g); } const sum = got.reduce((a, g) => a + g.cost, 0); if (sum < win.sum) win = { sum, got }; }
    const stay = win.got.filter((g) => g.cost < MESSY), rest = [...choice.values()].flat();
    while (stay.length < 5) { const g = best(rest.filter((x) => !stay.some((h) => h.i === x.i)), [...tags, ...stay], said); if (!g || g.cost > (stay.length < 3 ? MESSY : n > 20 ? 1.4 : 2.6)) break; stay.push(g); } // 적어도 셋은 남긴다. 별이 적으면 자리가 넉넉하니 덜 가린다
    return stay;
  };
  (n > FEW ? chosen() : everyone()).sort((a, b) => births[a.i] - births[b.i]).forEach((g, k) => tags.push({ ...g, from: from + k * 0.3 }));

  return {
    births, at, tags: tags.map((g) => ({ star: g.i, at: g.from, stays: g.to > 90 })), count: (t) => births.filter((b) => b <= t).length,
    lights: (t, alpha = 1, up = 0) => {
      const spots = stars.map((_, i): Spot | null => { if (births[i] > t) return null; const [x, y, z] = at(i, t); return [x, y - up, z]; }), { wide: open } = camera(t); if (alpha <= 0) return { kind: 'lights', links: [], dots: [] };
      return {
        kind: 'lights',
        links: links.flatMap(({ a, b, at: when }) => {
          const g = 1 - (1 - seg(t, when, when + 0.62)) ** 3, [p, q] = [spots[a], spots[b]]; if (g <= 0.001 || !p || !q || p[2] > 90 || q[2] > 90) return []; // 카메라 뒤로 지나간 별의 선은 긋지 않는다
          return [{ x0: p[0], y0: p[1], x1: mix(p[0], q[0], g), y1: mix(p[1], q[1], g), color: colors[a], alpha: Math.min(1, 0.92 + 0.5 * wave(b, t)) * alpha }];
        }),
        dots: spots.flatMap((p, i): Dot[] => {
          if (!p) return []; const age = t - births[i], on = clamp(age / 0.42), spark = Math.exp(-age * 3.75) + 0.7 * wave(i, t), size = ((BIG * 480) / p[2]) * on * crowd; // spark: 갓 켜졌을 때, 물결이 지나갈 때의 반짝임
          return [{ x: p[0], y: p[1], big: 1.7 * mix(1, 1.25, open) * size * (1 + 1.2 * spark), small: 0.3 * mix(1, 1.2, open) * size * (1 + 0.5 * spark), color: colors[i], white: 0.45 * Math.min(1, spark), alpha: on * alpha }];
        }),
      };
    },
    names: (t, ink, bye = 1e9, up = 0) => tags.flatMap((g) => { const s = show(t, g.from, Math.min(g.to, bye), 16); if (s.alpha <= 0) return []; const [x0, y0, x1, y1] = boxOf(g, ...at(g.i, t)), [sx] = SIDES[g.side], { lines, size } = plates[g.i]; return lines.flatMap((text, k) => pen.line(text, sx > 0 ? x0 : sx ? x1 : (x0 + x1) / 2, (y0 + y1) / 2 - up + (k - (lines.length - 1) / 2) * 1.16 * size, size, { ink, font: SEMI, align: sx > 0 ? 'left' : sx ? 'right' : 'center', float: true, ...s })); }),
  };
}
