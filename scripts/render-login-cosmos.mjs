// 로그인 배경 영상(assets/login-cosmos.mp4·jpg) 생성기 — 하늘에서 쏟아진 별빛 줄기가 별의 바다로 퍼진다.
// 모든 점은 한 주기(T초) 안에서 나타나 흐르다 사라지므로 마지막 프레임이 첫 프레임과 정확히 이어진다.
// 외부 패키지 없이 Node와 ffmpeg만 쓴다.
//
//   미리보기:  node scripts/render-login-cosmos.mjs still 4 0.5 /tmp/preview.png
//   공유 이미지의 바다: node scripts/render-login-cosmos.mjs sea /tmp/sea.png && ffmpeg -y -i /tmp/sea.png -q:v 2 assets/recap/sea.jpg
//     쏟아지는 줄기와 잔별 없이 바다와 사람만 남긴 1080×1920 그림. 하늘은 내 별자리가, 바다는 술 이름이 채운다(src/recap/poster.ts)
//   루프 점검: node scripts/render-login-cosmos.mjs stats 0 300 0.25      (프레임별 평균 밝기)
//   전체 렌더: 아래처럼 8조각으로 나눠 무손실 중간본을 만든 뒤 하나로 인코딩한다(약 1~2분).
//     for k in 0 1 2 3 4 5 6 7; do node scripts/render-login-cosmos.mjs frames $((k*38)) $(( k==7 ? 300 : k*38+38 )) 1 \
//       | ffmpeg -v error -y -f rawvideo -pix_fmt rgb24 -s 1080x2340 -r 30 -i - -c:v ffv1 -pix_fmt bgr0 /tmp/seg$k.mkv & done; wait
//     (for k in 0 1 2 3 4 5 6 7; do echo "file '/tmp/seg$k.mkv'"; done) > /tmp/segs.txt
//     ffmpeg -f concat -safe 0 -i /tmp/segs.txt -c copy /tmp/master.mkv
//     ffmpeg -i /tmp/master.mkv -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709:range=tv" \
//       -an -c:v libx264 -preset slower -crf 26 -tune film -profile:v high -level 5.1 \
//       -x264-params colorprim=bt709:transfer=bt709:colormatrix=bt709:keyint=300:min-keyint=300:scenecut=0:ipratio=1.1:pbratio=1.1 \
//       -movflags +faststart assets/login-cosmos.mp4
//     ffmpeg -i /tmp/master.mkv -frames:v 1 -q:v 4 assets/login-cosmos.jpg
//
// 온보딩은 같은 수평선·같은 인물의 정지 화면을 쓴다. SCENE으로 고른다.
//   줄기가 그친 잔잔한 바다:   SCENE=calm  node scripts/render-login-cosmos.mjs still 0 1 /tmp/calm.png
//                              ffmpeg -i /tmp/calm.png -q:v 4 assets/onboarding-sea.jpg
//   바다에 비친 별빛(투명 배경): SCENE=glint node scripts/render-login-cosmos.mjs still 0 1 /tmp/glint-a.png
//                              SCENE=glint node scripts/render-login-cosmos.mjs still 1 1 /tmp/glint-b.png
//     앱이 두 장을 번갈아 밝히며 주종 색으로 물들인다. 화면 가운데(x=540)에서 아래로 뻗은 자리만 잘라 쓴다:
//                              ffmpeg -i /tmp/glint-a.png -vf crop=640:800:220:1340,scale=480:-1 -pred mixed assets/onboarding-glint-a.png
import { spawn } from 'node:child_process';

const [mode, a1, a2, a3, a4] = process.argv.slice(2);
const SEA = mode === 'sea', SCALE = SEA ? 1 : +(mode === 'still' ? a2 : a3) || 0.5;
export const FW = 1080, FH = 2340, T = 10, FPS = 30;
const W = Math.round(FW * SCALE), H = Math.round(FH * SCALE);
const HORIZON = 1345;
const SCENE = process.env.SCENE || 'pour';
const CALM = SCENE !== 'pour';

