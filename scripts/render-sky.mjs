// 보조 화면 배경(assets/sky.jpg) 생성기 — 우주 탭의 별자리 화면처럼 어두운 하늘에 작은 별만 드문드문 둔다.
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

// 별 — 번짐 없이 또렷한 작은 점. 좌표·반지름은 pt, 가장자리 1px만 부드럽게 한다
const TINTS = [[1, 1, 1], [1, 0.94, 0.86], [1, 0.86, 0.72], [0.8, 0.88, 1], [0.86, 0.82, 1]]; // UniverseEngine 과 같은 별 색
const star = (x, y, radius, k) => {
  const rgb = TINTS[Math.floor(rnd() * TINTS.length)], cx = x * S, cy = y * S, r = radius * S;
  for (let j = Math.max(0, Math.floor(cy - r - 1)); j <= Math.min(H - 1, cy + r + 1); j++) {
    for (let i = Math.max(0, Math.floor(cx - r - 1)); i <= Math.min(W - 1, cx + r + 1); i++) {
      const a = k * Math.max(0, Math.min(1, r + 0.5 - Math.hypot(i - cx, j - cy))), o = (j * W + i) * 3;
      for (let c = 0; c < 3; c++) buf[o + c] += rgb[c] * a;
    }
  }
};
for (let i = 0; i < 150; i++) star(rnd() * PW, rnd() * PH, 0.4 + rnd() * 0.2, 0.12 + rnd() * 0.5); // 잔별
for (let i = 0; i < 9; i++) star(rnd() * PW, rnd() * PH, 0.85 + rnd() * 0.25, 0.75); // 밝은 별
// 오른쪽 아래 모서리를 스치는 은하수 끝자락 — 별 먼지와 옅은 남색 빛
for (let i = 0; i < 70; i++) { const t = rnd() * 260, d = gauss() * 26; star(PW - 140 + t * 0.62 + d * 0.78, PH + 10 - t * 0.78 + d * 0.62, 0.35 + rnd() * 0.1, 0.08 + rnd() * 0.25); }
const GLOW = { x: PW - 40, y: PH + 10, r: 170, rgb: [0.14, 0.07, 0.95], k: 0.026 };
for (let j = 0; j < H; j++) {
  for (let i = 0; i < W; i++) {
    const d = ((i / S - GLOW.x) ** 2 + (j / S - GLOW.y) ** 2) / (GLOW.r * GLOW.r);
    if (d < 1) for (let c = 0; c < 3; c++) buf[(j * W + i) * 3 + c] += GLOW.rgb[c] * GLOW.k * (1 - d) ** 3;
  }
}

// 톤 매핑 — 검은색을 앱 배경(C.night #06070b)에 맞추고, 디더링으로 어두운 그라데이션의 띠를 없앤다
const NIGHT = [6, 7, 11].map((v) => v / 255);
const px = Buffer.alloc(W * H * 3);
for (let o = 0; o < buf.length; o++) {
  const n = NIGHT[o % 3], v = Math.min(1, buf[o]) ** (1 / 2.2);
  px[o] = Math.max(0, Math.min(255, Math.round((n + (1 - n) * v) * 255 + (v > 0 ? (rnd() - rnd()) * 0.8 : 0))));
}
const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-i', '-', '-pix_fmt', 'yuvj444p', '-q:v', '3', out], { stdio: ['pipe', 'inherit', 'inherit'] });
ff.stdin.end(px);
process.exitCode = await new Promise((r) => ff.on('close', r));
