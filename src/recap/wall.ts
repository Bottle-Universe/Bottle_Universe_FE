// 술 카드의 벽 — 내가 만난 술의 카드가 여러 열로 늘어서, 이웃한 열끼리 위아래로 엇갈려 흐르다 하나씩 멈춘다.
// 멈춘 열마다 주요 술 한 장에 불이 켜지고, 벽으로 다가가면 그 카드들이 차례로 커진다. 그동안 나머지는 벌어지며 작고 어두워진다.
import type { Cat } from '../data/bottles';
import { CARD } from './cast';
import { COLS, glide, H, mix, out, seg, smooth, W } from './timeline';
import type { Timeline } from './timeline';

const SMALL = 0.47, BIG = 0.97; // 벽에 있을 때와 커졌을 때의 카드 크기
const STEP = { x: CARD.w * SMALL + 40, y: CARD.h * SMALL + 32 }; // 카드에서 다음 카드까지(px)
const HEART = 1000; // 벽의 가운데 높이(px)
const FACE = 800; // 커진 카드의 가운데 높이(px)
export const FOOT = FACE + (CARD.h * BIG) / 2; // 커진 카드의 아래 끝
const SPREAD = { x: 1.6, y: 1.95 }; // 다가갔을 때 카드 사이가 벌어지는 배율
const WAIT = 0.15; // 큰 숫자가 제목 자리로 올라간 뒤에 카드가 들어온다
const SIDE = (COLS - 1) / 2; // 가운데에서 끝 열까지. 그 바깥에도 한 열씩 더 있어서, 다가갔을 때 양옆이 비지 않는다
const wayOf = (col: number) => (col % 2 ? -1 : 1); // 흐르는 방향 — 1: 아래로
const stopOf = (T: Timeline, col: number) => T.stops[Math.max(-SIDE, Math.min(SIDE, col)) + SIDE];

// 흐름 — 빠르게 들어와 느려지다가, 남은 빠르기로 살짝 지나쳤다 돌아온다. 멈출 자리까지 남은 거리(px)를 준다
const FAST = 5200, SLOW = 420, EASE = 1.2, SWING = 15, CALM = 9; // 처음과 멈추기 직전의 빠르기(px/s) · 느려지는 모양 · 지나쳤다 돌아오는 빠르기와 잦아드는 빠르기
export function left(t: number, from: number, stop: number): number {
  if (t >= stop) return (-SLOW / SWING) * Math.exp(-CALM * (t - stop)) * Math.sin(SWING * (t - stop));
  const time = stop - from, u = (stop - t) / time;
  return time * (SLOW * u + ((FAST - SLOW) * u ** (EASE + 1)) / (EASE + 1));
}

export interface Cell { col: number; x: number; y: number; card: number; key: number } // col: 가운데 열이 0 · x, y: 멈춘 뒤의 자리(벽의 가운데가 0) · card: 카드의 번호 · key: 몇 번째로 크게 보여 줄 카드인가. 아니면 -1

// 벽을 채운다. cats: 카드마다의 주종 — 앞의 main 장이 크게 보여 줄 술이고, 왼쪽 위에서 오른쪽 아래로 한 열에 하나씩 놓는다
export function build(cats: Cat[], main: number, T: Timeline): Cell[] {
  if (cats.length < 2) return cats.map((_, card) => ({ col: 0, x: 0, y: 0, card, key: 0 }));
  const cells = Array.from({ length: COLS + 2 }, (_, k) => {
    const col = k - SIDE - 1, key = col + SIDE < main ? col + SIDE : -1, home = (col + (COLS - main) / 2) * STEP.y * 0.5; // home: 이 열에서 불이 켜질 카드의 높이
    const far = left(T.cast + WAIT, T.cast + WAIT, stopOf(T, col)), edge = [-HEART - STEP.y / 2, H - HEART + STEP.y / 2]; // far: 흘러오는 거리 · edge: 화면 밖으로 막 나간 높이
    const [from, to] = wayOf(col) < 0 ? [edge[1] - far, edge[1]] : [edge[0], edge[0] + far]; // 맨 앞의 카드가 화면 끝에서 막 들어오는 만큼만
    const list: Cell[] = [];
    for (let row = Math.ceil((from - home) / STEP.y); home + row * STEP.y <= to; row++) list.push({ col, x: col * STEP.x, y: home + row * STEP.y, card: row ? -1 : key, key: row ? -1 : key });
    return list;
  }).flat();
  // 멈췄을 때 가운데에 보이는 자리부터, 덜 쓴 카드를 이웃과 다른 술·다른 주종이 되도록 채운다
  const used = cats.map((_, i) => (i < main ? 1 : 0)), far = (c: Cell) => Math.abs(c.y) + (Math.abs(c.col) > SIDE ? H : 0);
  for (const cell of cells.filter((c) => c.card < 0).sort((a, b) => far(a) - far(b) || a.col - b.col)) {
    const near = cells.filter((o) => o.card >= 0 && Math.abs(o.col - cell.col) < 2 && Math.abs(o.y - cell.y) < STEP.y * 1.1);
    const cost = cats.map((cat, i) => used[i] * 10 + near.reduce((sum, o) => sum + (o.card === i ? 25 : cats[o.card] === cat ? 3 : 0), 0));
    cell.card = cost.indexOf(Math.min(...cost)); used[cell.card]++;
  }
  return cells;
}