// ---------- random & noise ----------
function mulberry(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry(20261218);
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const perm = new Uint8Array(512);
{
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
}
const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
function grad(h, x, y) {
  switch (h & 7) {
    case 0: return x + y; case 1: return -x + y; case 2: return x - y; case 3: return -x - y;
    case 4: return x; case 5: return -x; case 6: return y; default: return -y;
  }
}
function noise(x, y) {
  const X = Math.floor(x), Y = Math.floor(y);
  const xf = x - X, yf = y - Y, xi = X & 255, yi = Y & 255;
  const u = fade(xf), v = fade(yf);
  const aa = perm[perm[xi] + yi], ab = perm[perm[xi] + yi + 1], ba = perm[perm[xi + 1] + yi], bb = perm[perm[xi + 1] + yi + 1];
  const x1 = grad(aa, xf, yf) + u * (grad(ba, xf - 1, yf) - grad(aa, xf, yf));
  const x2 = grad(ab, xf, yf - 1) + u * (grad(bb, xf - 1, yf - 1) - grad(ab, xf, yf - 1));
  return x1 + v * (x2 - x1);
}
const fbm = (x, y, o = 3) => { let s = 0, a = 1, n = 0; for (let i = 0; i < o; i++) { s += a * noise(x, y); n += a; x *= 2.03; y *= 2.03; a *= .5; } return s / n; };
const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- buffers ----------
const newBuf = (w = W, h = H) => new Float32Array(w * h * 3);
function splat(buf, x, y, e, r, g, b, radius = 0) {
  e *= SCALE * SCALE; // 미리보기 해상도에서도 같은 밝기
  const px = x * SCALE - .5, py = y * SCALE - .5;
  const rr = radius * SCALE;
  if (rr < .8) {
    const ix = Math.floor(px), iy = Math.floor(py);
    if (ix < -1 || iy < -1 || ix >= W || iy >= H) return;
    const ax = px - ix, ay = py - iy;
    const w00 = (1 - ax) * (1 - ay) * e, w10 = ax * (1 - ay) * e, w01 = (1 - ax) * ay * e, w11 = ax * ay * e;
    if (iy >= 0) {
      if (ix >= 0) { const k = (iy * W + ix) * 3; buf[k] += r * w00; buf[k + 1] += g * w00; buf[k + 2] += b * w00; }
      if (ix + 1 < W) { const k = (iy * W + ix + 1) * 3; buf[k] += r * w10; buf[k + 1] += g * w10; buf[k + 2] += b * w10; }
    }
    if (iy + 1 < H) {
      if (ix >= 0) { const k = ((iy + 1) * W + ix) * 3; buf[k] += r * w01; buf[k + 1] += g * w01; buf[k + 2] += b * w01; }
      if (ix + 1 < W) { const k = ((iy + 1) * W + ix + 1) * 3; buf[k] += r * w11; buf[k + 1] += g * w11; buf[k + 2] += b * w11; }
    }
    return;
  }
  const s = rr * .62, k = Math.ceil(s * 2.4);
  const cx = Math.round(px), cy = Math.round(py);
  let sum = 0;
  for (let j = -k; j <= k; j++) for (let i = -k; i <= k; i++) { const dx = cx + i - px, dy = cy + j - py; sum += Math.exp(-(dx * dx + dy * dy) / (2 * s * s)); }
  for (let j = -k; j <= k; j++) {
    const yy = cy + j; if (yy < 0 || yy >= H) continue;
    for (let i = -k; i <= k; i++) {
      const xx = cx + i; if (xx < 0 || xx >= W) continue;
      const dx = xx - px, dy = yy - py;
      const w = Math.exp(-(dx * dx + dy * dy) / (2 * s * s)) / sum * e;
      const q = (yy * W + xx) * 3; buf[q] += r * w; buf[q + 1] += g * w; buf[q + 2] += b * w;
    }
  }
}
function blur(src, w, h, sigma) {
  const k = Math.ceil(sigma * 3), ker = new Float32Array(2 * k + 1);
  let sum = 0; for (let i = -k; i <= k; i++) { ker[i + k] = Math.exp(-i * i / (2 * sigma * sigma)); sum += ker[i + k]; }
  for (let i = 0; i < ker.length; i++) ker[i] /= sum;
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (let i = -k; i <= k; i++) { const xx = Math.min(w - 1, Math.max(0, x + i)), q = (y * w + xx) * 3, c = ker[i + k]; r += src[q] * c; g += src[q + 1] * c; b += src[q + 2] * c; }
    const q = (y * w + x) * 3; tmp[q] = r; tmp[q + 1] = g; tmp[q + 2] = b;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (let i = -k; i <= k; i++) { const yy = Math.min(h - 1, Math.max(0, y + i)), q = (yy * w + x) * 3, c = ker[i + k]; r += tmp[q] * c; g += tmp[q + 1] * c; b += tmp[q + 2] * c; }
    const q = (y * w + x) * 3; out[q] = r; out[q + 1] = g; out[q + 2] = b;
  }
  return out;
}
const NIGHT = [6 / 255, 7 / 255, 11 / 255];
const D = 4; // 번짐은 1/4 해상도에서 계산
const LW = Math.ceil(W / D), LH = Math.ceil(H / D);
function down(src) {
  const out = new Float32Array(LW * LH * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3, o = ((Math.floor(y / D)) * LW + Math.floor(x / D)) * 3;
    out[o] += src[q] / (D * D); out[o + 1] += src[q + 1] / (D * D); out[o + 2] += src[q + 2] / (D * D);
  }
  return out;
}
function addUp(dst, low, gain) {
  for (let y = 0; y < H; y++) {
    const fy = Math.min(LH - 1.001, Math.max(0, (y + .5) / D - .5)), y0 = Math.floor(fy), ty = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = Math.min(LW - 1.001, Math.max(0, (x + .5) / D - .5)), x0 = Math.floor(fx), tx = fx - x0;
      const a = (y0 * LW + x0) * 3, b = a + 3, c = a + LW * 3, d = c + 3, q = (y * W + x) * 3;
      for (let ch = 0; ch < 3; ch++) {
        const v = (low[a + ch] * (1 - tx) + low[b + ch] * tx) * (1 - ty) + (low[c + ch] * (1 - tx) + low[d + ch] * tx) * ty;
        dst[q + ch] += v * gain;
      }
    }
  }
}

