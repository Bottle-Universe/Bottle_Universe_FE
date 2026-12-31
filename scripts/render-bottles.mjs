// 사진이 없는 술에 대신 놓는 주종별 병 그림의 생성기 — assets/bottles 에 병(<주종>.png, 흐린 것은 <주종>-dim.png)과 그 뒤의 은은한 빛(-glow)을 만든다. 크롬과 playwright-core(개발 의존성)만 쓴다.
//
//   node scripts/render-bottles.mjs            assets/bottles 에 쓴다
//   node scripts/render-bottles.mjs /tmp/look  다른 폴더에 써서 먼저 본다
//
// 목록 한 화면에 병이 수십 개씩 놓이는데, SVG 로 그리면 한 병이 열 겹 넘는 뷰가 되어 스크롤이 버벅인다. 그림 파일은 한 겹이고 한 번만 풀면 된다.
// WebP 가 작지만 PNG 로 만든다 — iOS 는 앱에 든 PNG 만 풀어 둔 것을 함께 쓰고, WebP 는 놓일 때마다 화면을 멈추고 새로 푼다.
// 색은 src/theme/tokens.ts 의 CAT_INK 와 C.night 를 따른다(흐린 것은 C.muted). 거기를 고쳤으면 다시 만든다.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const OUT = process.argv[2] ?? 'assets/bottles';
const BOX = [90, 4, 180, 220]; // 그림에 담는 자리(단위 u)
const SHARP = 2.2, SOFT = 0.6; // 1u 를 몇 px 로. 앱에서 가장 크게 놓이는 곳(상세 화면)이 0.69pt/u 라 병은 3배 화면에서도 또렷하고, 빛은 늘려도 매끄러워 작게 담는다
const token = (name) => new RegExp(`\\b${name}: '(#[0-9a-f]{6})'`).exec(readFileSync('src/theme/tokens.ts', 'utf8'))[1];
const night = token('night'), muted = token('muted');
const SHAPE = {
  whisky: 'M-12 23V61Q-12 69 -32 76Q-41 79 -41 91V195Q-41 204 -32 204H32Q41 204 41 195V91Q41 79 32 76Q12 69 12 61V23Z',
  wine: 'M-10 21V71C-10 92 -32 92 -32 115V199Q-32 205 -26 205H26Q32 205 32 199V115C32 92 10 92 10 71V21Z',
  beer: 'M-12 24C-13 108 -36 69 -36 126V196Q-36 205 -25 205H25Q36 205 36 196V126C36 69 13 108 12 24Z',
  sake: 'M-12 24V60C-12 82 -42 86 -39 128L-34 194Q-34 204 -24 204H24Q34 204 34 194L39 128C42 86 12 82 12 60V24Z',
};
const GLASS = [[0, '#090b16', 0.94], [0.08, null, 0.94], [0.17, '#171628', 0.94], [0.73, null, 0.38], [0.94, '#181524', 0.94], [1, '#080b18', 0.94]]; // 색이 null 이면 주종 색

const glow = (tint) => `
  <defs><radialGradient id="aura"><stop offset="0" stop-color="${tint}" stop-opacity="0.35"/><stop offset="1" stop-color="${tint}" stop-opacity="0"/></radialGradient></defs>
  <circle cx="180" cy="120" r="90" fill="url(#aura)"/>`;
const bottle = (tint, shape) => `
  <defs><linearGradient id="glass" x1="0%" x2="100%" y1="0%" y2="0%">${GLASS.map(([at, color, alpha]) => `<stop offset="${at}" stop-color="${color ?? tint}" stop-opacity="${alpha}"/>`).join('')}</linearGradient></defs>
  <g transform="translate(180 0)">
    <path d="${shape}" fill="url(#glass)" stroke="${tint}" stroke-opacity="0.8"/>
    <rect x="-14" y="16" width="28" height="19" rx="3" fill="${night}" stroke="${tint}"/>
    <path d="M-13 29H13 M-13 32H13" stroke="${tint}"/>
    <rect x="-27" y="112" width="54" height="65" rx="4" fill="${night}" stroke="${tint}"/>
    <circle cx="0" cy="141" r="17" fill="none" stroke="${tint}" stroke-opacity="0.48"/>
    <path d="M0 128 Q2 139 13 141 Q2 143 0 154 Q-2 143 -13 141 Q-2 139 0 128 M-13 164H13V165H-13Z" fill="${tint}"/>
  </g>`;

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true }), page = await browser.newPage();
const draw = async (name, inside, scale) => {
  const [w, h] = [BOX[2] * scale, BOX[3] * scale].map(Math.round), svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${BOX.join(' ')}">${inside}</svg>`;
  const url = await page.evaluate(async ({ svg, w, h }) => {
    const img = new Image(); img.src = 'data:image/svg+xml,' + encodeURIComponent(svg); await img.decode();
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; cv.getContext('2d').drawImage(img, 0, 0);
    return cv.toDataURL('image/png');
  }, { svg, w, h });
  const file = join(OUT, `${name}.png`), data = Buffer.from(url.split(',')[1], 'base64');
  writeFileSync(file, data);
  console.log(file, `${w}x${h}`, `${(data.length / 1024).toFixed(1)}KB`);
};
for (const [cat, shape] of Object.entries(SHAPE)) {
  await draw(cat, bottle(token(cat), shape), SHARP);
  await draw(`${cat}-dim`, bottle(muted, shape), SHARP);
  await draw(`${cat}-glow`, glow(token(cat)), SOFT);
}
await draw('dim-glow', glow(muted), SOFT);
await browser.close();
