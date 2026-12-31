// 영상을 그리는 엔진 — WebGL 2 를 바로 부른다. 한 장은 이렇게 쌓인다:
// 사진과 글자가 놓일 자리(mask) → 사진은 비켜 가고 글자 뒤에서는 옅어지는 흑백의 농담(fields.ts) → 여섯 색으로 칠한 바탕 → 사진 · 별 · 카드 · 글자(marks.ts) → 전체에 고운 입자.
// iOS 의 expo-gl 은 화면보다 크거나 화면 끝에 걸친 큰 삼각형을 그리지 않을 때가 있다. 그래서 늘 9×16칸으로 나눈 판으로 그리고, 화면 밖은 미리 잘라 낸다.
import { FIELDS, NOISE } from './fields';
import type { FieldName } from './fields';
import { DROP } from './marks';
import type { Dot, Lights, Mark, Slab, Word } from './marks';
import { CARD, rgb, RING, WHITE } from './palette';
import type { Look } from './palette';
import { H, W } from './time';

export interface Ground { // 바탕 한 겹
  field: FieldName; args: number[]; // 모양과 그 값(fields.ts)
  part?: number; gain?: number; // 장면이 넘어가는 동안 이 바탕이 차지하는 몫(모두 더해 1) · 빛을 더 밝히는 배율
  comets?: { at: Float32Array; body: Float32Array }; homes?: Float32Array; rings?: Float32Array; // comets, globe, taste 가 더 쓰는 값
  soft: number; // 농담을 번지게 하는 정도(px)
  rim?: number; dither?: number; // 가장자리에 고이는 빛 · 색이 바뀌는 곳을 곱게 부수는 정도
  carve?: number; glow?: number; // 둥근 사진과 카드의 자리를 비우는 정도 · 그 둘레로 번지는 빛
}
export interface Picture { look: Look; grounds: Ground[]; marks: Mark[]; foot: number } // 영상의 한 장. foot: 이름표 둘레를 어둡게 하는 정도
export interface Shot { // 표지로 만들 술 사진
  px: Uint8Array; w: number; h: number; // 앞곱 RGBA, 위쪽 행부터
  how: 'cut' | 'plate' | 'fill'; // 배경이 투명한 사진(그림자를 붙인다) · 바탕이 밝고 고른 사진(색 바탕에 곱한다) · 배경까지 찍힌 사진(가득 채운다)
  at: [number, number, number, number]; tilt: number; // 표지의 한 변을 1로 본 사진의 가운데, 폭, 높이 · 기울기
  ground: number[]; // 사진의 바탕색(0–1)
}
export interface Face { marks: Mark[]; dots: [number, number, number][]; links: [number, number, number, number][] } // 카드의 앞면(660×980)에 놓는 글자와 별자리
export type Glyph = (text: string, font: string, size: number, tracking: number, stroke: number, pixels: Uint8Array) => number[]; // modules/bu-video 의 glyph

export const CARD_W = 660, CARD_H = 980; // 카드의 크기
const PAD = 4, FINE = 1.7, THICK = 18, LAYERS = 9; // 카드 그림의 투명한 여백(모서리가 매끄럽게) · 영상보다 곱게 그려 두는 배율 · 두께와 그 겹의 수
const COLS = 9, ROWS = 16, GRID = COLS * ROWS * 6, CELL = 120;
export const MAP = [1024, 512]; // 지구의 땅 그림