// ---------- palette ----------
const WHITE = [.86, .9, 1], ICE = [.7, .8, 1], AMBER = [1, .66, .32], ROSE = [1, .42, .38], GOLD = [1, .84, .55], TEAL = [.45, .9, .95], VIOLET = [.75, .6, 1];

// ---------- the pour (band) ----------
// 제어점: x, y, 폭, 흐름 속도(px/s), 밝기
const CTRL = [
  [1380, 470, 240, 58, .05],
  [1110, 585, 275, 66, .12],
  [895, 755, 290, 78, .38],
  [755, 950, 270, 92, .76],
  [655, 1120, 225, 108, 1.02],
  [570, 1245, 175, 118, 1.2],
  [478, 1318, 135, 110, 1.35],
  [365, 1356, 112, 94, 1.2],
  [200, 1378, 100, 80, .9],
  [-20, 1398, 110, 66, .5],
  [-460, 1436, 130, 55, .28],
];
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return .5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}
const spine = (() => {
  const raw = [];
  const P = [CTRL[0], ...CTRL, CTRL[CTRL.length - 1]];
  for (let k = 1; k < P.length - 2; k++) {
    for (let i = 0; i < 400; i++) {
      const t = i / 400;
      raw.push([0, 1, 2, 3, 4].map(c => catmull(P[k - 1][c], P[k][c], P[k + 1][c], P[k + 2][c], t)));
    }
  }
  raw.push(CTRL[CTRL.length - 1]);
  // 1px 간격으로 다시 샘플
  const acc = [0];
  for (let i = 1; i < raw.length; i++) acc.push(acc[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]));
  const len = acc[acc.length - 1], n = Math.floor(len);
  const x = new Float32Array(n), y = new Float32Array(n), nx = new Float32Array(n), ny = new Float32Array(n);
  const wd = new Float32Array(n), br = new Float32Array(n), tau = new Float64Array(n);
  let j = 0;
  for (let i = 0; i < n; i++) {
    while (acc[j + 1] < i) j++;
    const f = (i - acc[j]) / Math.max(1e-6, acc[j + 1] - acc[j]);
    const p = raw[j].map((v, c) => v + (raw[j + 1][c] - v) * f);
    x[i] = p[0]; y[i] = p[1]; wd[i] = p[2]; br[i] = p[4];
    tau[i] = i ? tau[i - 1] + 1 / p[3] : 0;
  }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 3), b = Math.min(n - 1, i + 3);
    let tx = x[b] - x[a], ty = y[b] - y[a]; const l = Math.hypot(tx, ty); tx /= l; ty /= l;
    nx[i] = -ty; ny[i] = tx; // 공백(바깥 하늘) 쪽
  }
  return { n, x, y, nx, ny, wd, br, tau };
})();

// 줄 하나 = 단면 위치 o (0: 빛나는 안쪽 가장자리, 클수록 바깥). 위치·밀도·밝기 모두 o에 대해 끊김 없이 이어진다.
function bandLine(o, seed) {
  const { n, x, y, nx, ny, wd } = spine;
  const lx = new Float32Array(n), ly = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const s = i;
    // 굽이는 이웃한 줄끼리 거의 같게 — 줄기 전체가 한 덩어리로 휘고 가닥으로 갈라지지 않는다
    const lat = wd[i] * (.5 - o)
      + wd[i] * .09 * fbm(s / 300, o * 1.3 + 11, 3)
      + (2.5 + wd[i] * .012) * noise(s / 55, o * 38 + seed);
    lx[i] = x[i] + nx[i] * lat; ly[i] = y[i] + ny[i] * lat;
  }
  return { lx, ly };
}
// 단면 밀도 — 안쪽 가장자리에서 가장 짙고, 바깥으로 갈수록 경계 없이 옅어지며 흩어진다.
const density = o => (o < 0 ? Math.exp(-((o / .07) ** 2)) : 1)
  * (.5 * Math.exp(-Math.max(0, o) / .18) + .5 * Math.exp(-((Math.max(0, o) / .7) ** 2)));
