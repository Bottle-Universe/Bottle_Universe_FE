// 길잡이가 놓이는 자리와 옮겨 가는 길 — 별이 없는 하늘의 한가운데, 별이 생긴 하늘의 오른쪽 아래, 추천 리스트의 머리.
// x·y 는 몸 한가운데의 화면 좌표, u 는 길잡이의 크기(몸 반지름이 0.6u). 화면과 분리해 테스트한다.
import type { BUState } from '../../state/store';
import { clamp } from '../welcome/layout';

export interface Spot { x: number; y: number; u: number }
export const TOP = 0.97, FOOT = 0.93, SIDE = 0.95; // 몸 한가운데에서 머리 끝·발끝·팔 끝까지(u)
export const EDGE = 14; // 화면 옆 여백

// 말풍선 두 줄과 꼬리, 이름표의 높이. 말풍선은 머리 위에, 이름표는 발밑에 둔다
const BUBBLE = 88, NAME = 34, GAP = 5, NAME_GAP = 15;
export const tip = (s: Spot) => s.y - TOP * s.u - GAP; // 말풍선 꼬리의 끝
export const nameTop = (s: Spot, gap = NAME_GAP) => s.y + FOOT * s.u + gap;

// 아직 별이 없는 하늘 — 제목 아래에서 별자리·지구본 전환 위까지의 한가운데
export function skySpot(w: number, h: number, headerTop: number, bottom: number): Spot {
  const top = headerTop + 64, room = h - bottom - 146 - top, rest = BUBBLE + GAP + NAME_GAP + NAME;
  const u = clamp((room - rest - 16) / (TOP + FOOT), 50, 72);
  return { x: w / 2, y: top + (room - rest - (TOP + FOOT) * u) * 0.46 + BUBBLE + GAP + TOP * u, u };
}

// 별이 생긴 하늘 — 전환 버튼 오른쪽 위. 이름은 발밑에 작게 적는다
export const LABEL = 17, LABEL_GAP = 3;
export const HINT_STARS = 5; // 별이 이만큼 모이면 우주 화면은 조작 안내를 거두고 '영상으로 공유'만 남긴다
// '영상으로 공유'가 있으면 전환 버튼 위에 쌓인 것이 안내 글 하나일 때보다 높다. 그만큼 올려 앉힌다
export const raiseFor = (stars: number, video: boolean) => (!video ? 0 : stars < HINT_STARS ? 50 : 12);
export function cornerSpot(w: number, h: number, bottom: number, raise = 0): Spot {
  const u = 34;
  return { x: w - EDGE - SIDE * u, y: h - bottom - 184 - raise - LABEL - LABEL_GAP - FOOT * u, u };
}

// 잡아 옮긴 길잡이가 머물 수 있는 범위(몸 한가운데). 머리 위의 말풍선과 발밑의 이름표까지 제목·필터·전환 버튼을 가리지 않는다
export interface Point { x: number; y: number }
export interface Area { left: number; right: number; top: number; bottom: number }
const SMALL_BUBBLE = 70, FILTERS = 124; // 작은 말풍선 두 줄, 별이 있을 때 제목에서 필터까지의 높이
export function roomFor(s: Spot, w: number, h: number, headerTop: number, bottom: number, empty: boolean): Area {
  const side = EDGE + SIDE * s.u, up = GAP + TOP * s.u;
  const top = empty ? headerTop + 64 + BUBBLE + up : headerTop + FILTERS + SMALL_BUBBLE + up;
  const low = empty ? h - bottom - 146 - NAME - NAME_GAP - FOOT * s.u : s.y;
  return { left: side, right: w - side, top: Math.min(top, s.y), bottom: Math.max(low, s.y) };
}
export const nearest = (p: Point, a: Area): Point => ({ x: clamp(p.x, a.left, a.right), y: clamp(p.y, a.top, a.bottom) });

// 추천 리스트의 머리 — 왼쪽에 앉아 오른쪽의 말풍선으로 소개한다(ListHead). 목록이 맨 위에 있을 때의 화면 좌표
export const SEAT: Spot = { x: 58, y: 162, u: 39 };