export interface Tile { cell: number; card: number; key: number; x: number; y: number; size: number; lit: number; glow: number; veil: number; near: number; soft: number } // lit: 밝기 · glow: 뒤에서 새어 나오는 빛 · veil: 화면 위아래로 갈수록 어둠에 잠기는 정도 · near: 벽으로 다가간 정도 — 이름이 뜰 아래쪽을 비운다 · soft: 흐린 정도(카드 위의 px)

// 시각 t 에 보이는 카드들
export function tilesAt(t: number, T: Timeline, cells: Cell[]): Tile[] {
  const alone = cells.length < 2, spots = cells.filter((c) => c.key >= 0).sort((a, b) => a.key - b.key);
  const near = smooth(seg(t, T.zoom, T.zoom + 0.8)), moves = T.turns.map((at) => smooth(seg(t, at, at + 0.72))); // 벽으로 다가간 정도 · 다음 카드로 옮겨 간 정도
  const held = (key: number) => (key ? moves[key - 1] : near) * (1 - (moves[key] ?? 0)); // 이 카드를 보고 있는 정도
  const passing = Math.max(0, ...moves.map((m) => Math.sin(Math.PI * m))); // 옮겨 가는 중인 정도 — 살짝 물러났다가 다가가고, 지나는 길의 카드가 밝아진다
  let fx = mix(0, spots[0].x, near), fy = mix(0, spots[0].y, near);
  moves.forEach((m, k) => { fx = mix(fx, spots[k + 1].x, m); fy = mix(fy, spots[k + 1].y, m); });
  const zx = mix(1, SPREAD.x, near) * (1 - 0.1 * passing), zy = mix(1, SPREAD.y, near) * (1 - 0.1 * passing), cy = mix(HEART, FACE, near), last = T.stops[COLS - 1];
  const still = smooth(seg(t, last - 0.1, last + 0.3)), bye = seg(t, T.bands - 0.28, T.bands + 0.05), fall = 960 * glide(seg(t, T.bands - 0.24, T.bands + 0.44));
  const dark = mix(mix(0.88, 0.3, still), 0.2, near); // 눈길을 주지 않는 카드의 밝기 — 멈추면 어두워지고, 다가가면 더 어두워진다
  return cells.flatMap((c, cell): Tile[] => {
    const stop = stopOf(T, c.col), run = alone ? 0 : wayOf(c.col) * left(t, T.cast + WAIT, stop), hold = c.key < 0 ? 0 : held(c.key), call = c.key < 0 || alone ? 0 : out(seg(t, stop, stop + 0.26)) * (1 - near); // call: 열이 멈추며 불이 켜진 정도
    const x = W / 2 + (c.x - fx) * zx, y = cy + (c.y - run - fy) * zy + fall * hold;
    const size = mix(SMALL * mix(1, 0.7, near) * (1 + 0.07 * call), BIG, hold), wide = (CARD.w * size) / 2, tall = (CARD.h * size) / 2 + 60;
    if (y < -tall || y > H + tall || x < -wide || x > W + wide) return [];
    const on = Math.max(call, hold), d = Math.hypot(x - W / 2, y - FACE) / 460;
    const lit = alone ? out(seg(t, T.zoom, T.zoom + 0.35)) : mix((dark + 0.34 * passing * Math.exp(-d * d)) * (1 - bye), 1, on);
    return lit > 0.004 ? [{ cell, card: c.card, key: c.key, x, y, size, lit, glow: on * (0.55 + 0.45 * hold), veil: alone ? 0 : 1 - on, near, soft: alone ? 0 : (still * 3 + near * 9) * (1 - on) }] : [];
  });
}