function sampleO() {
  for (;;) { const o = -.2 + rnd() * 1.8; if (rnd() < density(o)) return o; }
}
// 안쪽 가장자리만 조금 더 밝게 (밀도와 함께 매끄럽게)
const crest = o => CREST_GAIN * (1 + .6 * Math.exp(-Math.max(0, o) / .08));
const CREST_GAIN = +(process.env.CREST_GAIN || .2);

// ---------- sea ----------
const F = 1000; // 원근 — 수평선 아래 d(px)는 깊이 F/d
function seaY(y0, x) {
  const d = y0 - HORIZON, q = d / F;
  const xw = (x - 540) / (F * q);
  return y0 + d * .13 * fbm(xw * .38 + 3, (1 / q) * .16 + y0 * .0005, 3);
}
const LAND = [478, 1338];
// 줄기가 그친 뒤 — 수평선 쪽에만 옅은 빛이 남고 앞으로 올수록 어두워진다
function calmLight(x, y) {
  const d = y - HORIZON;
  const ripple = .3 + 1.2 * smooth(-.25, .5, fbm(x / 240 + 2, y / 50, 3));
  const middle = .55 + .45 * Math.exp(-(((x - 500) / 460) ** 2));
  return (.12 + .62 * Math.exp(-d / 130)) * middle * ripple * lerp(1, .3, smooth(1500, 2340, y)) * (d < 4 ? smooth(-2, 4, d) : 1);
}
function seaLight(x, y) {
  if (CALM) return calmLight(x, y);
  const d = y - HORIZON;
  const pool = Math.exp(-(((x - LAND[0]) / 330) ** 2 + ((y - LAND[1] - 30) / 170) ** 2))
    + .55 * Math.exp(-(((x - LAND[0] - 10) / (60 + (y - HORIZON) * .22)) ** 2 + ((y - HORIZON) / 560) ** 2));
  const right = Math.exp(-(((x - 930) / 380) ** 2 + ((y - 1380) / 120) ** 2));
  const near = lerp(1, .32, smooth(1500, 2340, y));
  const ripple = .6 + .8 * smooth(-.3, .5, fbm(x / 240 + 2, y / 50, 3));
  return (.05 + 1.7 * pool + .3 * right) * ripple * near * (d < 4 ? smooth(-2, 4, d) : 1);
}
// 착지점 아래로 비치는 금빛 기둥 — 매끄럽게, 결만 살짝
const amberZone = (x, y) => Math.exp(-(((x - LAND[0] - 10) / (120 + (y - HORIZON) * .18)) ** 2)) * smooth(HORIZON, HORIZON + 50, y)
  * lerp(1, .35, smooth(HORIZON, 2000, y)) * (.75 + .25 * smooth(-.3, .3, fbm(x / 90, y / 40, 2)));

// ---------- build scene ----------
const lines = [];      // band lines
const parts = [];      // moving dots: [lineIdx|-1(sea), home tau/x, phase, life(cycles/T), energy, r,g,b, radius, twinkle]
const BAND_LINES = SEA ? 0 : 1500;
for (let j = 0; j < BAND_LINES; j++) {
  const o = sampleO();
  const L = bandLine(o, j * .913);
  lines.push({ ...L, o, c: crest(o) });
}
const seaLines = [];
const SEA_LINES = 560;
for (let j = 0; j < SEA_LINES; j++) {
  const y0 = HORIZON + 3 + 1050 * rnd() ** 2.1;
  seaLines.push(y0);
}
seaLines.sort((a, b) => a - b);

function pickColor(base, amberP, wild = 0) {
  const u = rnd();
  if (u < amberP) return rnd() < .25 ? GOLD : AMBER;
  if (u < amberP + .012) return ROSE;
  if (u < amberP + .012 + wild) return [TEAL, VIOLET, ROSE, GOLD][Math.floor(rnd() * 4)];
  const t = rnd() * .5;
  return [lerp(base[0], 1, t), lerp(base[1], 1, t), lerp(base[2], 1, t)];
}

