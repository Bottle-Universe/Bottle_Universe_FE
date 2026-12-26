// The full sequence is reserved for the first tasting in a collection.
export const birthDuration = (first: boolean) => first ? 1550 : 950;

export function birthFrame(progress: number) {
  const p = Math.max(0, Math.min(1, progress));
  const gather = Math.min(1, p / 0.54);
  const release = Math.max(0, (p - 0.54) / (1 - 0.54));
  return {
    radius: 2.5 * (1 - gather) ** 2 + 1.6 * release,
    opacity: Math.min(1, p * 8) * (1 - release) ** 2,
    glow: gather ** 3 * (1 - release) ** 2,
    ring: release,
    zoom: Math.sin(Math.PI * p) ** 2,
  };
}

// 길잡이 별을 기록했을 때 — 추천 자리의 빛이 꼬리를 끌며 날아가(앞부분) 제자리에서 별이 되고 퍼진다(뒷부분).
export const FLIGHT_MS = 1700;
const REACH = 0.55; // 꼬리까지 별에 다 모이는 시점
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const smooth = (v: number) => { const t = clamp01(v); return t * t * (3 - 2 * t); };
const lagged = (q: number, lag: number) => smooth(q * 1.35 - lag * 0.35); // lag 0=머리, 1=꼬리 끝
export function flight(progress: number) {
  const p = clamp01(progress), q = Math.min(1, p / REACH), release = Math.max(0, (p - REACH) / (1 - REACH));
  return {
    q, // 비행 진행(1 = 모두 도착)
    along: lagged(q, 0), // 머리가 온 거리
    release, // 도착한 뒤 퍼지는 정도
    size: release > 0 ? 0.9 + 1.9 * (1 - release) ** 2 : 0.9,
    glow: release > 0 ? (1 - release) ** 2 : Math.min(1, q * 7) * 0.8,
  };
}
// 두 자리를 잇는 길. 곧게 가지 않고 두 별 사이 거리의 16%만큼 위로 휜다
type P3 = ArrayLike<number>;
const gap = (a: P3, b: P3) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
export function flightPoint(a: P3, b: P3, along: number): [number, number, number] {
  const at = (k: number) => a[k] + (b[k] - a[k]) * along;
  return [at(0), at(1) + 0.16 * gap(a, b) * Math.sin(Math.PI * along), at(2)];
}
// 꼬리 — 뒤쪽 알갱이일수록 늦게 따라오고 넓게 흩어진다
export function moveTail(buffer: Float32Array, a: P3, b: P3, q: number) {
  const count = buffer.length / 3, wide = Math.min(gap(a, b), 3);
  for (let i = 0; i < count; i++) {
    const lag = i / (count - 1), along = lagged(q, lag);
    const spread = wide * (0.012 + 0.07 * lag) * Math.sin(Math.PI * along), angle = i * 2.399963;
    const [x, y, z] = flightPoint(a, b, along);
    buffer[i * 3] = x + spread * Math.cos(angle);
    buffer[i * 3 + 1] = y + spread * Math.sin(angle);
    buffer[i * 3 + 2] = z + spread * Math.cos(angle * 1.7);
  }
}

// Evenly distribute points over a sphere, then spiral toward the selected star.
export function moveDust(buffer: Float32Array, radius: number, progress: number) {
  const count = buffer.length / 3;
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * i + 1) / count;
    const angle = i * 2.399963 + progress * (2 + i % 4);
    const r = radius * (0.55 + (i % 11) / 20);
    const xz = r * Math.sqrt(1 - y * y);
    buffer[i * 3] = xz * Math.cos(angle);
    buffer[i * 3 + 1] = y * r;
    buffer[i * 3 + 2] = xz * Math.sin(angle);
  }
}
