// 3막의 도형 — 지평선과 카드와 행성. 지구로 내려가면 남는 둥근 지평선이 가라앉고 술 카드의 벽이 흐르며, 지평선이 주종의 띠로 갈라져 솟은 뒤, 저마다 말려 내 취향의 행성이 된다. 행성들은 한 점으로 잦아들며 별을 흩뿌린다.
// 바탕은 늘 밤하늘이고 색은 띠에만 있다. 픽셀마다 거리를 재어 그리므로 어떤 크기에서도 가장자리가 또렷하다.
import * as THREE from 'three';
import type { Cat } from '../data/bottles';
import { C } from '../theme/tokens';
import { CARD } from './cast';
import type { Deck } from './cast';
import { CENTER } from './palate';
import type { Orb } from './palate';
import { glide, GROW, H, MIDDLE, mix, out, PACE, seg, smooth, W } from './timeline';
import type { Timeline } from './timeline';
import { build, tilesAt } from './wall';
import type { Cell } from './wall';

// 띠 하나의 색 — 가장자리에서 안쪽으로: 가장 밝은 테 · 제 색 · 깊은 색 · 밤으로 잠기는 색
export type Tone = readonly [string, string, string, string];
export const TONES: Record<Cat, Tone> = {
  whisky: ['#fff1da', '#ffb052', '#ea5f2a', '#3d1512'],
  beer: ['#fffbe2', '#ffdf6e', '#ef9f1c', '#3f2408'],
  wine: ['#ffe9ef', '#ff8ba6', '#d92a66', '#380c31'],
  sake: ['#ecfbff', '#8adbff', '#2c7fe6', '#0f1c56'],
};
// 향과 맛의 색 — 행성마다 하나씩, 여섯 갈래의 차례(data/myTaste.ts SIDES)로
export const AROMA: readonly Tone[] = [
  ['#fff7da', '#ffd470', '#ea9128', '#432309'], // 단맛
  ['#fbecff', '#d9a8ff', '#8558ea', '#24155a'], // 과일·꽃
  ['#ecfff7', '#8de6c3', '#22a07f', '#0a2e30'], // 산미
  ['#f2f6ff', '#b4c6e8', '#5b77b6', '#182344'], // 스모키·스파이시
  ['#fff0d6', '#f4b063', '#c4592a', '#3a1710'], // 오크·견과
  ['#fff0e2', '#ffa27c', '#ea4c4a', '#3a0f22'], // 바디감
];

// 띠가 말려서 될 행성 — 색이 가까운 것끼리 짝지어, 바뀌는 동안 색이 탁해지지 않게 한다. 짝이 없으면 남은 것 가운데 센 것부터
const KIN: Record<Cat, number[]> = { wine: [5, 1], beer: [0, 4], whisky: [4, 5, 0], sake: [3, 2, 1] };
export function pairs(cats: Cat[], orbs: Orb[]): number[] {
  const free = orbs.map((o) => o.axis), take = (axis: number | undefined) => { if (axis === undefined) return -1; free.splice(free.indexOf(axis), 1); return orbs.findIndex((o) => o.axis === axis); };
  const kin = cats.map((c) => take(KIN[c].find((a) => free.includes(a))));
  return [...kin.map((i) => (i < 0 ? take(free[0]) : i)), ...free.slice().map(take)];
}

const WIDE = 1700, LOW = 1330; // 지평선의 반지름 · 숫자를 세는 동안 지평선의 높이
const SUNK = 1985; // 카드를 보는 동안 지평선이 가라앉아 있는 높이 — 화면 아래 끝에 빛만 남는다
const BELOW = 2080, STEP = 118; // 아직 솟지 않은 띠가 기다리는 화면 아래의 높이와 간격
const SINK = 1300; // 마지막에 지평선과 띠가 화면 아래로 물러나는 거리
export const LABEL = 1770; // 서비스 라벨의 높이 — 처음부터 끝까지 맨 아래에 있다
const SPAN = [0, 330, 520, 660]; // 주종 수에 따라 첫 띠와 마지막 띠 사이의 거리