// band dots
for (let j = 0; j < lines.length; j++) {
  const L = lines[j];
  const count = Math.round(130 * (.7 + .6 * rnd()));
  for (let k = 0; k < count; k++) {
    const home = rnd() * spine.tau[spine.n - 1];
    const life = rnd() < .5 ? 2 : 3; // 주기당 생애 수 — 정수라 반복이 맞는다
    const bright = rnd() < .035;
    const e = (bright ? 4 + 3 * rnd() : .55 + 1.7 * rnd() ** 2.2) * L.c;
    const at = lineAt(L, home);
    const zone = at && L.o < 1.3 ? smooth(.02, .32, fbm(at[0] / 150 + 9, at[1] / 120, 3)) : 0;
    const col = pickColor(L.o < .2 ? WHITE : ICE, .03 + .4 * zone);
    const warm = col === AMBER || col === GOLD;
    parts.push({ kind: 0, j, home, phase: rnd(), life, e: e * (warm ? 2.2 : 1), col, rad: bright || warm ? 1.3 : .75 + .5 * rnd(), tw: rnd() < .2 ? 1 + Math.floor(rnd() * 3) : 0, tp: rnd() });
  }
}
// sea dots
const SEA_SPEED = .055; // 세계 단위/초, 왼쪽으로
for (let j = 0; j < seaLines.length; j++) {
  const y0 = seaLines[j], d = y0 - HORIZON, q = d / F;
  const count = Math.round(lerp(90, 55, smooth(0, 900, d)) * (.7 + .6 * rnd()));
  for (let k = 0; k < count; k++) {
    const x = -80 + rnd() * 1240;
    const life = rnd() < .5 ? 2 : 3;
    const zone = amberZone(x, y0);
    const bright = rnd() < .03 + .04 * zone;
    const col = pickColor(ICE, .04 + .5 * zone * Math.exp(-(((x - LAND[0]) / 420) ** 2)), smooth(1500, 2100, y0) * .1);
    const e = (bright ? 3.5 + 3 * rnd() : .5 + 1.6 * rnd() ** 2.2) * (.6 + .5 * Math.min(1, q * 3));
    parts.push({ kind: 1, j, home: x, phase: rnd(), life, e, col, rad: (bright ? 1.1 : .7) + 1.6 * q, tw: rnd() < .25 ? 1 + Math.floor(rnd() * 3) : 0, tp: rnd() });
  }
}

function lineAt(L, tau) {
  // tau → 줄 위 위치 (분수 인덱스 보간)
  const { tau: TA, n } = spine;
  if (tau <= 0 || tau >= TA[n - 1]) return null;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (TA[m] <= tau) lo = m; else hi = m; }
  const f = (tau - TA[lo]) / (TA[hi] - TA[lo]);
  return [L.lx[lo] + (L.lx[hi] - L.lx[lo]) * f, L.ly[lo] + (L.ly[hi] - L.ly[lo]) * f, lo];
}

// ---------- static layer ----------
function buildStatic() {
  const buf = newBuf();
  // 하늘의 잔별 — 줄기 근처에 많고 공백에는 거의 없다
  for (let i = 0; i < (SEA ? 0 : 26000); i++) {
    const x = rnd() * FW, y = rnd() * HORIZON;
    const voidMask = Math.exp(-(((x - 150) / 360) ** 2 + ((y - 1060) / 300) ** 2));
    const nearBand = Math.exp(-(((x - 900) / 520) ** 2 + ((y - 760) / 520) ** 2));
    const p = (.14 + .8 * nearBand) * (1 - .97 * voidMask) * lerp(.55, 1, smooth(200, 900, y));
    if (rnd() > p) continue;
    const big = rnd() < .012;
    const e = big ? .9 + rnd() : .05 + .4 * rnd() ** 3;
    const c = pickColor(WHITE, .02);
    splat(buf, x, y, e, c[0], c[1], c[2], big ? .9 : 0);
  }
  if (CALM) return calmStatic(buf);
  // 줄기의 가는 흐름선
  const haze = newBuf();
  for (const L of lines) {
    // 바깥쪽 흩어진 별에는 흐름선을 점점 옅게 — 끊지 않고
    const thin = Math.exp(-Math.max(0, L.o - .6) / .5);
    for (let i = 0; i < spine.n; i += 1) {
      const b = spine.br[i] * L.c * thin * (.75 + .5 * smooth(-.35, .45, noise(i / 170 + 3, L.o * 1.6)));
      const e = .0125 * b;
      splat(buf, L.lx[i], L.ly[i], e, .78, .84, 1);
      if (i % 3 === 0) splat(haze, L.lx[i], L.ly[i], e * 3, .8, .86, 1);
    }
  }
  // 바다의 흐름선
  for (const y0 of seaLines) {
    for (let x = -10; x < FW + 10; x += .8) {
      const y = seaY(y0, x);
      const e = .0042 * seaLight(x, y);
      splat(buf, x, y, e, .76, .82, .95);
      if (((x * 10) | 0) % 30 === 0) splat(haze, x, y, e * 3.5, .8, .84, .95);
    }
  }
  // 안쪽 가장자리를 따라 흐르는 빛의 중심선
  const core = newBuf();
  for (const L of lines) {
    const w = Math.exp(-Math.max(0, L.o) / .06);
    if (w < .02) continue;
    for (let i = 0; i < spine.n; i += 2) splat(core, L.lx[i], L.ly[i], .055 * w * spine.br[i] ** 3 * L.c, .86, .9, 1);
  }
  const coreLow = down(core);
  addUp(buf, blur(coreLow, LW, LH, 1.4 * SCALE * 2), .9);
  addUp(buf, blur(coreLow, LW, LH, 5 * SCALE * 2), .7);
  // 줄기가 바다에 닿는 자리의 금빛
  for (let i = 0; i < 900; i++) {
    const x = LAND[0] + gauss() * 150, y = LAND[1] + 8 + gauss() * 34;
    splat(haze, x, y, SEA ? .12 : .2, 1, .66, .34);
  }
  // 은은한 빛무리 — 흐름선을 크게 흐린다
  const low = down(haze);
  addUp(buf, blur(low, LW, LH, 9 * SCALE * 2), .9);
  addUp(buf, blur(low, LW, LH, 30 * SCALE * 2), .8);
  return buf;
}