// 옮겨 가는 길. 네이티브 드라이버의 보간은 곡선을 받지 못해 여러 점으로 나눠 넘긴다
const N = 40;
export interface Path { at: number[]; x: number[]; y: number[]; u: number[]; turn: number[] }
const trace = (f: (k: number, i: number) => Spot & { turn: number }): Path => {
  const p: Path = { at: [], x: [], y: [], u: [], turn: [] };
  for (let i = 0; i <= N; i++) { const s = f(i / N, i); p.at.push(i / N); p.x.push(s.x); p.y.push(s.y); p.u.push(s.u); p.turn.push(s.turn); }
  return p;
};
const smooth = (v: number) => { const k = clamp(v, 0, 1); return k * k * (3 - 2 * k); };
const ends = (k: number) => Math.min(smooth(k / 0.25), smooth((1 - k) / 0.3)); // 떠나고 닿을 때는 몸을 세운다
const bezier = (k: number, a: number, b: number) => 3 * (1 - k) * (1 - k) * k * a + 3 * (1 - k) * k * k * b + k * k * k;
export interface Style {
  start?: number; end?: number; // 출발의 빠르기(0 = 천천히), 도착할 때 지나치는 정도(1 = 지나치지 않음)
  bow?: number; // 옆으로 휘는 폭(pt)
  lean?: number; // 가는 동안 기우는 각도(도)
}
export function path(from: Spot, to: Spot, { start = 0, end = 1, bow = 0, lean = 0 }: Style = {}): Path {
  const dx = to.x - from.x, dy = to.y - from.y, far = Math.hypot(dx, dy) || 1;
  return trace((k) => {
    const e = bezier(k, start, end), arc = Math.sin(Math.PI * k);
    return { x: from.x + dx * e - (dy / far) * bow * arc, y: from.y + dy * e + (dx / far) * bow * arc, u: from.u + (to.u - from.u) * smooth(k), turn: lean * arc * (1 - k * 0.4) };
  });
}
// 폴짝 뛰어 내려앉는다 — 던져 올린 공처럼, 높은 쪽 자리보다 high 만큼 더 떠올랐다가 떨어진다. 가는 쪽으로 몸이 기운다
export function hop(from: Spot, to: Spot, high: number): Path {
  const top = Math.min(from.y, to.y) - high, up = Math.sqrt(from.y - top), down = Math.sqrt(to.y - top), peak = up / (up + down) || 0.5, lean = clamp((to.x - from.x) / 14, -11, 11);
  return trace((k) => {
    const e = bezier(k, 0.15, 0.73), fall = e < peak ? up * (1 - e / peak) : (down * (e - peak)) / (1 - peak);
    return { x: from.x + (to.x - from.x) * e, y: top + fall * fall, u: from.u + (to.u - from.u) * smooth(k), turn: lean * ends(k) };
  });
}
// 폴짝(high) 뛰어 둥실 떠 안긴다 — 튀어 오른 몸을 to 에 매인 용수철이 끌어당긴다. stiff 가 크면 빨리 당겨지고, calm 이 1 보다 작으면 살짝 지나쳤다 돌아온다
export function glide(from: Spot, to: Spot, { high = 0, stiff = 6.4, calm = 0.8 }: { high?: number; stiff?: number; calm?: number } = {}): Path {
  const keys = ['x', 'y', 'u'] as const, steps = 12, dt = 1 / (N * steps);
  const now = { ...from }, v = { x: 0, y: -stiff * Math.sqrt(2 * high * Math.max(0, to.y - from.y)), u: 0 }, at = [{ ...now, turn: 0 }];
  for (let i = 0; i < N; i++) {
    for (let n = 0; n < steps; n++) for (const c of keys) { v[c] += (stiff * stiff * (to[c] - now[c]) - 2 * calm * stiff * v[c]) * dt; now[c] += v[c] * dt; }
    at.push({ ...now, turn: clamp(v.x / 60, -11, 11) });
  }
  const end = at[N];
  return trace((k, i) => { // 남은 만큼은 끝으로 갈수록 채워 정확히 도착한다
    const s = at[i], rest = k * k * k;
    return { x: s.x + (to.x - end.x) * rest, y: s.y + (to.y - end.y) * rest, u: s.u + (to.u - end.u) * rest, turn: s.turn * ends(k) };
  });
}
// 두 길을 잇는다 — 0→1 은 앞의 길, 1→2 는 뒤의 길. 앞의 끝과 뒤의 시작이 같은 자리여야 한다
export function join(a: Path, b: Path): Path {
  const both = (k: keyof Path) => [...a[k], ...b[k].slice(1)];
  return { at: [...a.at, ...b.at.slice(1).map((k) => k + 1)], x: both('x'), y: both('y'), u: both('u'), turn: both('turn') };
}

// 하늘과 추천 리스트를 오가는 길
export const AWAY_MS = 720, HOME_MS = 860;
export const wayAway = (sky: Spot) => hop(sky, SEAT, 30);
export const wayHome = (sky: Spot) => glide(SEAT, sky, { high: 34 });

// 길잡이가 지금 있는 곳 — 추천 리스트(list), 리스트를 닫아 하늘로 돌아오는 길(home), 하늘(sky).
export function whereIs({ withGuide, page, backTo, sel, uniMode }: Pick<BUState, 'withGuide' | 'page' | 'backTo' | 'sel' | 'uniMode'>): 'list' | 'home' | 'sky' {
  if (!withGuide) return 'sky';
  if (page === 'bottleguide' || (page === 'detail' && backTo === 'bottleguide')) return 'list';
  return !page && !sel && uniMode !== 'globe' ? 'home' : 'sky'; // 리스트에서 다른 곳으로 바로 갔으면 따라 나오지 않는다
}