// 원의 자리 — x: 가운데 · top: 가장 높은 곳(px) · whole: 띠(0)가 행성(1)으로 말린 정도 · axis: 이 행성이 보여 주는 맛의 갈래. 띠는 -1
export interface Arc { x: number; top: number; r: number; deep: number; body: number; glow: number; whole: number; axis: number; from: Tone; to: Tone; k: number }
export interface Look { veil: number; arcs: Arc[]; wave: number } // veil: 밤하늘이 뒤의 장면을 덮은 정도 · wave: 첫 지평선에서 퍼지는 물결의 진행도(0–1)

// 주종마다 띠가 솟는 높이. 띠 사이의 간격이 별의 수에 비례한다
export function crests(counts: number[]): { top: number; deep: number }[] {
  const n = counts.length, span = SPAN[n - 1], base = 0.5 * span / Math.max(1, n - 1), held = counts.slice(0, -1).reduce((a, b) => a + b, 0) || 1;
  let y = 700 + (4 - n) * 36;
  return counts.map((c) => { const gap = n > 1 ? base + (0.5 * span * c) / held : 320, top = y; y += gap; return { top, deep: gap }; });
}

// 지구가 지평선이 되기까지의 원. size: 내려가기 직전 화면에 보이던 지구의 반지름(px)
export function horizon(t: number, T: Timeline, size: number): { top: number; r: number } {
  const k = glide(seg(t, T.dive, T.count)), r = size ** (1 - k) * WIDE ** k; // 다가가는 빠르기가 고르게 느껴지도록 크기는 곱으로 키운다
  return { top: mix(MIDDLE - size, LOW, k ** 0.8), r };
}

const settle = (t: number, a: number, d: number) => { const x = seg(t, a, a + d); return x >= 1 ? 1 : 1 - 2 ** (-9 * x); };
const smoothly = (x: number) => x * x * (3 - 2 * x);

// 지평선의 빛 — 카드가 바뀔 때마다 그 술의 주종 색으로 옮겨 가고, 띠로 갈라질 때는 별이 가장 많은 주종의 색으로 돌아온다
function light(t: number, T: Timeline, top: Cat, shown: Cat[]): Pick<Arc, 'from' | 'to' | 'k'> {
  const tones = [top, ...shown, top], turns = [T.zoom, ...T.turns, T.bands - 0.1].slice(0, shown.length + 1);
  let k = 0; while (k < turns.length && t > turns[k]) k++;
  return { from: TONES[tones[Math.max(0, k - 1)]], to: TONES[tones[k]], k: k ? smooth(seg(t, turns[k - 1], turns[k - 1] + 0.42)) : 0 };
}

// 행성 i 의 가운데 — 무리가 아주 천천히 돈다
export function orbAt(o: Orb, i: number, t: number, T: Timeline): [number, number] {
  const a = 0.055 * (t - T.taste - 1.2), x = o.x - CENTER[0], y = o.y - CENTER[1];
  return [CENTER[0] + x * Math.cos(a) - y * Math.sin(a), CENTER[1] + x * Math.sin(a) + y * Math.cos(a) + 4 * Math.sin(1.4 * t + 1.9 * i)];
}

// 끝의 로고 — 맨 아래 라벨에서 떠오르며 커져 앱 소개의 한가운데로 온다. x, y: 그림의 가운데(px) · mouth: 병의 입구 · k: 진행도
export function logoAt(t: number, T: Timeline) {
  const go = seg(t, T.outro, T.outro + GROW), k = glide(go), size = 58 * (560 / 58) ** (k + 0.02 * Math.sin(Math.PI * seg(go, 0.62, 1))); // 크기는 곱으로 키우고, 끝에서 살짝 넘쳤다가 자리를 잡는다
  const x = mix(419, W / 2, k), y = mix(LABEL - 2, 742, k) - 7 * Math.sin(1.6 * Math.max(0, t - T.outro - GROW)); // 다 커진 뒤에는 천천히 떠 있는다
  return { k, x, y, size, mouth: [x - 0.045 * size, y - 0.34 * size] };
}