// 줄기가 그친 하늘과 바다 — 위의 잔별은 그대로 두고(두 화면을 겹쳐 바꿀 때 별이 튀지 않게) 빈 하늘을 더 채운다.
function calmStatic(buf) {
  const r = mulberry(20261225);
  for (let i = 0; i < 9000; i++) {
    const x = r() * FW, y = r() * (HORIZON - 20);
    const u = r(), v = r();
    // 위쪽 끝은 비워 둔다 — 화면이 아래로 미끄러질 때 가장자리가 보이지 않게
    if (u > .3 * smooth(30, 420, y) * smooth(HORIZON - 10, HORIZON - 260, y) + .02 * smooth(30, 420, y)) continue;
    const big = v < .03;
    const e = big ? 1.1 + 1.6 * r() : .06 + .5 * r() ** 3;
    const t = r() * .5;
    splat(buf, x, y, e, lerp(WHITE[0], 1, t), lerp(WHITE[1], 1, t), 1, big ? 1 : 0);
  }
  const haze = newBuf();
  for (const y0 of seaLines) {
    for (let x = -10; x < FW + 10; x += .8) {
      const y = seaY(y0, x);
      const e = .0042 * seaLight(x, y);
      splat(buf, x, y, e, .72, .8, .96);
      if (((x * 10) | 0) % 30 === 0) splat(haze, x, y, e * 3.5, .7, .79, .96);
    }
  }
  addUp(buf, blur(down(haze), LW, LH, 9 * SCALE * 2), .8);
  // 수평선 위로 번지는 옅은 밤빛 — 사람의 윤곽이 여기에 걸린다
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const fx = (x + .5) / SCALE, d = (y + .5) / SCALE - HORIZON;
    const g = (d < 0 ? .017 * Math.exp(d / 120) + .012 * Math.exp(d / 26) : .013 * Math.exp(-d / 60)) * (.45 + .55 * Math.exp(-(((fx - 500) / 420) ** 2)));
    const q = (y * W + x) * 3;
    buf[q] += g * .62; buf[q + 1] += g * .74; buf[q + 2] += g;
  }
  return buf;
}

