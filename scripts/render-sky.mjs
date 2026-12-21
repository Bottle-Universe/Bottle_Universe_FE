// 보조 화면 배경(assets/sky.jpg) 생성기 — 우주 탭(UniverseEngine)의 별·은하수·성운과 같은 색에 옅은 별자리를 더한다.
// 실시간 3D 대신 한 장으로 구워 두어 스크롤과 화면 전환에 부담을 주지 않는다. 외부 패키지 없이 Node와 ffmpeg만 쓴다.
//
//   node scripts/render-sky.mjs assets/sky.jpg
import { spawn } from 'node:child_process';

const out = process.argv[2] ?? 'assets/sky.jpg';
const PW = 430, PH = 932, S = 3; // 화면 좌표(pt)로 그리고 3배로 굽는다
const W = PW * S, H = PH * S;
const buf = new Float32Array(W * H * 3); // 선형 광량

let s = 20261221;
const rnd = () => { // mulberry32 — 다시 구워도 같은 하늘
  s = (s + 0x6d2b79f5) >>> 0;
  let t = Math.imul(s ^ (s >>> 15), s | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const lin = (hex) => [1, 3, 5].map((i) => Math.pow(parseInt(hex.slice(i, i + 2), 16) / 255, 2.2));

// 부드러운 잡음 — 구름 가장자리를 흐트러뜨린다
const grid = Float32Array.from({ length: 64 * 64 }, rnd);
const noise = (x, y) => {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const g = (a, b) => grid[(b & 63) * 64 + (a & 63)];
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (g(xi, yi) * (1 - u) + g(xi + 1, yi) * u) * (1 - v) + (g(xi, yi + 1) * (1 - u) + g(xi + 1, yi + 1) * u) * v;
};
const fbm = (x, y) => noise(x, y) * 0.5 + noise(x * 2.1, y * 2.1) * 0.28 + noise(x * 4.3, y * 4.3) * 0.15 + noise(x * 8.7, y * 8.7) * 0.07;

// 가우시안 점 — 좌표·반지름은 pt. 반경 끝에서 정확히 0이 되도록 (1-d)²을 곱해, 감마 보정 뒤 가장자리가 네모나게 보이지 않게 한다
const dot = (x, y, sigma, rgb, k) => {
  const cx = x * S, cy = y * S, sg = sigma * S, r = Math.ceil(sg * 3.2);
  for (let j = Math.max(0, Math.floor(cy - r)); j <= Math.min(H - 1, cy + r); j++) {
    for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(W - 1, cx + r); i++) {
      const q = (i - cx) ** 2 + (j - cy) ** 2, e = q / (r * r);
      if (e >= 1) continue;
      const a = k * Math.exp(-q / (2 * sg * sg)) * (1 - e) ** 2, o = (j * W + i) * 3;
      for (let c = 0; c < 3; c++) buf[o + c] += rgb[c] * a;
    }
  }
};

// ── 은하수: 왼쪽 아래에서 오른쪽 위로 흐르는 띠 (우주 탭 첫 화면과 같은 방향) ──
const DIR = [Math.cos(-1.02), Math.sin(-1.02)], NOR = [-DIR[1], DIR[0]];
const along = (t, d) => [PW / 2 + DIR[0] * t + NOR[0] * d, PH * 0.47 + DIR[1] * t + NOR[1] * d];

// 성운 — 엔진 팔레트(보라·파랑·자홍·청록)를 띠를 따라 천천히 바꾼다
const CLOUDS = [
  [-430, 30, 150, [0.42, 0.3, 0.95], 0.075], [-260, -40, 130, [0.2, 0.36, 0.95], 0.06], [-90, 40, 120, [0.42, 0.3, 0.95], 0.05],
  [70, -30, 120, [0.75, 0.28, 0.66], 0.045], [240, 25, 130, [0.75, 0.28, 0.66], 0.075], [400, -20, 150, [0.42, 0.3, 0.95], 0.07],
  [150, 190, 110, [0.16, 0.62, 0.74], 0.018], [-200, -200, 120, [0.16, 0.62, 0.74], 0.018],
].map(([t, d, r, c, k]) => ({ p: along(t, d), r: r * 1.25, c: c.map((v) => v ** 1.7), k: k * 0.62 })); // 채도를 올려 뿌옇게 뜨지 않게
for (let j = 0; j < H; j++) {
  for (let i = 0; i < W; i++) {
    const x = i / S, y = j / S, o = (j * W + i) * 3;
    const wx = x + (fbm(x / 70, y / 70) - 0.5) * 90, wy = y + (fbm(x / 70 + 20, y / 70 + 9) - 0.5) * 90;
    const wisp = 0.35 + 1.3 * fbm(x / 48 + 5, y / 48 + 31);
    for (const { p, r, c, k } of CLOUDS) {
      const d = ((wx - p[0]) ** 2 + (wy - p[1]) ** 2) / (r * r);
      if (d >= 1) continue;
      const a = k * (1 - d) ** 3 * wisp;
      for (let q = 0; q < 3; q++) buf[o + q] += c[q] * a;
    }
  }
}

// ── 별 ──
const TINTS = [[1, 1, 1], [1, 0.9, 0.78], [1, 0.8, 0.6], [0.68, 0.8, 1], [0.76, 0.7, 1]];
const star = (x, y, sigma, k) => dot(x, y, sigma, TINTS[Math.floor(rnd() * TINTS.length)], k);
for (let i = 0; i < 420; i++) star(rnd() * PW, rnd() * PH, 0.34 + rnd() * 0.16, 0.12 + rnd() ** 2 * 0.6); // 잔별
for (let i = 0; i < 900; i++) { const [x, y] = along((rnd() - 0.5) * 1200, gauss() * 46); star(x, y, 0.28 + rnd() * 0.14, 0.06 + rnd() ** 2 * 0.4); } // 은하수 별 먼지
for (let i = 0; i < 26; i++) { const x = rnd() * PW, y = rnd() * PH; star(x, y, 0.7, 0.7); star(x, y, 2.6, 0.03); } // 밝은 별

// ── 별자리: 실제 별자리 모양을 주종 색으로. 글이 놓이는 왼쪽 위는 비워 둔다 ──
const FIGURES = [
  { hex: '#e9d987', at: [[268, 118], [298, 160], [334, 136], [362, 184], [404, 160]], join: [[0, 1], [1, 2], [2, 3], [3, 4]] }, // 카시오페이아
  { hex: '#86d5e8', at: [[30, 338], [80, 326], [120, 348], [160, 380], [166, 434], [232, 450], [246, 392]], join: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]] }, // 북두칠성
  { hex: '#f2c078', at: [[288, 560], [356, 546], [311, 622], [327, 615], [343, 608], [300, 694], [372, 676], [326, 520]], join: [[7, 0], [7, 1], [0, 2], [1, 4], [2, 3], [3, 4], [2, 5], [4, 6]] }, // 오리온
  { hex: '#e58aa8', at: [[58, 640], [88, 684], [112, 720], [146, 772], [40, 716], [142, 662]], join: [[0, 1], [1, 2], [2, 3], [1, 4], [1, 5]] }, // 백조
];
for (const { hex, at, join } of FIGURES) {
  const rgb = lin(hex);
  for (const [a, b] of join) {
    const [x0, y0] = at[a], [x1, y1] = at[b], len = Math.hypot(x1 - x0, y1 - y0);
    for (let d = 6; d <= len - 6; d += 0.3) { // 별 가까이는 비워 선이 별에 붙지 않게 한다
      const t = d / len;
      dot(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, 0.3, rgb, 0.055);
    }
  }
  at.forEach(([x, y], i) => {
    const big = i % 3 === 0 ? 1.25 : 1;
    dot(x, y, 0.95 * big, [0.5 + rgb[0] / 2, 0.5 + rgb[1] / 2, 0.5 + rgb[2] / 2], 0.9);
    dot(x, y, 4.2 * big, rgb, 0.085);
  });
}

// ── 톤 매핑 — 검은색을 앱 배경(C.night #06070b)에 맞추고, 디더링으로 어두운 그라데이션의 띠를 없앤다 ──
const NIGHT = [6, 7, 11].map((v) => v / 255);
const px = Buffer.alloc(W * H * 3);
for (let o = 0; o < buf.length; o++) {
  const n = NIGHT[o % 3], v = 1 - Math.exp(-buf[o] * 1.25);
  px[o] = Math.max(0, Math.min(255, Math.round((n + (1 - n) * v ** (1 / 2.2)) * 255 + (rnd() - rnd()) * 0.8)));
}
const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-i', '-', '-pix_fmt', 'yuvj444p', '-q:v', '4', out], { stdio: ['pipe', 'inherit', 'inherit'] });
ff.stdin.end(px);
process.exitCode = await new Promise((r) => ff.on('close', r));