// 시각 t 의 도형. cats: 별이 많은 순서의 주종 · shown: 카드의 주종, 보여 주는 순서대로 · orbs: 내 취향을 이루는 행성, 센 것부터
export function lookAt(t: number, T: Timeline, cats: { cat: Cat; count: number }[], shown: Cat[], orbs: Orb[], size: number): Look | null {
  if (t < T.dive || t > T.finale + 0.9) return null;
  const land = T.plan.globe, high = crests(cats.map((c) => c.count)), mixed = T.bands < T.end, sorts = T.taste < T.end ? orbs : [];
  const leave = seg(t, T.finale, T.finale + 0.8) ** 2, stage = T.cast < T.end ? glide(seg(t, T.cast - 0.15, T.cast + 0.5)) : 0;
  const planets = sorts.map((o, i) => { // 마지막에는 저마다 한 점으로 잦아든다
    const [x, y] = orbAt(o, i, t, T), end = smooth(seg(t, T.finale + 0.04 * i, T.finale + 0.55 + 0.04 * i)), r = o.r * (1 - end);
    return { x, top: y - r, r, deep: r, body: 1, glow: 1 - end, whole: 1, axis: o.axis };
  });
  const seats = pairs(cats.map((c) => c.cat), sorts);
  const arcs = Array.from({ length: Math.max(cats.length, sorts.length) }, (_, k): Arc => {
    const own = cats[k], first = k === 0, up = mixed && own ? settle(t, T.bands + 0.07 * k, 0.85) : 0, crest = high[k] ?? { top: 0, deep: 0 };
    const low = !first ? { top: BELOW + STEP * k, r: WIDE } : land ? horizon(t, T, size) : { top: mix(BELOW, LOW, out(seg(t, T.dive + 0.1, T.count + 0.3))), r: WIDE };
    const seen = land && first ? out(seg(t, T.dive + 0.1, T.dive + 0.6)) : 1;
    const band = {
      x: W / 2, top: mix(first ? mix(low.top, SUNK, stage) : low.top, crest.top, up) + 5 * Math.sin(1.5 * t + 0.9 * k) * seg(t, T.count, T.count + 1), r: mix(low.r, 1460, up), deep: mix(STEP * 1.25, crest.deep * 1.05, up),
      body: land && first ? seg(t, T.dive + 0.25, T.dive + 0.65) : 1, glow: seen * (1 + (first ? 0.5 * up : 0)), whole: 0, axis: -1,
    };
    const curl = sorts.length ? glide(seg(t, T.taste - 0.05 + 0.025 * k, T.taste + 0.68 + 0.025 * k)) : 0, orb = planets[seats[k]], tone = own ? TONES[own.cat] : AROMA[orb.axis];
    if (!curl) return { ...band, top: band.top + SINK * leave, glow: band.glow * (1 - leave), ...(first && shown.length ? light(t, T, own.cat, shown) : { from: tone, to: tone, k: 0 }) };
    if (!orb) return { ...band, top: mix(band.top, BELOW + STEP * k, curl), from: tone, to: tone, k: 0 }; // 짝이 없는 띠는 화면 아래로 물러난다
    const r = band.r ** (1 - curl) * orb.r ** curl; // 물러나는 빠르기가 고르게 느껴지도록 크기는 곱으로 줄인다
    return { x: mix(band.x, orb.x, curl), top: mix(band.top, orb.top, curl), r, deep: mix(band.deep, orb.deep, curl), body: orb.body, glow: mix(band.glow, orb.glow, curl), whole: orb.whole * smooth(seg(curl, 0.35, 1)), axis: orb.axis, from: tone, to: AROMA[orb.axis], k: curl };
  });
  return { veil: Math.min(land ? smoothly(seg(t, T.dive + 0.2, T.dive + 0.65)) : seg(t, T.dive, T.dive + 0.5), 1 - smooth(seg(t, T.finale, T.finale + 0.5))), arcs, wave: seg(t, T.count - 0.1, T.count + 1.5) };
}