// 별빛이 물 위에 부서지는 길 — 화면 가운데에서 앞으로 올수록 넓어지고 물결마다 끊어진다. 밝기만 투명도로 내보낸다.
function renderGlint(t) {
  const r = mulberry(77 + Math.round(t * 10));
  const buf = newBuf();
  const light = (x, d) => {
    const wave = smooth(-.16, .46, fbm(x / (56 + d * .16) + t * 3.1, d / (6 + d * .035) + t * 5.7, 2));
    return 1.7 * Math.exp(-(((x - 540) / (26 + d * .24)) ** 2)) * wave * smooth(0, 7, d) * Math.exp(-d / 330) * smooth(780, 560, d);
  };
  for (let i = 0; i < 1500; i++) {
    const y0 = HORIZON + 2 + 780 * r() ** 1.9, half = 60 + (y0 - HORIZON) * .52;
    for (let x = 540 - half; x < 540 + half; x += .8) {
      const y = seaY(y0, x), e = .03 * light(x, y - HORIZON);
      if (e > 1e-5) splat(buf, x, y, e, 1, 1, 1);
    }
  }
  for (let i = 0; i < 5200; i++) {
    const y0 = HORIZON + 3 + 760 * r() ** 1.7, d = y0 - HORIZON;
    const x = 540 + (r() + r() + r() - 1.5) * (60 + d * .5), y = seaY(y0, x);
    const e = (r() < .06 ? 5 : .5 + 1.6 * r() ** 2) * light(x, d);
    if (e > .01) splat(buf, x, y, e, 1, 1, 1, .7 + 1.5 * d / F + r() * .4);
  }
  const low = down(buf);
  addUp(buf, blur(low, LW, LH, 3 * SCALE * 2), .5);
  addUp(buf, blur(low, LW, LH, 14 * SCALE * 2), .6);
  const out = Buffer.alloc(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const a = Math.pow(1 - Math.exp(-buf[i * 3] * 1.25), 1 / 2.2) * 1.06 - .06; // 끝자락은 완전히 투명하게
    out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 255;
    out[i * 4 + 3] = Math.max(0, Math.min(255, Math.round(a * 255)));
  }
  return out;
}

