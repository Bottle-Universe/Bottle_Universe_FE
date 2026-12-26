// 잡아 옮기는 동안의 움직임 — 손을 따라가며 몸이 뒤로 처져 흔들리고 말랑하게 늘어난다. 놓으면 미끄러지다 멈추고, 벽에는 폭신하게 튄다.
// 매 순간의 값만 셈한다. 화면과 분리해 테스트한다. 길이는 pt, 시간은 초, 각도는 도.
import { clamp } from '../welcome/layout';
import { nearest } from './spots';
import type { Area, Point } from './spots';

export interface Body extends Point {
  vx: number; vy: number;
  lean: number; leanV: number; // 기운 각도. 오른쪽으로 끌면 발이 왼쪽에 처진다(+)
  // 늘어난 정도를 두 축으로 나눈 값 — flat 은 가로로 늘면 +, 세로로 늘면 −. slant 는 ↘ 로 늘면 +, ↙ 로 늘면 −
  flat: number; flatV: number; slant: number; slantV: number;
}
export const still = (at: Point): Body => ({ x: at.x, y: at.y, vx: 0, vy: 0, lean: 0, leanV: 0, flat: 0, flatV: 0, slant: 0, slantV: 0 });
export const speed = (b: Body) => Math.hypot(b.vx, b.vy);

const FOLLOW = 0.014, FEEL = 0.045; // 손을 따라붙는 데, 빠르기를 고르게 셈하는 데 걸리는 시간
const GLIDE = 5, FASTEST = 1700; // 놓은 뒤 잦아드는 빠르기, 던질 수 있는 가장 빠른 빠르기
const WALL = 21, BOUNCE = 0.3, RETURN = 0.9; // 벽이 밀어내는 세기. 부딪치면 튀고, 밖에서 놓으면 튀지 않고 돌아온다
const SWING = 10.5, SWING_SOFT = 0.26, TILT = 22; // 흔들림
const JELLY = 17, JELLY_SOFT = 0.33, HANG = 0.045; // 말랑거림, 매달려 있는 동안 제 무게로 늘어나는 정도

const beyond = (v: number, lo: number, hi: number) => (v < lo ? v - lo : v > hi ? v - hi : 0);
export const outside = (b: Point, room: Area) => Math.hypot(beyond(b.x, room.left, room.right), beyond(b.y, room.top, room.bottom));
// 손이 범위 밖으로 나가면 덜 따라간다 — 멀수록 더 버틴다. 옆은 바로 화면 끝이라 조금만, 위아래는 넉넉히
const give = (d: number, most: number) => Math.sign(d) * most * (1 - 1 / ((Math.abs(d) * 0.55) / most + 1));
export function reach(hand: Point, room: Area): Point {
  const p = nearest(hand, room);
  return { x: p.x + give(beyond(hand.x, room.left, room.right), 60), y: p.y + give(beyond(hand.y, room.top, room.bottom), 140) };
}
// 손을 놓는다. 너무 빠르면 줄인다
export function toss(b: Body): void {
  const k = Math.min(1, FASTEST / (speed(b) || 1));
  b.vx *= k; b.vy *= k;
}
// 이대로 미끄러지면 멈출 자리. 밖에서 돌아오는 중이면 가장자리
export const ahead = (b: Body, room: Area): Point => nearest(outside(b, room) ? b : { x: b.x + b.vx / GLIDE, y: b.y + b.vy / GLIDE }, room);

// dt 초가 지난 뒤로 b 를 옮긴다. hand 는 몸이 있어야 할 자리(놓았으면 null), goal 은 멈출 자리(아직 미끄러지는 중이면 null).
// slack 은 범위 밖에서 놓아 돌아오는 중. 벽에 부딪쳤으면 그 빠르기를 돌려준다
export function step(b: Body, dt: number, room: Area, { hand, goal, slack }: { hand?: Point | null; goal?: Point | null; slack?: boolean }): number {
  const n = Math.max(1, Math.ceil(dt * 120)), d = dt / n;
  let bump = 0;
  for (let i = 0; i < n; i++) {
    let flat = 0, slant = 0;
    const pull = (x: number, y: number, by: number) => { const r = x * x + y * y; if (r > 0.01) { flat += (by * (x * x - y * y)) / r; slant += (by * 2 * x * y) / r; } };
    if (hand) {
      const to = reach(hand, room), k = 1 - Math.exp(-d / FOLLOW), feel = 1 - Math.exp(-d / FEEL), mx = (to.x - b.x) * k, my = (to.y - b.y) * k;
      b.x += mx; b.y += my;
      b.vx += (mx / d - b.vx) * feel; b.vy += (my / d - b.vy) * feel;
      const gx = hand.x - to.x, gy = hand.y - to.y; // 따라가지 못하는 만큼 손 쪽으로 늘어난다
      pull(gx, gy, 0.16 * Math.tanh(Math.hypot(gx, gy) / 130));
      flat -= HANG;
    } else {
      const was = outside(b, room), go = (v: number, out: number, off: number) => v + d * (
        out ? -WALL * WALL * out - 2 * WALL * (slack ? RETURN : BOUNCE) * v : goal ? -GLIDE * GLIDE * off - 2 * GLIDE * v : -GLIDE * v);
      b.vx = go(b.vx, beyond(b.x, room.left, room.right), goal ? b.x - goal.x : 0); b.vy = go(b.vy, beyond(b.y, room.top, room.bottom), goal ? b.y - goal.y : 0);
      const fast = speed(b);
      b.x += b.vx * d; b.y += b.vy * d;
      const ox = beyond(b.x, room.left, room.right), oy = beyond(b.y, room.top, room.bottom);
      if (!was && (ox || oy)) bump = Math.max(bump, fast);
      if (!slack) flat += (Math.min(28, Math.abs(oy)) - Math.min(28, Math.abs(ox))) * 0.0075; // 벽에 눌려 납작해진다
    }
    pull(b.vx, b.vy, 0.17 * Math.tanh(speed(b) / 850));
    b.leanV += (SWING * SWING * (clamp(b.vx * 0.021, -TILT, TILT) - b.lean) - 2 * SWING * SWING_SOFT * b.leanV) * d; b.lean += b.leanV * d;
    b.flatV += (JELLY * JELLY * (flat - b.flat) - 2 * JELLY * JELLY_SOFT * b.flatV) * d; b.flat += b.flatV * d;
    b.slantV += (JELLY * JELLY * (slant - b.slant) - 2 * JELLY * JELLY_SOFT * b.slantV) * d; b.slant += b.slantV * d;
  }
  return bump;
}
// 놓여서 미끄러지다가 이제 내려앉아도 될 만큼 느려졌는지
export const nearlyStill = (b: Body, room: Area) => speed(b) < 130 && outside(b, room) < 3;
// 흔들림까지 다 멎었는지
export const settled = (b: Body, goal: Point) =>
  Math.hypot(b.x - goal.x, b.y - goal.y) < 0.4 && speed(b) < 6 && Math.abs(b.lean) < 0.25 && Math.abs(b.leanV) < 3 && Math.hypot(b.flat, b.slant) < 0.004 && Math.hypot(b.flatV, b.slantV) < 0.05;