const HEAD = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D; out vec4 o; in vec2 v;`;
const FULL = `#version 300 es
in vec2 a; out vec2 v; void main() { v = a; gl_Position = vec4(a * 2. - 1., 0., 1.); }`;
const PLACED = `#version 300 es
in vec2 a; uniform vec2 uO, uX, uY; uniform vec4 uUV, uRoom; out vec2 v, at;
void main() { at = uO + uX * a.x + uY * a.y; v = mix(uUV.xy, uUV.zw, a); vec2 p = (at - uRoom.xy) / uRoom.zw * 2. - 1.; gl_Position = vec4(p.x, -p.y, 0., 1.); }`;
const LIT = `#version 300 es
in vec2 a; in vec4 b, c; out vec2 v; out vec4 tint; flat out int kind; out float white;
void main() { v = b.xy; kind = int(b.z + .5); white = b.w; tint = c; gl_Position = vec4(a.x / ${W}. * 2. - 1., 1. - a.y / ${H}. * 2., 0., 1.); }`;
const TILT = `#version 300 es
in vec2 a; out vec2 v; uniform vec3 uRot; uniform float uZ, uScale, uDown;
void main() {
  v = a * vec2(${CARD_W + 2 * PAD}., ${CARD_H + 2 * PAD}.); vec3 p = vec3((a - .5) * vec2(${CARD_W + 2 * PAD}., ${CARD_H + 2 * PAD}.), uZ); float c, n;
  c = cos(uRot.x); n = sin(uRot.x); p = vec3(p.x, c * p.y - n * p.z, n * p.y + c * p.z); c = cos(uRot.y); n = sin(uRot.y); p = vec3(c * p.x + n * p.z, p.y, -n * p.x + c * p.z); c = cos(uRot.z); n = sin(uRot.z); p = vec3(c * p.x - n * p.y, n * p.x + c * p.y, p.z) * uScale;
  float w = (2600. - p.z) / 2600.; gl_Position = vec4((p.xy + vec2(0., ${H / 2}. - uDown) * w) / vec2(${W}., ${H}.) * 2., 0., w);
}`;
const BOX = 'float box(vec2 d, vec2 b, float r) { vec2 q = abs(d) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }';
const RADIAL = 'float radial(vec2 p, vec2 c0, float r0, vec2 c1, float r1) { vec2 d = c1 - c0, q = p - c0; float a = dot(d, d) - (r1 - r0) * (r1 - r0), b = dot(q, d) + r0 * (r1 - r0); return (b - sqrt(max(b * b - a * (dot(q, q) - r0 * r0), 0.))) / a; }'; // 두 원 사이의 번짐(캔버스의 createRadialGradient 와 같다)

const PROGRAMS: Record<string, [string, string]> = { // 이름: [꼭짓점, 색]
  blur: [FULL, `uniform sampler2D s; uniform vec2 dir; uniform float sig;
    void main() { vec4 c = vec4(0.); float w = 0.; for (int i = -12; i <= 12; i++) { float x = float(i) * sig / 5., g = exp(-x * x / (2. * sig * sig)); c += g * texture(s, v + dir * x); w += g; } o = c / w; }`],
  paint: [FULL, `${NOISE} uniform sampler2D uF, uM, uB; uniform vec3 uC[7]; uniform float uS[7]; uniform float uGlow, uCarve, uDither, uSeed, uRim, uFoot, uT;
    vec3 ramp(float f) { vec3 c = uC[0]; for (int i = 1; i < 7; i++) { float k = clamp((f - uS[i - 1]) / (uS[i] - uS[i - 1]), 0., 1.); c = mix(c, uC[i], mix(k, k * k * (3. - 2. * k), .55)); } return c; }
    void main() {
      float f = texture(uF, v).r, near = texture(uM, v).g; vec4 far = texture(uB, v); vec2 g = floor(v * vec2(${W}., ${H}.)); float n = h1(g + uSeed * 17.) + h1(g + uSeed * 23. + 41.) - 1., m = h1(g + uSeed * 31. + 91.) - .5;
      f = f * (1. - uCarve * smoothstep(.1, .62, near)) * (1. - .88 * far.b) + uGlow * far.r * 1.15; // 글자 뒤에서는 경계가 보이지 않게 100px 넘게 걸쳐 옅어진다
      vec2 p = (v - .5) * vec2(2., 3.5556), e = abs(p) / vec2(1., 1.7778); f += uRim * (pow(max(e.x, e.y), 3.) * .8 + .1 * dot(e, e)) * (.35 + 1.1 * vn(p * .9 + vec2(uT * .18, 2.)));
      vec2 low = (p + vec2(0., 1.56)) / vec2(.68, .27); f *= 1. - uFoot * exp(-dot(low, low));
      vec3 c = ramp(f + n * uDither * smoothstep(.02, .2, f)); o = vec4(c + (n * .7 + m * .3) * .045 * (.55 + .9 * dot(c, vec3(.3, .6, .1))), 1.);
    }`],
  grain: [FULL, `${NOISE} uniform sampler2D s; uniform float uSeed; void main() { vec3 c = texture(s, v).rgb; vec2 g = floor(v * vec2(${W}., ${H}.)); float n = h1(g + uSeed * 13. + 7.) + h1(g + uSeed * 29. + 53.) - 1.; o = vec4(c + .05 * n * min(c, 1. - c), 1.); }`],
  word: [PLACED, 'uniform sampler2D uT; uniform vec4 uInk; void main() { o = uInk * texture(uT, v, -.6).r; }'],
  tile: [PLACED, `in vec2 at; ${BOX} uniform sampler2D uT; uniform vec2 uC, uHalf; uniform float uR, uLine, uUnit, uPhoto; uniform vec4 uInk;
    void main() {
      vec2 d = at - uC; float s = box(d, uHalf, uR); if (uLine > 0.) s = abs(s) - uLine * .5; o = (uPhoto > 0. ? vec4(texture(uT, d / uPhoto + .5, -.5).rgb * uInk.a, uInk.a) : uInk) * clamp(.5 - s * uUnit, 0., 1.);
    }`],
  picture: [PLACED, 'uniform sampler2D uT; uniform float uA; void main() { o = texture(uT, v, -.5) * uA; }'],
  stroke: [PLACED, 'in vec2 at; uniform vec4 uEnds, uInk; uniform float uHalf, uUnit; void main() { vec2 d = uEnds.zw - uEnds.xy, q = at - uEnds.xy; float s = length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)) - uHalf; o = uInk * clamp(.5 - s * uUnit, 0., 1.); }'],
  // 별과 선의 빛 — 우주 화면과 같은 모양. 0: 번지는 빛 · 1: 가운데 별 · 2: 별자리 선
  light: [LIT, `in vec4 tint; flat in int kind; in float white;
    vec3 lin(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); } vec3 srgb(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
    void main() {
      float r = length(v), s = abs(v.y), k = max(1. - r, 0.); vec3 c = mix(tint.rgb, vec3(1.), white);
      if (kind == 0) o = vec4(c * step(r, 1.) * (.8 * exp(-60. * r * r) + .34 * exp(-14. * r * r) + .13 * k * k * k) * tint.a, 0.);
      else if (kind == 1) o = vec4(srgb(mix(lin(tint.rgb), vec3(1.), .2 + .8 * exp(-5. * r * r))) * min(1., 1.5 * exp(-4.2 * r * r)) * (1. - smoothstep(.75, 1., r)) * tint.a, 0.);
      else o = vec4(c * ((1. - smoothstep(.12, .3, s)) * .62 + exp(-s * s * 7.) * .3) * tint.a, 0.);
    }`],
  // 술 사진의 표지 — 밝은 두 색 바탕 위에 병을 놓고, 바탕과 한 장처럼 보이게 고운 입자를 덮는다
  shade: [FULL, 'uniform sampler2D uT; uniform vec4 uAt; uniform float uTilt; void main() { vec2 d = v - uAt.xy; float c = cos(uTilt), n = sin(uTilt); d = vec2(c * d.x + n * d.y, c * d.y - n * d.x) / uAt.zw + .5; vec2 k = step(vec2(0.), d) * step(d, vec2(1.)); o = vec4(texture(uT, d).a * k.x * k.y); }'],
  cover: [FULL, `${NOISE} ${RADIAL} uniform sampler2D uT, uS; uniform vec4 uAt; uniform float uTilt, uGrain, uSize; uniform int uHow; uniform vec3 uG[4], uPlate;
    void main() {
      float k = clamp(radial(v, vec2(.5, .46), 0., vec2(.5), .78), 0., 1.); vec3 c = mix(mix(mix(uG[0], uG[1], min(k / .3, 1.)), uG[2], clamp((k - .3) / .36, 0., 1.)), uG[3], clamp((k - .66) / .34, 0., 1.));
      vec2 d = v - uAt.xy; float a = cos(uTilt), n = sin(uTilt); d = vec2(a * d.x + n * d.y, a * d.y - n * d.x) / uAt.zw + .5; vec2 on = step(vec2(0.), d) * step(d, vec2(1.)); float all = on.x * on.y; vec4 t = texture(uT, d) * all;
      if (uHow == 0) c = mix(c, vec3(.078, .031, .118), .38 * texture(uS, v - vec2(0., .02)).a) * (1. - t.a) + t.rgb;
      else if (uHow == 1) c *= mix(vec3(1.), min(t.rgb / uPlate, 1.), all);
      else c = t.rgb + uPlate * (1. - t.a);
      o = vec4(c + (h1(floor(v * uSize) + 3.) - .5) * uGrain, 1.);
    }`],
  // 카드의 앞면 — 남색 바탕, 오른쪽의 색 띠, 노을이 담긴 동그라미. at: 카드 위의 자리(660×980)
  front: [PLACED, `in vec2 at; ${BOX} ${RADIAL} uniform vec3 uBase[3], uTab[4], uSky[3], uRing;
    float cover(float s) { return clamp(.5 - s * ${FINE}, 0., 1.); }
    void main() {
      vec2 z = vec2(${CARD_W}., ${CARD_H}.); float k = clamp(dot(at, z) / dot(z, z), 0., 1.), y = clamp(at.y / z.y, 0., 1.); vec3 c = mix(mix(uBase[0], uBase[1], min(k * 2., 1.)), uBase[2], max(k * 2. - 1., 0.));
      vec3 tab = mix(mix(mix(uTab[0], uTab[1], min(y / .34, 1.)), uTab[2], clamp((y - .34) / .32, 0., 1.)), uTab[3], clamp((y - .66) / .34, 0., 1.)); c = mix(c, tab, cover(556. + 22. * smoothstep(480., 560., at.y) - at.x));
      vec2 h = vec2(282., 268.); float r = length(at - h), g = clamp(radial(at, h + vec2(-60., 90.), 10., h, 278.2), 0., 1.); c = mix(c, mix(mix(uSky[0], uSky[1], min(g / .42, 1.)), uSky[2], clamp((g - .42) / .58, 0., 1.)), cover(r - 214.));
      c = mix(c, uRing, cover(abs(r - 214.) - 1.5)); c = mix(c, vec3(1.), .34 * cover(box(at - vec2(292., 649.), vec2(248., 1.), 0.)));
      vec2 e = at - z * .5; o = vec4(c, 1.) * cover(box(e, z * .5, e.x < 0. && e.y < 0. ? 210. : 46.));
    }`],
  rear: [PLACED, `in vec2 at; ${BOX} uniform sampler2D uT; uniform vec3 uDisc, uRing;
    float cover(float s) { return clamp(.5 - s * ${FINE}, 0., 1.); }
    void main() { vec2 z = vec2(${CARD_W}., ${CARD_H}.), e = at - z * .5; float r = length(e); vec3 c = texture(uT, vec2(at.x / z.x, 1. - (340. + at.y / z.y * 1604.) / ${H}.)).rgb; c = mix(mix(c, uDisc, cover(r - 214.)), uRing, cover(abs(r - 214.) - 1.5)); o = vec4(c, 1.) * cover(box(e, z * .5, e.x > 0. && e.y < 0. ? 210. : 46.)); }`],
  // 도는 카드 — 얇은 겹을 뒤에서부터 쌓아 두께를 만들고, 맨 앞의 겹에 그림과 지나가는 빛을 얹는다
  slab: [TILT, `uniform sampler2D uT; uniform float uFlip, uSheen, uShade, uLit; uniform vec4 uFlat; vec3 glow(vec3 c) { return mix(c, mix(vec3(.93, .47, .4), vec3(1., .945, .85), uLit), uLit); } // 흰 빛에서 살굿빛으로 식으며 카드가 드러난다
    void main() {
      vec2 z = vec2(${CARD_W + 2 * PAD}., ${CARD_H + 2 * PAD}.), q = v / z, u = (v - ${PAD}.) / vec2(${CARD_W}., ${CARD_H}.); vec4 c = texture(uT, vec2(uFlip > .5 ? 1. - q.x : q.x, q.y), -.4); float alpha = c.a; if (uFlat.a > 0.) { o = vec4(glow(uFlat.rgb), 1.) * uFlat.a * c.a; return; }
      float b = u.x * .8 + u.y * .6 - uSheen; b *= b; c /= max(c.a, 1e-4); o = vec4(glow(min(c.rgb * uShade + vec3(1., .98, .94) * (exp(-b * 30.) + exp(-b * 420.)) * .112, vec3(1.))), 1.) * alpha;
    }`],
  shadow: [FULL, `uniform sampler2D s; uniform vec4 uInk; uniform float uDrop; void main() { o = uInk * texture(s, vec2(v.x, v.y + uDrop / ${H}.)).a; }`],
};
for (const [name, body] of Object.entries(FIELDS)) PROGRAMS[name] = [FULL, `${NOISE} uniform float uA[16], uMuch; ${body} void main() { o = vec4(field((v - .5) * vec2(2., 3.5556)) * uMuch, 0., 0., 0.); }`];

type Four = [number, number, number, number];
interface Target { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number }
interface Program { id: WebGLProgram; at: Map<string, WebGLUniformLocation | null> }
interface Letter { tex: WebGLTexture; w: number; h: number; left: number; base: number; seen: number } // left, base: 그림의 왼쪽 위에서 첫 글자의 밑줄까지 · seen: 마지막으로 쓴 장면
const FRAME: Four = [0, 0, W, H], PAPER: Four = [-PAD, -PAD, CARD_W + 2 * PAD, CARD_H + 2 * PAD]; // 그릴 자리 — 영상 한 장 · 카드 한 면

export class Engine {
  private programs = new Map<string, Program>(); private now!: Program; private unit = 0; private room = FRAME; private lit = true; // lit: 별빛의 꼭짓점을 쓰는 중인지
  private made = new Set<Target>(); private words = new Map<string, Letter>(); private covers = new Map<number, WebGLTexture>(); private map: Target | null = null; private sides: Target[] = []; // sides: 카드의 앞면과 뒷면
  private any: EXT_texture_filter_anisotropic | null; private grid: WebGLBuffer; private stream: WebGLBuffer; private points = new Float32Array(1 << 15); private count = 0; private shown = 0; private ink = new Uint8Array(1300 * 900 * 2);
  private mask: Target; private field: Target; private near: Target; private far: Target; private cast: Target; private spare: Target; private tiny: Target; private pic: Target; private out: Target; private logo: WebGLTexture;
  private gl: WebGL2RenderingContext; private glyph: Glyph;

  constructor(gl: WebGL2RenderingContext, glyph: Glyph, logo: { px: Uint8Array; w: number; h: number }) {
    this.gl = gl; this.glyph = glyph;
    gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float'); this.any = gl.getExtension('EXT_texture_filter_anisotropic');
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // 색은 모두 앞곱이고, 더하는 빛은 알파를 0으로 낸다
    const at: number[] = []; for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) for (const [i, j] of [[0, 0], [1, 0], [0, 1], [0, 1], [1, 0], [1, 1]]) at.push((x + i) / COLS, (y + j) / ROWS);
    this.grid = gl.createBuffer()!; this.stream = gl.createBuffer()!; gl.bindBuffer(gl.ARRAY_BUFFER, this.grid); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(at), gl.STATIC_DRAW); this.mesh(false);
    const half = () => this.make(W / 2, H / 2, true), small = () => this.make(W / 4, H / 4, true);
    this.mask = this.make(W / 2, H / 2); this.field = half(); this.near = half(); this.spare = half(); this.far = small(); this.cast = small(); this.tiny = small(); this.pic = this.make(W, H); this.out = this.make(W, H);
    this.logo = this.image(logo.px, logo.w, logo.h);
  }

  // ── 도구 ──
  private texture(filter: number = this.gl.LINEAR): WebGLTexture {
    const { gl } = this, t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  }
  private image(px: Uint8Array, w: number, h: number): WebGLTexture { // 앞곱 RGBA, 위쪽 행부터. 줄여 그려도 거칠지 않게 작은 그림들도 만들어 둔다
    const { gl } = this, t = this.texture(gl.LINEAR_MIPMAP_LINEAR);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, px.subarray(0, w * h * 4)); gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }
  private make(w: number, h: number, deep = false, filter: number = this.gl.LINEAR): Target { // deep: 농담처럼 완만한 값은 16비트로 담아야 층이 지지 않는다
    const { gl } = this, tex = this.texture(filter), fb = gl.createFramebuffer()!, t = { tex, fb, w, h };
    gl.texImage2D(gl.TEXTURE_2D, 0, deep ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, deep ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`Could not make a ${deep ? '16-bit' : '8-bit'} ${w}×${h} target`);
    this.made.add(t); return t;
  }
  private drop(t: Target, keep = false) { this.gl.deleteFramebuffer(t.fb); if (!keep) this.gl.deleteTexture(t.tex); this.made.delete(t); } // keep: 그림은 남긴다
  private mesh(lit: boolean) {
    if (this.lit === lit) return; const { gl } = this; this.lit = lit;
    gl.bindBuffer(gl.ARRAY_BUFFER, lit ? this.stream : this.grid); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, lit ? 40 : 8, 0);
    for (const i of [1, 2]) if (lit) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 40, 16 * i - 8); } else gl.disableVertexAttribArray(i);
  }
  private use(name: string) {
    const { gl } = this; let p = this.programs.get(name);
    if (!p) {
      const id = gl.createProgram()!, [vert, frag] = PROGRAMS[name];
      for (const [kind, code] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, `${HEAD}\n${frag}`]] as const) {
        const s = gl.createShader(kind)!; gl.shaderSource(s, code); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`${name}: ${gl.getShaderInfoLog(s)}`);
        gl.attachShader(id, s);
      }
      ['a', 'b', 'c'].forEach((a, i) => gl.bindAttribLocation(id, i, a)); gl.linkProgram(id);
      if (!gl.getProgramParameter(id, gl.LINK_STATUS)) throw new Error(`${name}: ${gl.getProgramInfoLog(id)}`);
      this.programs.set(name, p = { id, at: new Map() });
    }
    this.now = p; this.unit = 0; gl.useProgram(p.id);
  }
  private at(name: string) { const { at, id } = this.now; if (!at.has(name)) at.set(name, this.gl.getUniformLocation(id, name)); return at.get(name)!; }
  private set(name: string, x: number, y?: number, z?: number, w?: number) {
    const { gl } = this, l = this.at(name);
    if (y === undefined) gl.uniform1f(l, x); else if (z === undefined) gl.uniform2f(l, x, y); else if (w === undefined) gl.uniform3f(l, x, y, z); else gl.uniform4f(l, x, y, z, w);
  }
  private tint(name: string, color: string, alpha = 1) { const [r, g, b] = rgb(color); this.set(name, r * alpha, g * alpha, b * alpha, alpha); }
  private colors(name: string, list: string[]) { this.gl.uniform3fv(this.at(name), new Float32Array(list.flatMap(rgb))); }
  private tex(name: string, t: WebGLTexture) { const { gl } = this; gl.activeTexture(gl.TEXTURE0 + this.unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(this.at(name), this.unit++); }
  private aim(to: Target, room: Four | null = null, wipe = false) { // room 을 주면 그 자리 위에 겹쳐 그리고, 없으면 한 장을 통째로 채운다
    const { gl } = this; gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb); gl.viewport(0, 0, to.w, to.h); if (room) { this.room = room; gl.enable(gl.BLEND); } else gl.disable(gl.BLEND);
    if (wipe) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  }
  private fill() { this.mesh(false); this.gl.drawArrays(this.gl.TRIANGLES, 0, GRID); }
  // 네모 한 장. o: 왼쪽 위 · x, y: 폭과 높이가 뻗는 쪽. 반듯한 네모는 자리 밖을 잘라 내고 그린다
  private place(ox: number, oy: number, xx: number, xy: number, yx: number, yy: number) {
    const [l, t, w, h] = this.room; let u: Four = [0, 0, 1, 1];
    if (!xy && !yx) {
      const x0 = Math.max(l, ox), y0 = Math.max(t, oy), x1 = Math.min(l + w, ox + xx), y1 = Math.min(t + h, oy + yy); if (x1 <= x0 || y1 <= y0) return;
      u = [(x0 - ox) / xx, (y0 - oy) / yy, (x1 - ox) / xx, (y1 - oy) / yy]; ox = x0; oy = y0; xx = x1 - x0; yy = y1 - y0;
    }
    this.set('uO', ox, oy); this.set('uX', xx, xy); this.set('uY', yx, yy); this.set('uRoom', l, t, w, h); this.set('uUV', ...u); this.fill();
  }
  private blur(from: Pick<Target, 'tex' | 'w' | 'h'>, to: Target, over: Target, sig: number, sigX = sig) { // from 을 번지게 해 to 에 담는다. over: 가로로 번진 것을 잠시 두는 곳
    this.aim(over); this.use('blur'); this.tex('s', from.tex); this.set('dir', 1 / from.w, 0); this.set('sig', sigX); this.fill();
    this.aim(to); this.use('blur'); this.tex('s', over.tex); this.set('dir', 0, 1 / over.h); this.set('sig', sig); this.fill();
  }

  // ── 미리 그려 두는 것들 ──
  private letter(m: Word): Letter {
    const key = [m.text, m.font, m.px, m.tracking].join('\n'), known = this.words.get(key); if (known) { known.seen = this.shown; return known; }
    const { gl } = this, drawn = this.glyph(m.text, m.font, m.px, m.tracking, 0, this.ink), [w, h, left, base] = drawn.length ? drawn : [1, 1, 0, 0]; if (!drawn.length) this.ink.fill(0, 0, 2); // 그림 문자뿐인 이름처럼 글꼴에 모양이 없는 글자는 빈 채로 둔다 — 한 줄 때문에 영상을 통째로 못 만들지 않게
    const tex = this.texture(gl.LINEAR_MIPMAP_LINEAR), made = { tex, w, h, left, base, seen: this.shown }; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, w, h, 0, gl.RG, gl.UNSIGNED_BYTE, this.ink.subarray(0, w * h * 2)); gl.generateMipmap(gl.TEXTURE_2D);
    this.words.set(key, made); return made;
  }
  // 술 사진 한 장을 정사각 표지로. size: 한 변(px) · ground: 바탕의 네 색(palette.ts GROUNDS)
  cover(star: number, { px, w, h, how, at, tilt, ground }: Shot, size: number, back: string[]) {
    const { gl } = this, photo = this.image(px, w, h), to = this.make(size, size, false, gl.LINEAR_MIPMAP_LINEAR), [a, b] = [0, 1].map(() => this.make(128, 128)), spot = () => { this.tex('uT', photo); this.set('uAt', ...at); this.set('uTilt', tilt); };
    if (how === 'cut') { this.aim(a); this.use('shade'); spot(); this.fill(); this.blur(a, a, b, 128 * 0.03); }
    this.aim(to); this.use('cover'); spot(); this.tex('uS', a.tex); gl.uniform1i(this.at('uHow'), ['cut', 'plate', 'fill'].indexOf(how)); this.colors('uG', back); this.set('uPlate', ground[0], ground[1], ground[2]); this.set('uSize', size); this.set('uGrain', (15 / 255) * (size / 720)); this.fill();
    gl.bindTexture(gl.TEXTURE_2D, to.tex); gl.generateMipmap(gl.TEXTURE_2D);
    this.drop(to, true); this.drop(a); this.drop(b); gl.deleteTexture(photo); if (this.covers.has(star)) gl.deleteTexture(this.covers.get(star)!); this.covers.set(star, to.tex);
  }
  // 지구의 땅(첫째 값)과 나라의 뜨거움(둘째 값) — 남쪽 행부터 두 바이트씩. 나라가 켜질 때마다 다시 올린다
  chart(land: Uint8Array) {
    const { gl } = this, [w, h] = MAP, raw = this.texture(), over = this.make(w, h); gl.bindTexture(gl.TEXTURE_2D, raw); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, w, h, 0, gl.RG, gl.UNSIGNED_BYTE, land);
    if (!this.map) { this.map = this.make(w, h); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); }
    this.blur({ tex: raw, w, h }, this.map, over, 1.2); this.drop(over); gl.deleteTexture(raw);
  }
  // 카드의 앞면과 뒷면
  face({ marks, dots, links }: Face, look: Look) {
    const { gl } = this, w = Math.round(PAPER[2] * FINE), h = Math.round(PAPER[3] * FINE); this.sides.forEach((t) => this.drop(t)); this.sides = [0, 1].map(() => this.make(w, h, false, gl.LINEAR_MIPMAP_LINEAR)); const [front, back] = this.sides;
    this.wash(look, [{ field: 'marble', args: [1, 2.2, 0.46, 3, -3], soft: 10 }], [], 0, 3); // 뒷면의 무늬
    this.aim(back, PAPER, true); this.use('rear'); this.tex('uT', this.pic.tex); this.set('uDisc', ...rgb(CARD.rear)); this.set('uRing', ...rgb(RING)); this.place(-PAD, -PAD, PAPER[2], 0, 0, PAPER[3]); this.stamp({ kind: 'logo', x: CARD_W / 2, y: CARD_H / 2 - 4, size: 324, alpha: 1 });
    this.aim(front, PAPER, true); this.use('front'); this.colors('uBase', CARD.base); this.colors('uTab', CARD.tab); this.colors('uSky', CARD.sky); this.set('uRing', ...rgb(RING)); this.place(-PAD, -PAD, PAPER[2], 0, 0, PAPER[3]);
    for (const [x0, y0, x1, y1] of links) { this.use('stroke'); this.set('uEnds', x0, y0, x1, y1); this.set('uHalf', 0.85); this.set('uUnit', FINE); this.tint('uInk', WHITE, 0.62); this.place(Math.min(x0, x1) - 3, Math.min(y0, y1) - 3, Math.abs(x1 - x0) + 6, 0, 0, Math.abs(y1 - y0) + 6); }
    for (const [x, y, r] of dots) this.stamp({ kind: 'shape', x, y, w: 2 * r, h: 2 * r, r, line: 0, color: WHITE, alpha: 1 });
    for (const m of marks) this.stamp(m);
    for (const t of this.sides) { gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.generateMipmap(gl.TEXTURE_2D); if (this.any) gl.texParameterf(gl.TEXTURE_2D, this.any.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
  }

  // ── 한 장 ──
  frame({ look, grounds, marks, foot }: Picture, t: number) {
    this.shown += 1;
    const card = marks.find((m) => m.kind === 'card') as Slab | undefined;
    if (card) { this.aim(this.cast, FRAME, true); this.slab(card, true); this.blur(this.cast, this.cast, this.tiny, 7.5); } // 카드의 그림자
    this.wash(look, grounds, marks, foot, t); this.aim(this.pic, FRAME);
    if (card) { this.use('shadow'); this.tex('s', this.cast.tex); this.tint('uInk', '#080614', 0.5 * (1 - card.lit)); this.set('uDrop', 24); this.fill(); }
    for (const m of marks) this.stamp(m);
    this.aim(this.out); this.use('grain'); this.tex('s', this.pic.tex); this.set('uSeed', Math.floor(t * 15) % 89); this.fill();
  }
  get canvas(): number { return (this.out.fb as unknown as { id: number }).id; } // 다 그린 장면이 놓이는 프레임버퍼 — expo-gl 이 매긴 번호로 bu-video 에 알려 준다
  forget(all = false) { this.words.forEach((x, key) => { if (all || x.seen < this.shown) { this.gl.deleteTexture(x.tex); this.words.delete(key); } }); } // 방금 그린 장면에 없던 글자를 비운다
  dispose() {
    const { gl } = this; this.forget(true); this.made.forEach((t) => this.drop(t)); this.covers.forEach((t) => gl.deleteTexture(t)); gl.deleteTexture(this.logo);
    this.programs.forEach((p) => gl.deleteProgram(p.id)); gl.deleteBuffer(this.grid); gl.deleteBuffer(this.stream);
  }

  // 바탕 — 사진의 자리를 비우고 글자 뒤를 낮춘 농담을 여섯 색으로 칠한다. 장면이 넘어갈 때는 두 바탕의 농담을 더한 다음에 칠해, 앞의 빛이 식으며 다음 빛으로 녹아든다
  private wash(look: Look, grounds: Ground[], marks: Mark[], foot: number, t: number) {
    const { gl } = this, all = (of: (g: Ground) => number) => grounds.reduce((sum, g) => sum + of(g) * (g.part ?? 1), 0); this.aim(this.mask, FRAME, true); for (const m of marks) this.clear(m);
    this.blur(this.mask, this.near, this.spare, 5);
    this.aim(this.far); this.use('blur'); this.tex('s', this.mask.tex); this.set('dir', 2 / W, 0); this.set('sig', 4); this.fill(); this.blur(this.far, this.far, this.tiny, 11);
    this.aim(this.field, FRAME, true);
    for (const g of grounds) {
      const a = new Float32Array(16); a.set(g.args); this.use(g.field); gl.uniform1fv(this.at('uA'), a); this.set('uMuch', (g.part ?? 1) * (g.gain ?? 1));
      if (g.comets) { gl.uniform4fv(this.at('uC'), g.comets.at); gl.uniform2fv(this.at('uD'), g.comets.body); }
      if (g.rings) gl.uniform3fv(this.at('uR'), g.rings);
      if (g.homes && this.map) { gl.uniform4fv(this.at('uP'), g.homes); this.tex('uMap', this.map.tex); }
      this.fill();
    }
    this.blur(this.field, this.field, this.spare, all((g) => g.soft));
    this.aim(this.pic); this.use('paint'); this.tex('uF', this.field.tex); this.tex('uM', this.near.tex); this.tex('uB', this.far.tex); this.colors('uC', look.colors); gl.uniform1fv(this.at('uS'), new Float32Array(look.stops));
    this.set('uGlow', all((g) => g.glow ?? 0)); this.set('uCarve', all((g) => g.carve ?? 0.9)); this.set('uDither', all((g) => g.dither ?? 0.042)); this.set('uRim', all((g) => g.rim ?? 0)); this.set('uFoot', foot * all((g) => (g.field === 'globe' ? 0 : 1))); this.set('uT', t); this.set('uSeed', Math.floor(t * 15) % 97); this.fill();
  }
  // 바탕의 빛이 달라질 자리 — 빨강: 둘레로 빛이 번질 곳, 초록: 비울 곳, 파랑: 글자 뒤라서 낮출 곳
  private clear(m: Mark) {
    if (m.kind === 'word' && m.quiet) { const tall = Math.max(160, m.size * 0.84 + 100); this.tile(m.x + m.wide / 2, m.y - m.size * DROP, m.wide + 100, tall, tall / 2, 0, () => this.set('uInk', 0, 0, m.quiet * m.alpha, 0)); }
    if (m.kind === 'photo' && m.round) { const k = m.alpha ** 4; this.tile(m.x, m.y, m.size, m.size, m.size / 2, 0, () => this.set('uInk', k, k, 0, 0)); } // 흐려지는 사진은 뒤의 빛이 먼저 차올라, 어두워지지 않고 빛으로 바뀐다
    if (m.kind === 'card') this.slab(m, true);
  }
  private stamp(m: Mark) {
    if (m.kind === 'word') { const g = this.letter(m); this.use('word'); this.tex('uT', g.tex); this.tint('uInk', m.color, m.alpha); this.put(m, g); }
    else if (m.kind === 'photo') { const t = this.covers.get(m.star); if (t && m.alpha > 0.003 && m.size > 1) this.tile(m.x, m.y, m.size, m.size, m.round ? m.size / 2 : 0, 0, () => this.set('uInk', 0, 0, 0, m.alpha), t, m.size * (m.zoom ?? 1)); }
    else if (m.kind === 'shape') this.tile(m.x, m.y, m.w, m.h, m.r, m.line, () => this.tint('uInk', m.color, m.alpha));
    else if (m.kind === 'logo') { const r = m.size / 2; this.use('picture'); this.tex('uT', this.logo); this.set('uA', m.alpha); if (m.turn) this.place(m.x + r, m.y - r, 0, m.size, -m.size, 0); else this.place(m.x - r, m.y - r, m.size, 0, 0, m.size); }
    else if (m.kind === 'card') this.slab(m); else this.lights(m);
  }
  private put(m: Word, g: Letter) { const s = m.scale, l = g.left * s, b = g.base * s; if (m.turn) this.place(m.x + b, m.y - l, 0, g.w * s, -g.h * s, 0); else this.place(m.x - l, m.y - b, g.w * s, 0, 0, g.h * s); }
  private tile(x: number, y: number, w: number, h: number, r: number, line: number, ink: () => void, photo?: WebGLTexture, size = 0) { // 모서리가 둥근 네모(동그라미도)를 채우거나 테두리만 두른다. 끝이 매끄럽도록 2px 넓게 잡는다
    this.use('tile'); this.tex('uT', photo ?? this.logo); this.set('uC', x, y); this.set('uHalf', w / 2, h / 2); this.set('uR', r); this.set('uLine', line); this.set('uPhoto', photo ? size : 0); this.set('uUnit', this.room === PAPER ? FINE : 1); ink();
    const out = 2 + line / 2; this.place(x - w / 2 - out, y - h / 2 - out, w + 2 * out, 0, 0, h + 2 * out);
  }
  private slab({ y, turn: [rx, ry, rz], scale, sheen, lit }: Slab, flat = false) {
    const face = Math.cos(ry) * Math.cos(rx) >= 0; if (!this.sides.length) return;
    this.use('slab'); this.tex('uT', this.sides[face ? 0 : 1].tex); this.set('uRot', rx, ry, rz); this.set('uScale', scale); this.set('uDown', y); this.set('uFlip', face ? 0 : 1); this.set('uSheen', sheen); this.set('uLit', flat ? 0 : lit); this.set('uShade', 0.72 + 0.28 * Math.abs(Math.cos(ry * 0.9)));
    for (let i = 0; i <= LAYERS; i++) { // 보는 쪽이 마지막에 오도록 뒤에서부터 겹친다
      const k = i / LAYERS, s = 0.42 + 0.58 * k; this.set('uZ', (face ? k - 0.5 : 0.5 - k) * THICK);
      if (flat) this.set('uFlat', 1, 1, 0, 1); else if (i < LAYERS) this.set('uFlat', CARD.rim[0] * s, CARD.rim[1] * s, CARD.rim[2] * s, 1); else this.set('uFlat', 0, 0, 0, 0);
      this.fill();
    }
  }

  // ── 별빛 ── 한 번에 모아 그린다. 큰 빛은 화면 밖을 잘라 내고 작은 칸으로 나눈다
  private lights({ dots, links }: Lights) {
    this.count = 0; for (const l of links) this.beam(l.x0, l.y0, l.x1, l.y1, 7, [...l.color, l.alpha]);
    for (const kind of [0, 1]) for (const d of dots) this.spot(d, kind ? d.small : d.big, kind, kind ? 0 : d.white);
    if (!this.count) return; const { gl } = this; this.use('light'); this.mesh(true); gl.bufferData(gl.ARRAY_BUFFER, this.points.subarray(0, this.count), gl.DYNAMIC_DRAW); gl.drawArrays(gl.TRIANGLES, 0, this.count / 10);
  }
  private point(x: number, y: number, u: number, v: number, kind: number, white: number, c: number[]) {
    if (this.count + 10 > this.points.length) { const more = new Float32Array(this.points.length * 2); more.set(this.points); this.points = more; }
    const p = this.points; let i = this.count; p[i++] = x; p[i++] = y; p[i++] = u; p[i++] = v; p[i++] = kind; p[i++] = white; p[i++] = c[0]; p[i++] = c[1]; p[i++] = c[2]; p[i++] = c[3]; this.count = i;
  }
  private spot({ x, y, color, alpha }: Dot, r: number, kind: number, white: number) {
    const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r), y0 = Math.max(0, y - r), y1 = Math.min(H, y + r); if (x1 <= x0 || y1 <= y0 || alpha <= 0.002) return;
    const c = [...color, alpha], nx = Math.ceil((x1 - x0) / CELL), ny = Math.ceil((y1 - y0) / CELL), at = (i: number, j: number) => { const px = x0 + ((x1 - x0) * i) / nx, py = y0 + ((y1 - y0) * j) / ny; this.point(px, py, (px - x) / r, (py - y) / r, kind, white, c); };
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { at(i, j); at(i + 1, j); at(i, j + 1); at(i, j + 1); at(i + 1, j); at(i + 1, j + 1); }
  }
  private beam(x0: number, y0: number, x1: number, y1: number, half: number, c: number[]) {
    const dx = x1 - x0, dy = y1 - y0, long = Math.hypot(dx, dy); if (long < 0.5 || c[3] <= 0.002) return;
    let lo = 0, hi = 1; for (const [p, d, max] of [[x0, dx, W], [y0, dy, H]]) { if (Math.abs(d) < 1e-6) { if (p < -half || p > max + half) return; continue; } const a = (-half - p) / d, b = (max + half - p) / d; lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b)); }
    if (lo >= hi) return; const n = Math.ceil(((hi - lo) * long) / CELL), nx = (-dy / long) * half, ny = (dx / long) * half, at = (i: number, s: number) => { const k = lo + ((hi - lo) * i) / n; this.point(x0 + dx * k + nx * s, y0 + dy * k + ny * s, 0, s, 2, 0, c); };
    for (let i = 0; i < n; i++) { at(i, -1); at(i + 1, -1); at(i, 1); at(i, 1); at(i + 1, -1); at(i + 1, 1); }
  }
}