// 사람 실루엣 (화면 공간, 발끝 기준)
const FIG = { x: 448, y: 1372, h: 34 };
function figureMask(x, y) {
  // 머리·몸통·다리를 부드러운 거리장으로
  const s = FIG.h / 34, X = (x - FIG.x) / s, Y = (y - FIG.y) / s;
  const cap = (px, py, ax, ay, bx, by, r) => {
    const pax = px - ax, pay = py - ay, bax = bx - ax, bay = by - ay;
    const h = Math.min(1, Math.max(0, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
    return Math.hypot(pax - bax * h, pay - bay * h) - r;
  };
  let d = Math.hypot(X - .3, Y + 30.5) - 2.7;
  d = Math.min(d, cap(X, Y, .2, -26, .1, -15, 3.1));
  d = Math.min(d, cap(X, Y, -.6, -15, -1.6, -.8, 1.35));
  d = Math.min(d, cap(X, Y, .9, -15, 2.2, -.8, 1.35));
  d = Math.min(d, cap(X, Y, -1.8, -24, -3.2, -16, 1.05));
  d = Math.min(d, cap(X, Y, 2.3, -24, 3.6, -16.5, 1.05));
  return d * s;
}

const WARM = [247 / 255, 238 / 255, 233 / 255]; // 인트로의 글자색
const ramp = (a, b, y) => Math.min(1, Math.max(0, (y - a) / (b - a)));
// 네 갈래 별의 가장자리까지의 거리(안쪽이 음수). 가운데에서 잰 X, Y — 끝이 1, 사이의 오목한 곳이 0.27
function spark(X, Y) {
  const a = Math.max(Math.abs(X), Math.abs(Y)), b = Math.min(Math.abs(X), Math.abs(Y)), k = .27 * Math.SQRT1_2; // 끝 (1, 0) 과 오목한 곳 (k, k) 를 잇는 선
  return ((a - 1) * k + b * (1 - k)) / Math.hypot(k, 1 - k);
}

let STATIC = null;
function renderFrame(t) {
  if (!STATIC) STATIC = buildStatic();
  const buf = Float32Array.from(STATIC);
  const dots = newBuf(), warm = newBuf();
  const SUB = 3, SHUTTER = 1 / 60;
  for (const p of parts) {
    if (CALM && p.kind === 0) continue;
    const col = CALM ? ICE : p.col;
    for (let s = 0; s < SUB; s++) {
      const ts = t - SHUTTER * s / (SUB - 1 || 1);
      const f = ((ts / T * p.life + p.phase) % 1 + 1) % 1;
      const env = smooth(0, .18, f) * smooth(1, .82, f);
      if (env <= 0) continue;
      let e = p.e * env / SUB;
      if (p.tw) e *= .7 + .3 * Math.sin(2 * Math.PI * (ts / T * p.tw * 3 + p.tp));
      const lifeLen = T / p.life;
      let x, y;
      if (p.kind === 0) {
        const L = lines[p.j];
        const pos = lineAt(L, p.home + (f - .5) * lifeLen);
        if (!pos) continue;
        x = pos[0]; y = pos[1];
        e *= spine.br[pos[2]];
      } else {
        const y0 = seaLines[p.j], q = (y0 - HORIZON) / F;
        x = p.home - (f - .5) * lifeLen * SEA_SPEED * F * q;
        y = seaY(y0, x);
        e *= seaLight(x, y);
      }
      splat(dots, x, y, e, col[0], col[1], col[2], p.rad);
      // 금빛 점은 둘레에 주황 빛무리를 남긴다 — 압축 뒤에도 색이 살아남게
      if (col === AMBER || col === GOLD) splat(warm, x, y, e * 2.2, 1, .58, .26);
    }
  }
  for (let i = 0; i < buf.length; i++) buf[i] += dots[i];
  // 움직이는 점의 번짐
  const low = down(dots);
  addUp(buf, blur(low, LW, LH, 2.2 * SCALE * 2), .35);
  addUp(buf, blur(low, LW, LH, 8 * SCALE * 2), .22);
  const warmLow = down(warm);
  addUp(buf, blur(warmLow, LW, LH, 1.6 * SCALE * 2), .7);
  addUp(buf, blur(warmLow, LW, LH, 6 * SCALE * 2), .45);
  const veil = y => 1 - (1 - .84 * ramp(1385, 1575, y)) * (1 - .8 * ramp(1770, 1970, y)); // 공유 이미지에서 이름과 라벨이 놓이는 곳은 어둡게 가라앉힌다
  // 톤 매핑 + 실루엣 + 디더
  const out = Buffer.alloc(W * H * 3);
  const dr = mulberry(Math.floor(t * 1000) + 7);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const q = (y * W + x) * 3;
    let cover = 0;
    const fx = (x + .5) / SCALE, fy = (y + .5) / SCALE;
    if (Math.abs(fx - FIG.x) < 14 && fy > FIG.y - FIG.h - 6 && fy < FIG.y + 14) {
      const d = figureMask(fx, fy);
      cover = smooth(.7 / SCALE, -.7 / SCALE, d);
    }
    // 발밑 그림자 반사
    const refl = Math.abs(fx - FIG.x) < 10 && fy > FIG.y && fy < FIG.y + 12 ? .55 * Math.exp(-(((fx - FIG.x) / 3.2) ** 2)) * (1 - (fy - FIG.y) / 12) : 0;
    for (let c = 0; c < 3; c++) {
      let v = buf[q + c] * (1 - cover) * (1 - refl);
      v = 1 - Math.exp(-v * 1.25);
      // 검은색을 앱 배경(#06070b)에 맞춘다
      v = NIGHT[c] + (1 - NIGHT[c]) * Math.pow(v, 1 / 2.2);
      if (SEA) { // 그대로 압축하면 어두운 하늘에 층이 진다 — 제곱근으로 어두운 쪽을 펴서 저장하고, 앱이 그릴 때 되돌리며 고운 입자를 섞는다(src/recap/scene.ts)
        v += (NIGHT[c] - v) * veil(fy);
        v += (WARM[c] - v) * .92 * smooth(.03, -.03, spark((fx - 540) / 15, (fy - 414) / 15)); // 제목 위의 작은 별
        out[q + c] = Math.round(255 * Math.sqrt(Math.max(0, (v - NIGHT[c]) / (1 - NIGHT[c]))));
        continue;
      }
      v = v * 255 + (dr() - dr()) * .9;
      out[q + c] = Math.max(0, Math.min(255, Math.round(v)));
    }
  }
  return out;
}

if (mode === 'still') {
  const t = +a1;
  const glint = SCENE === 'glint';
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', glint ? 'rgba' : 'rgb24', '-s', `${W}x${H}`, '-i', '-', a3]);
  ff.stdin.end(glint ? renderGlint(t) : renderFrame(t));
  await new Promise(r => ff.on('close', r));
} else if (mode === 'stats') {
  const from = +a1, to = +a2;
  for (let i = from; i < to; i++) {
    const fr = renderFrame(i / FPS); let sum = 0;
    for (let k = 0; k < fr.length; k++) sum += fr[k];
    console.log(i, (sum / fr.length).toFixed(3));
  }
} else if (mode === 'frames') {
  const from = +a1, to = +a2;
  for (let i = from; i < to; i++) {
    const frame = renderFrame(i / FPS);
    if (!process.stdout.write(frame)) await new Promise(r => process.stdout.once('drain', r));
    process.stderr.write(`frame ${i}\n`);
  }
} else if (mode === 'sea') {
  const TOP = 210, HIGH = 1920; // 세로로 더 짧은 공유 이미지에 맞춰 위아래를 잘라 낸다
  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${HIGH}`, '-i', '-', a1]);
  ff.stdin.end(renderFrame(4).subarray(TOP * W * 3, (TOP + HIGH) * W * 3));
  await new Promise(r => ff.on('close', r));
}