const MOST = 6; // 한 번에 그리는 원의 최대 수 — 행성 여섯
const SUN = new THREE.Vector3(-0.05, -1, -0.3).normalize(); // 행성을 비추는 빛 — 위쪽 살짝 뒤에서 온다. 그래서 지평선과 같은 모양으로 밝다
const ROUND = 40, PAD = 150; // 카드 모서리의 둥글기 · 빛이 번지는 둘레(px)
const POOL = 30, SHUTTER = 1 / (120 * PACE); // 한 번에 그리는 카드의 최대 수 · 셔터가 열리고 닫히기까지의 반(영상에서 1/60초)
const VERT = `varying vec2 vP; void main() { vP = vec2(position.x * ${W / 2}.0 + ${W / 2}.0, ${H / 2}.0 - position.y * ${H / 2}.0); gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FRAG = `
  varying vec2 vP;
  uniform float uWave, uT; uniform vec4 uArc[${MOST}]; uniform vec3 uLit[${MOST}]; uniform vec3 uInk[${MOST * 4}]; uniform vec3 uNight, uSun; // uArc: 가운데 x, y · 반지름 · 띠의 두께 | uLit: 번지는 빛 · 불투명도 · 행성으로 말린 정도
  void main() {
    vec4 c = vec4(0.0);
    for (int k = 0; k < ${MOST}; k++) {
      vec4 a = uArc[k]; vec3 s = uLit[k]; if (a.z <= 0.0 || s.x + s.y <= 0.0) continue;
      vec2 q = vP - a.xy; float l = length(q), d = a.z - l; // d: 원의 가장자리에서 안쪽으로 잰 거리
      vec3 lit = uInk[k * 4], own = uInk[k * 4 + 1], low = uInk[k * 4 + 2], dim = uInk[k * 4 + 3];
      if (d < 0.5) { // 바깥으로 번지는 빛
        float g = s.x * mix(1.0, smoothstep(-0.35, 0.95, -q.y / max(l, 1.0)), s.z); vec3 e = (own * 0.42 * exp(d / 30.0) + low * 0.3 * exp(d / 120.0)) * g; // 행성은 빛을 받는 위쪽만 번진다
        c.rgb += e; c.a += (1.0 - c.a) * min(1.0, max(e.r, max(e.g, e.b))); // 밝은 카드 위에서 하얗게 타지 않는다
        if (k == 0 && uWave > 0.0 && uWave < 1.0) { float w = (-d - 620.0 * uWave) / (24.0 + 60.0 * uWave); c.rgb += low * 0.5 * exp(-w * w) * (1.0 - uWave) * (1.0 - uWave) * g; }
      }
      float x = max(d, 0.0) / a.w;
      if (s.z > 0.0) { vec2 n = q / a.z; x = mix(x, 0.62 * (1.0 - dot(vec3(n, sqrt(max(0.0, 1.0 - dot(n, n)))), uSun)), s.z); } // 행성은 둥근 겉면이 빛을 받는 만큼
      vec3 b = mix(lit, own, smoothstep(0.0, 0.11, x)); b = mix(b, low, smoothstep(0.07, 0.5, x)); b = mix(b, dim, smoothstep(0.36, 0.95, x)); b = mix(b, mix(uNight, dim, 0.3 * s.z), smoothstep(0.8, 1.7, x));
      float on = clamp(d + 0.5, 0.0, 1.0) * s.y;
      c = vec4(b * on, on) + c * (1.0 - on);
    }
    float bright = max(c.r, max(c.g, c.b)), grain = fract(sin(dot(floor(gl_FragCoord.xy) + floor(uT * 15.0) * 7.31, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    c.rgb += grain * (0.012 + 0.05 * bright) * max(c.a, min(1.0, bright * 8.0)); // 고운 입자 — 어두운 그러데이션이 층져 보이지 않게 한다
    if (c.a <= 0.0 && bright <= 0.002) discard;
    gl_FragColor = c;
  }`;
const CARD_VERT = `
  uniform vec2 uAt; uniform float uSize; varying vec2 vQ;
  void main() { vQ = vec2(position.x * ${CARD.w / 2 + PAD}.0, -position.y * ${CARD.h / 2 + PAD}.0); // 카드 가운데가 원점, 아래쪽이 +
    vec2 p = uAt + vQ * uSize; gl_Position = vec4(p.x / ${W / 2}.0 - 1.0, 1.0 - p.y / ${H / 2}.0, 0.0, 1.0); }`;
const CARD_FRAG = `
  uniform sampler2D map; uniform vec4 uView; uniform vec3 uGround; uniform float uPlate, uDim, uGlow, uFade, uSoft, uVeil, uNear; uniform vec3 uTone[3]; uniform vec2 uMove; varying vec2 vQ;
  float edge(vec2 q) { vec2 d = abs(q) - vec2(${CARD.w / 2 - ROUND}.0, ${CARD.h / 2 - ROUND}.0); return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - ${ROUND}.0; } // 카드 둘레까지의 거리
  vec3 face(vec2 q) {
    vec2 p = q / vec2(${CARD.w}.0, ${CARD.h}.0) + 0.5, uv = uView.xy + p * uView.zw, d = abs(uv - 0.5);
    vec4 s = texture2D(map, uv); vec3 c = mix(uGround, s.rgb + 1.0 - s.a, step(max(d.x, d.y), 0.4985)); // 투명한 곳은 흰 바탕으로 본다
    if (uPlate < 0.5) return c;
    float r = length((p - vec2(0.5, 0.44)) * vec2(0.92, 1.0));
    vec3 g = mix(mix(uTone[0], uTone[1], 0.56 * smoothstep(0.1, 0.72, r)), uTone[2], 0.3 * smoothstep(0.42, 0.95, r)); // 주종의 색 위에 사진을 겹친다 — 흰 바탕만 물든다
    return g * min(vec3(1.0), c / uGround);
  }
  void main() {
    float d = edge(vQ), on = 0.0; vec3 c = vec3(0.0);
    if (dot(uMove, uMove) < 2.0 && uSoft < 0.5) { on = clamp(0.5 - d, 0.0, 1.0); if (on > 0.0) c = face(vQ) * on; }
    else { // 빠르게 움직이는 동안은 지나온 자리를, 눈길을 주지 않는 카드는 둘레를 겹쳐 흐린다
      float jit = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
      for (int i = 0; i < 9; i++) { float f = (float(i) + jit) / 9.0, w = 2.4 * float(i) + 6.28 * jit; vec2 q = vQ + uMove * (f - 0.5) + uSoft * sqrt(f) * vec2(cos(w), sin(w)); float a = clamp(0.5 - edge(q), 0.0, 1.0); if (a > 0.0) c += face(q) * a; on += a; }
      c /= 9.0; on /= 9.0;
    }
    float far = max(d, 0.0), y = ${H}.0 - gl_FragCoord.y, lit = uDim * mix(1.0, smoothstep(350.0, 640.0, y) * (1.0 - smoothstep(mix(1400.0, 1110.0, uNear), mix(1720.0, 1270.0, uNear), y)), uVeil); // 제목과 라벨, 커진 카드의 이름 쪽으로 갈수록 어둠에 잠긴다
    vec3 halo = uTone[2] * 0.2 * exp(-far / 70.0) * uGlow * smoothstep(${PAD}.0, ${PAD - 90}.0, far); // 네온 테두리가 아니라 뒤에서 새어 나오는 빛
    gl_FragColor = vec4(c * lit + halo * (1.0 - on), on + (1.0 - on) * 0.34 * exp(-far / 26.0)) * uFade * min(1.0, 4.0 * lit); // 아래 카드에는 그림자를 드리우고, 아주 어두운 카드는 밤하늘에 녹아든다
  }`;

// 로고 뒤에서 새어 나오는 빛 — 별이 모두 병 속으로 들어온 순간 한 번 밝아졌다가 잦아든다
const HALO_FRAG = `
  varying vec2 vP; uniform float uOn, uFlash; uniform vec3 uAt; // uAt: 로고의 가운데와 크기
  void main() {
    float d = length(vP - uAt.xy) * 560.0 / uAt.z;
    vec3 c = vec3(1.0, 0.76, 0.5) * (0.16 + 0.42 * uFlash) * exp(-d * d / ${2 * 210 * 210}.0) + vec3(0.42, 0.4, 0.86) * (0.2 + 0.25 * uFlash) * exp(-d / 270.0);
    float grain = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    gl_FragColor = vec4(max(vec3(0.0), c + grain * 0.012) * uOn, 0.0);
  }`;

export const display = (hex: string) => new THREE.Color(hex).convertLinearToSRGB(); // 색 변환 없이 그대로 내보낼 값

export class Shapes {
  readonly group = new THREE.Group(); // 밤하늘 → 카드 → 지평선 차례로 겹친다
  private night: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; private arcs: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private tiles: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[]; private halo: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private faces: { map: THREE.DataTexture; view: THREE.Vector4; ground: THREE.Vector3; plate: number; tone: THREE.Color[] }[]; private cells: Cell[]; // 카드마다의 그림 · 벽에 놓인 자리
  private inks = new Map<string, THREE.Color>();
  constructor({ cards, main }: Deck, T: Timeline) {
    const many = <V>(n: number, make: () => V) => Array.from({ length: n }, make), blend = { transparent: true, premultipliedAlpha: true, depthTest: false, depthWrite: false };
    const add = (m: THREE.ShaderMaterial, order: number, nx: number, ny: number) => { // 화면보다 큰 삼각형은 iOS EXGL 이 빠뜨리므로 잘게 나눈다
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, nx, ny), m); mesh.frustumCulled = false; mesh.renderOrder = order; this.group.add(mesh); return mesh;
    };
    this.night = add(new THREE.ShaderMaterial({ uniforms: { uVeil: { value: 0 }, uNight: { value: display(C.night) } }, vertexShader: VERT, fragmentShader: 'uniform float uVeil; uniform vec3 uNight; void main() { gl_FragColor = vec4(uNight * uVeil, uVeil); }', ...blend }), 1, 9, 16);
    this.arcs = add(new THREE.ShaderMaterial({
      uniforms: { uWave: { value: 0 }, uT: { value: 0 }, uNight: { value: display(C.night) }, uSun: { value: SUN }, uArc: { value: many(MOST, () => new THREE.Vector4()) }, uLit: { value: many(MOST, () => new THREE.Vector3()) }, uInk: { value: many(MOST * 4, () => new THREE.Color()) } },
      vertexShader: VERT, fragmentShader: FRAG, ...blend,
    }), 9, 9, 16);
    this.faces = cards.map((c) => {
      const map = new THREE.DataTexture(c.px as Uint8Array<ArrayBuffer>, c.w, c.h, THREE.RGBAFormat); map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.needsUpdate = true; // 벽에서는 작게 보이므로 줄인 그림도 만들어 둔다
      return { map, view: new THREE.Vector4(...c.view), ground: new THREE.Vector3(...c.ground), plate: c.plate ? 1 : 0, tone: TONES[c.cat].slice(0, 3).map((h) => this.ink(h)) };
    });
    this.cells = cards.length ? build(cards.map((c) => c.cat), main, T) : [];
    this.tiles = many(Math.min(POOL, this.cells.length), () => add(new THREE.ShaderMaterial({
      uniforms: {
        map: { value: null }, uAt: { value: new THREE.Vector2() }, uSize: { value: 1 }, uView: { value: null }, uGround: { value: null }, uPlate: { value: 0 }, uTone: { value: this.faces[0].tone },
        uDim: { value: 1 }, uGlow: { value: 1 }, uFade: { value: 1 }, uSoft: { value: 0 }, uVeil: { value: 0 }, uNear: { value: 0 }, uMove: { value: new THREE.Vector2() },
      },
      vertexShader: CARD_VERT, fragmentShader: CARD_FRAG, ...blend,
    }), 7, 4, 5));
    this.halo = add(new THREE.ShaderMaterial({ uniforms: { uOn: { value: 0 }, uFlash: { value: 0 }, uAt: { value: new THREE.Vector3() } }, vertexShader: VERT, fragmentShader: HALO_FRAG, ...blend }), 10, 9, 16);
    this.group.visible = false;
  }

  private ink(hex: string) { let c = this.inks.get(hex); if (!c) this.inks.set(hex, c = display(hex)); return c; }

  // home: 띠 장면이 없을 때(기록이 하나) 카드가 작아지며 돌아갈 별의 자리(px)
  show(look: Look | null, t: number, T: Timeline, home: number[] | null) {
    this.group.visible = !!look || t > T.outro;
    this.halo.visible = t > T.outro; this.night.visible = this.arcs.visible = !!look;
    if (this.halo.visible) {
      const h = this.halo.material.uniforms, logo = logoAt(t, T), full = T.outro + 0.86; // full: 별이 거의 다 들어온 때
      h.uAt.value.set(logo.x, logo.y, logo.size); h.uOn.value = smooth(seg(t, T.outro + 0.3, full)); h.uFlash.value = seg(t, full - 0.24, full) * Math.exp(-3 * Math.max(0, t - full));
    }
    if (!look) { this.tiles.forEach((mesh) => { mesh.visible = false; }); return; }
    const u = this.arcs.material.uniforms;
    this.night.material.uniforms.uVeil.value = look.veil; u.uWave.value = look.wave; u.uT.value = t;
    for (let k = 0; k < MOST; k++) {
      const a = look.arcs[k];
      u.uArc.value[k].set(a?.x ?? 0, a ? a.top + a.r : 0, a?.r ?? 0, a?.deep ?? 1);
      if (!a) continue;
      u.uLit.value[k].set(a.glow, a.body, a.whole);
      for (let i = 0; i < 4; i++) u.uInk.value[k * 4 + i].copy(this.ink(a.from[i])).lerp(this.ink(a.to[i]), a.k);
    }
    const at = (time: number) => (t > T.cast && (T.bands > T.end || t < T.bands + 0.45) && this.cells.length ? tilesAt(time, T, this.cells) : []);
    const now = at(t), [was, will] = [at(t - SHUTTER), at(t + SHUTTER)].map((list) => new Map(list.map((c) => [c.cell, c]))), go = home ? glide(seg(t, T.finale - 0.05, T.finale + 0.65)) : 0;
    this.tiles.forEach((mesh, k) => {
      const c = now[k]; mesh.visible = !!c;
      if (!c) return;
      const u = mesh.material.uniforms, face = this.faces[c.card], a = was.get(c.cell) ?? c, b = will.get(c.cell) ?? c;
      u.map.value = face.map; u.uView.value = face.view; u.uGround.value = face.ground; u.uPlate.value = face.plate; u.uTone.value = face.tone;
      u.uAt.value.set(home ? mix(c.x, home[0], go) : c.x, home ? mix(c.y, home[1], go) : c.y); u.uSize.value = c.size * 0.03 ** go;
      u.uMove.value.set((b.x - a.x) / c.size, (b.y - a.y) / c.size); u.uSoft.value = c.soft;
      u.uDim.value = c.lit; u.uGlow.value = c.glow; u.uVeil.value = c.veil; u.uNear.value = c.near; u.uFade.value = 1 - seg(go, 0.85, 1);
      mesh.renderOrder = c.key < 0 ? 7 : 8;
    });
  }
}
