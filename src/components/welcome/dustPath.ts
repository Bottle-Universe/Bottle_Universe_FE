// 별가루 — 이름이 흩어져 하늘에 떠 있다가, 첫 잔을 고르면 한 점으로 모여 첫 별이 된다.
// 알갱이마다 지나갈 길을 미리 계산해 두고 값 하나(0→1 흩어짐, 1→2 모임)로 움직인다.
// 네이티브 드라이버의 보간은 곡선을 받지 못해, 곡선을 몇 개의 점으로 나눠 넘긴다.
export const SCATTER_MS = 4500;
export const GATHER_MS = 2060;
export const LAYERS = 5; // 함께 떠다니는 묶음 수

export interface Box { x: number; y: number; w: number; h: number }
export interface Mote { t: number[]; x: number[]; y: number[]; o: number[]; size: number; layer: number }

// 늘 같은 모양이 나오게 씨앗이 있는 난수를 쓴다
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const OUT = [0, 0.05, 0.12, 0.22, 0.36, 0.55, 0.78, 1];
const IN = [0, 0.22, 0.42, 0.58, 0.72, 0.84, 0.93, 1];
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOut = (k: number) => 1 - (1 - k) ** 3;
const pull = (k: number) => k * k * (3 - 2 * k) * k ** 0.6; // 천천히 떠났다가 빨려 들어간다

// from = 이름 글자가 놓인 자리, sky = 흩어져 떠 있을 하늘, star = 모일 자리
export function makeMotes(count: number, from: Box, sky: Box, star: { x: number; y: number }, seed = 20261225): Mote[] {
  const rnd = seeded(seed);
  const bend = Math.min(1.4, sky.w / 300); // 휘는 정도 — 화면이 넓을수록 크게
  return Array.from({ length: count }, (_, i) => {
    const u = rnd();
    const x0 = from.x + u * from.w, y0 = from.y + rnd() * from.h;
    const x1 = sky.x + rnd() * sky.w, y1 = sky.y + rnd() * sky.h;
    const light = 0.3 + 0.7 * rnd();
    const m: Mote = { t: [], x: [], y: [], o: [], size: 1.5 + 1.1 * light * rnd(), layer: i % LAYERS };
    const add = (t: number, x: number, y: number, o: number) => { m.t.push(t); m.x.push(x); m.y.push(y); m.o.push(o); };

    // 흩어짐 — 왼쪽 글자부터
    const wait = u * 960 + rnd() * 320, move = 1700 + rnd() * 1500;
    const turn = (rnd() - 0.35) * 90 * bend, dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy) || 1;
    if (wait > 0) add(0, x0, y0, 0);
    for (const k of OUT) {
      const e = easeOut(k), s = Math.sin(Math.PI * e) * turn;
      add((wait + move * k) / SCATTER_MS, x0 + dx * e - (dy / len) * s, y0 + dy * e + (dx / len) * s, k ? lerp(1, 0.62 * light, Math.min(1, k * 1.15)) : 0.9);
    }

    // 모임 — 저마다 휘어 들어가 별에 닿으면 사라진다
    const wait2 = rnd() * 420, move2 = 1150 + rnd() * 480;
    const tx = star.x + (rnd() - 0.5) * 4, ty = star.y + (rnd() - 0.5) * 4;
    const gx = tx - x1, gy = ty - y1, far = Math.hypot(gx, gy) || 1, swirl = (46 + rnd() * 70) * bend * Math.min(1, far / 120);
    const rest = m.o[m.o.length - 1];
    for (const k of IN) {
      const e = pull(k), s = Math.sin(Math.PI * e) * swirl;
      add(1 + (wait2 + move2 * k) / GATHER_MS, x1 + gx * e - (gy / far) * s, y1 + gy * e + (gx / far) * s, k === 1 ? 0 : lerp(rest, 0.5 + 0.5 * light, Math.min(1, e * 1.4)));
    }
    return m;
  });
}

// 멀리 있는 옅은 별가루 — 묶음마다 그림 한 장(SVG 경로)으로 그려 움직이는 수를 늘리지 않는다
export function hazePath(count: number, sky: Box, seed: number): string {
  const rnd = seeded(seed);
  let d = '';
  for (let i = 0; i < count; i++) {
    const x = sky.x + rnd() * sky.w, y = sky.y + rnd() * sky.h, r = 0.4 + rnd() * 0.55;
    d += `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(r * 2).toFixed(2)} 0a${r.toFixed(2)} ${r.toFixed(2)} 0 1 0 ${(-r * 2).toFixed(2)} 0`;
  }
  return d;
}
