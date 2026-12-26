// 내 우주 영상의 배경 음악을 만든다 → assets/recap/sound.m4a(소리 조각을 이어 붙인 파일) · sound.json(조각마다 [시작, 길이, 세기])
// 앱은 이 조각들을 사용자의 영상에 맞춰 이어 놓고, 술마다의 음을 얹는다(src/recap/score.ts · modules/bu-video).
// 실행: node scripts/film-sound/render.mjs <녹음을 받아 둘 폴더>   (macOS. ffmpeg 가 필요하고, 처음에는 녹음 200MB쯤을 받는다)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { air, arco, bass, cymbal, drum, GLASS, glass, keepIn, kick, low, piano, saws, shaker, sing, swell, tap, toast, upright, vibraphone, warm } from './band.mjs';
import { biquad, both, Bus, convolve, hall, peak, put, rng, SR, wav } from './dsp.mjs';
if (!process.argv[2]) throw new Error('녹음을 받아 둘 폴더를 적어 주세요');
keepIn(process.argv[2]);

// ── 시간 ── 0박은 첫 별이 켜지는 때. 조각마다 가장 흔한 영상(모든 장면이 있고 지구 장면이 7박)에서의 자리에 그린다
const BEAT = 0.72, BORN = 1.74, at = (beat) => BORN + beat * BEAT, FILM = at(45);
const [GROWN, FALL, GLOBE, COUNT, WALL, ZOOM, BANDS, TASTE, FINALE, OUTRO] = [5, 5.5, 8, 12, 15, 19, 25, 27.5, 31, 39], FULL = at(OUTRO) + 1.032; // FULL: 로고가 다 커진 때
const LEAD = 0.1; // 활은 박보다 조금 먼저 긋기 시작한다 — 조각은 박보다 이만큼 앞에서 시작한다
const TAIL = 2.2; // 조각의 끝을 지나서도 울리는 시간

// ── 소리판 ── D: 그대로 · H: 큰 홀로 보내는 소리 · P: 전자음 바탕 · A: 현악 · K: 타악기 · R: 작은 방으로 보내는 소리 · L: 낮은 소리
const [D, H, P, A, K, R, L] = Array.from({ length: 7 }, () => new Bus(FILM + 3)), ALL = [D, H, P, A, K, R, L];
const wet = hall({ low: 2.8, mid: 3.1, high: 1.8, pre: 0.03, seed: 9 }), room = hall({ low: 0.45, mid: 0.6, high: 0.45, pre: 0.007, seed: 33, build: 0.01 });
const near = [[D, 1], [H, 0.34]], far = [[D, 0.42], [H, 0.62]], dry = [[D, 1], [H, 0.14]], pad = [[P, 1], [H, 0.12]], bow = [[A, 1], [H, 0.2]], kit = [[K, 1], [R, 0.4]], sub = [[L, 1]];
const rand = rng(64), hum = () => (rand() - 0.5) * 0.008; // 사람이 치는 것처럼 아주 조금 어긋난다

// ── 화음 ── [밑음, 넓게 벌린 네 음]. 술의 음은 모두 B 장조 5음(B C# D# F# G#)이라 어느 화음과도 어울린다
const CHORDS = { B: [35, [54, 61, 63, 66]], G: [32, [56, 59, 63, 66]], C: [37, [56, 59, 64, 68]], E: [40, [56, 59, 63, 66]], F: [30, [56, 59, 61, 66]], F13: [30, [58, 61, 66, 68]], D: [39, [59, 61, 66, 71]] };
const wash = (a, z, name, g, cut, { attack = 0.05, release = 0.45, up = false } = {}) => { // 넓은 전자음 바탕. cut(박): 밝기
  const t = at(a), d = at(z) - t, v = CHORDS[name][1];
  saws(pad, t, d, up ? [...v, ...v.map((n) => n + 12)] : v, 0.07 * g * (up ? 0.75 : 1), { attack, release, cut: (x) => cut(a + x / BEAT), seed: Math.round(a * 7) + 3, detune: 11 });
  warm(pad, t, d, v[0], 0.075 * g, { attack: attack + 0.05, release }); warm(pad, t, d, v[2], 0.05 * g, { attack: attack + 0.05, release });
};
const deep = (beat, len, midi, g, o) => low(sub, at(beat), len * BEAT - 0.05, midi, 0.085 * g, o), pluck = (beat, len, midi, v) => bass([[L, 0.8], [R, 0.12]], at(beat) + hum() * 0.5, midi, v, len * BEAT - 0.03);
// 장단은 심장처럼 둥글게. 두 번째 박은 천을 덮은 북처럼 작고 부드럽게
const kicks = [], thud = (beat, g) => { kick(sub, at(beat), 0.36 * g, { snap: 30 }); drum(kit, at(beat), 'kick', 1.3 * g, { lp: 1800 }); kicks.push([at(beat), g]); };
const puff = (beat, g) => { drum(kit, at(beat) + 0.003, 'snare', 3 * g, { lp: 2600, pan: -0.05 }); tap(kit, at(beat), 59, 0.34 * g, { dur: 0.05, release: 0.05, dark: 0.7 }); };
const dust = (beat, g) => shaker(kit, at(beat) + (Math.round(beat * 4) % 2 ? 0.014 : 0) + hum() * 0.5, 0.24 * g, { pan: 0.35, lp: 7500 });
const groove = (a, g, full = true) => { for (let q = 0; q < 8; q++) { const x = a + q / 4; if (q === 0) thud(x, g); if (q === 6 && full) thud(x, 0.55 * g); if (q === 4) puff(x, 0.9 * g); dust(x, g * [0.7, 0.35, 1, 0.45][q % 4]); } }; // 두 박
const arp = (a, name) => { const v = CHORDS[name][1]; [0, 2, 3, 1, 2, null, 1, 2].forEach((k, i) => k !== null && tap(near, at(a + i / 4) + hum(), v[k] + 12, 0.22 * [1, 0.55, 0.75, 0.5][i % 4], { pan: Math.sin(i * 1.3) * 0.65, dur: 0.14, release: 0.14 })); };
const boom = (beat, dur, release, fall, decay) => low(sub, at(beat), dur, 28, 0.2, { attack: 0.006, release, fall, decay, edge: 0.7 }); // 장면이 열릴 때의 낮은 울림

// ── 조각 ── [이름, 시작 박, 끝 박, 그리기]
const PARTS = [
  // 제목 → 첫 별 → 별자리. 깊고 넓은 바탕에서 시작해 유리구슬이 번질 자리를 연다
  ['open', -BORN / BEAT, FALL, () => {
    saws(pad, 0.05, at(2) - 0.05, [47, 54, 61, 66], 0.052, { attack: 1.5, release: 0.6, cut: (x) => 300 + 330 * x, seed: 1, detune: 12 }); warm(pad, 0.05, at(2), 47, 0.05, { attack: 1.2, release: 0.8 }); low(sub, 0.15, at(2) - 0.3, 35, 0.045, { attack: 1.2, release: 0.5, edge: 0.7 });
    tap(far, at(0) + 0.012, 83, 0.46, { ring: 0.6, long: 4 });
    wash(2, 3.5, 'G', 0.8, (x) => 520 + 420 * (x - 2), { attack: 0.35 }); wash(3.5, FALL, 'E', 1, (x) => 1150 + 750 * (x - 3.5), { attack: 0.2 }); deep(2, 1.5, 32, 0.6, { attack: 0.2 }); deep(3.5, 2, 28, 0.75, { attack: 0.1 });
    for (let x = 3.5; x < FALL; x += 0.25) dust(x, 0.15 + 0.5 * ((x - 3.5) / 2) ** 1.5);
    [66, 71, 75, 78, 83].forEach((n, i) => tap(near, at(GROWN) + i * 0.055, n, 0.32 + 0.03 * i, { pan: i * 0.25 - 0.5, ring: 0.25 }));
  }],
  // 별들이 떨어진다. 잔이 높은 음에서 낮은 음으로 쓸려 내려간다
  ['fall', FALL, GLOBE, () => {
    wash(FALL, GLOBE - 0.15, 'F', 0.6, (x) => 1500 - 380 * (x - FALL), { attack: 0.2, release: 0.1 });
    [95, 92, 90, 87, 85, 83, 80, 78, 75, 73, 71, 68, 66, 63, 61].forEach((n, i, l) => { const u = i / (l.length - 1); tap(far, at(FALL) + 0.12 + 1.5 * u ** 0.82, n, 0.28 + 0.18 * u, { pan: Math.sin(i * 1.7) * 0.7, dur: 0.6 }); });
    air([[D, 1], [H, 0.4]], at(FALL) - 0.1, at(GLOBE) - at(FALL) + 0.3, (u) => [2600 * 0.1 ** u, Math.sin(Math.PI * Math.min(1, u * 1.02)) ** 1.7], 0.05, 0.9); cymbal(near, at(GLOBE), 1.2, 0.3, { hp: 1800, lp: 5500 });
    boom(GLOBE, 0.5, 1.5, 14, 0.8); // 첫 별이 고향에 닿는 순간. 지구 조각은 되풀이되므로 여기에 담는다
  }],
  // 지구. 낮은 현이 들어오며 크기가 느껴진다. 고향이 많으면 두 조각을 번갈아 잇는다
  ['globe1', GLOBE, GLOBE + 2, () => {
    wash(GLOBE, GLOBE + 2, 'E', 1.1, () => 1700); deep(GLOBE, 1.9, 28, 1); pluck(GLOBE + 1.5, 0.4, 35, 0.6); groove(GLOBE, 0.8, false); arp(GLOBE, 'E');
    for (const [n, who] of [[40, 'cello'], [47, 'cello'], [56, 'viola']]) arco(bow, at(GLOBE) - 0.05, 1.4, n, 0.03, who, { attack: 0.5, release: 0.5 });
  }],
  ['globe2', GLOBE + 2, COUNT, () => {
    wash(GLOBE + 2, COUNT, 'D', 1.05, () => 1800); deep(GLOBE + 2, 1.9, 27, 0.95); pluck(GLOBE + 3.5, 0.4, 32, 0.6); groove(GLOBE + 2, 0.8, false); arp(GLOBE + 2, 'D');
    for (const [n, who] of [[39, 'cello'], [47, 'cello'], [54, 'viola']]) arco(bow, at(GLOBE + 2) - 0.1, 2 * BEAT, n, 0.03, who, { attack: 0.4, release: 0.6 });
  }],
  // 몇 종인지 센다. 연주를 비우고 숫자가 구르는 소리의 자리를 남긴다. 앞의 길이에 따라 세 박이나 두 박
  ...[['count3', COUNT, WALL], ['count2', COUNT, COUNT + 2]].map(([name, a, z]) => [name, a, z, () => {
    wash(a, a + 1.5, 'C', 0.9, () => 1300, { attack: 0.1 }); wash(a + 1.5, z, 'F', 0.95, (x) => 1100 + 900 * (x - a - 1.5), { attack: 0.15, release: 0.12 }); deep(a, 1.45, 37, 0.8); deep(a + 1.5, z - a - 1.6, 30, 0.85);
    const last = at(z) - 0.4044; tap(near, last + 0.02, 83, 0.52, { ring: 0.4, dark: 0.85 }); tap(near, last + 0.03, 78, 0.46, { ring: 0.3 }); // 다 센 때
    air([[D, 1], [H, 0.3]], at(z) - 0.8, 0.78, (u) => [700 * 6 ** u, u ** 2.4], 0.045, 1.3); [0.25, 0.5, 0.75].forEach((q, i) => dust(z - 1 + q, 0.5 + 0.25 * i)); pluck(z - 0.5, 0.4, 31, 0.75);
  }]),
  // 카드의 벽. 유리 조각이 흐르다, 연주가 비면서 한 줄씩 딱 멈춘다
  ['wall', WALL, ZOOM, () => {
    wash(WALL, WALL + 2, 'G', 0.95, () => 1900); wash(WALL + 2, ZOOM - 1, 'E', 0.95, () => 1900, { release: 0.12 }); groove(WALL, 1); thud(WALL + 2, 1); [0.7, 0.35, 1, 0.45].forEach((g, q) => dust(WALL + 2 + q / 4, g));
    deep(WALL, 0.7, 32, 1); pluck(WALL, 0.6, 32, 0.8); pluck(WALL + 0.75, 0.2, 44, 0.55); deep(WALL + 1, 0.9, 32, 0.9); pluck(WALL + 1.5, 0.4, 35, 0.75); deep(WALL + 2, 0.9, 28, 1); pluck(WALL + 2, 0.6, 40, 0.8);
    [3, 3.25, 3.5].forEach((stop, c) => {
      const from = at(WALL) + 0.18, len = at(WALL + stop) - from, step = (790 * 0.47 + 32) / 1000, last = c === 2, t = at(WALL + stop), n = [71, 75, 78][c], pan = [-0.6, 0, 0.6][c];
      const left = (x) => { const u = 1 - x / len; return (len / 1.2) * (0.42 * u + (4.78 * u ** 2.2) / 2.2); }, passes = []; // 멈출 자리까지 남은 거리 — 앱의 wall.ts 와 같은 식이고, 카드 하나가 지나갈 때마다 유리 조각이 스친다
      for (let x = 0, was = Math.floor(left(0) / step); x < len; x += 0.0024) { const k = Math.floor(left(x) / step); if (k < was) passes.push(from + x); was = k; }
      passes.forEach((x, i) => { const u = i / passes.length; tap(dry, x, n + (i % 2 ? 12 : 0), 0.13 + 0.3 * u, { pan: pan * 1.17, dur: 0.09 + 0.09 * u, release: 0.05 }); });
      tap(last ? near : dry, t, n, 0.95, { pan, ring: last ? 0.4 : 0, dur: last ? 3 : 0.12, release: 0.07, dark: 0.8 }); tap(last ? near : dry, t + 0.004, n + 12, 0.56, { pan, dur: last ? 2 : 0.09, release: 0.05 });
      piano(dry, t, n - 12, 0.5, { dur: last ? 0.5 : 0.11, release: 0.07 }); piano(dry, t, [37, 39, 42][c], 0.62, { dur: last ? 0.4 : 0.1, release: 0.05, pan: 0 }); kick(sub, t, 0.26, { base: 50, decay: 0.08 });
    });
  }],
  // 주요 술 셋. 화음이 하나씩 바뀐다. 그 술의 음은 앱이 얹는다
  ...['B', 'G', 'E'].map((name, i) => [`look${i + 1}`, ZOOM + 2 * i, ZOOM + 2 * i + 2, () => {
    const x = ZOOM + 2 * i, r = [35, 32, 28][i];
    wash(x, x + 2, name, 1.12, (y) => 2300 - 350 * (y - x)); groove(x, 1.05); deep(x, 0.7, r, 1.05); deep(x + 1, 0.9, r, 0.9); pluck(x, 0.6, r + (r < 30 ? 12 : 0), 0.75); pluck(x + 0.75, 0.2, r + 12, 0.55); pluck(x + 1.5, 0.45, [37, 30, 30][i], 0.75);
    [r + 12, r + 19].forEach((n, j) => arco(bow, at(x) - 0.04, 1.3, n, 0.024, 'cello', { attack: 0.25, release: 0.4, pan: 0.3 - 0.6 * j }));
  }]),
  // 주종의 띠. 숨을 고른다
  ['bands', BANDS, TASTE, () => {
    wash(BANDS, TASTE, 'F', 1, (y) => 1900 - 420 * (y - BANDS), { release: 0.7 }); thud(BANDS, 0.9); puff(BANDS + 1, 0.6); deep(BANDS, 2.5, 30, 0.95, { release: 0.4 });
    for (let q = 0; q < 8; q++) dust(BANDS + q / 4, [0.6, 0.3, 0.7, 0.3][q % 4] * (1 - q / 10));
  }],
  // 향과 맛의 행성
  ['taste', TASTE, FINALE - 1.5, () => {
    wash(TASTE, FINALE - 1.5, 'C', 0.62, () => 850, { attack: 0.5, release: 0.6 }); deep(TASTE, 2, 37, 0.5, { attack: 0.3, release: 0.4 });
    for (const [n, who] of [[56, 'viola'], [63, 'violin']]) arco(bow, at(TASTE) + 0.2, 1.2, n, 0.02, who, { attack: 0.7, release: 0.6, v: 1 });
  }],
  // 내 우주가 열리기 직전. 멈칫하며 다음을 기다리게 한다
  ['rise', FINALE - 1.5, FINALE, () => {
    const x = FINALE - 1.5; wash(x, FINALE, 'F', 0.72, (y) => 900 + 900 * (y - x), { attack: 0.3, release: 0.08 }); deep(x, 1.4, 30, 0.7, { attack: 0.15 });
    for (const [n, who] of [[54, 'viola'], [59, 'viola'], [61, 'violin'], [66, 'violin']]) arco(bow, at(x), 1.5 * BEAT - 0.12, n, 0.042, who, { attack: 0.95, release: 0.1, v: 1 });
    [66, 68, 71].forEach((n, i) => piano(near, at(FINALE - 0.75 + i * 0.25), n, 0.36 + 0.06 * i, { dur: 1 })); cymbal(near, at(FINALE), 1.5, 0.85, { hp: 1500, lp: 9000 });
  }],
  // 내 우주. 으뜸화음으로 바로 가지 않고 E 에서 활짝 열어, 로고에서야 집(B)에 닿는다. 밑음은 E–F#–D#–G#
  ['finale', FINALE, OUTRO, () => {
    const f = FINALE; boom(f, 0.6, 1.6, 12, 0.9); [1, 0.8, 0.9, 0.85].forEach((g, i) => { thud(f + 2 * i, g); thud(f + 2 * i + 0.5, g * 0.4); }); for (let q = 0; q < 32; q++) dust(f + q / 4, [0.6, 0.25, 0.5, 0.25][q % 4] * (0.5 + 0.5 * (q / 32)));
    ['E', 'F', 'D', 'G'].forEach((c, i) => {
      const x = f + 2 * i, r = [28, 30, 27, 32][i], v = CHORDS[c][1], t = at(x) - 0.08; wash(x, x + 2, c, 1.25, (y) => 2100 + 260 * (y - f), { attack: i ? 0.12 : 0.03, release: 0.6, up: true }); deep(x, 1.95, r, 1.05, { release: 0.2 });
      arco(bow, t, 1.45, r, 0.05, 'contrabass', { attack: 0.2, release: 0.35 }); arco(bow, t, 1.45, r + 12, 0.055, 'cello', { attack: 0.22, release: 0.4 }); arco(bow, t, 1.45, r + 19, 0.045, 'cello', { attack: 0.25, release: 0.4, pan: 0.15 });
      v.slice(0, 3).forEach((n, j) => arco(bow, t, 1.45, n, 0.042 + 0.004 * i, j < 2 ? 'viola' : 'violin', { attack: 0.25, release: 0.45 }));
      [r + 12, v[0], v[2], v[3], v[1] + 12, v[3], v[2], v[1]].forEach((n, j) => piano(near, at(x + j / 4) + hum(), n, (j ? 0.36 : 0.56) + 0.02 * i - (j === 4 && i ? 0.08 : 0), { dur: 1.1 })); // 피아노가 여덟 개로 흐른다
    });
    [71, 73, 75, 78].forEach((n, i) => { // 바이올린이 한 계단씩 오르고, 뒤로 갈수록 한 옥타브 위가 겹친다
      const t = at(f + 2 * i) - 0.1, d = 2 * BEAT; arco(bow, t, d, n, 0.056 + 0.004 * i, 'violin', { attack: 0.3, release: 0.34, lp: 6500, shape: (x) => 0.8 + 0.3 * Math.sin(Math.min(1, x / d) * Math.PI) }); arco(bow, t + 0.012, d, n - 12, 0.04, 'viola', { attack: 0.3, release: 0.4 });
      if (i > 1) arco(bow, t + 0.02, d, n + 12, 0.017 + 0.003 * (i - 2), 'violin', { attack: 0.4, release: 0.35, pan: -0.15, lp: 6000 });
    });
    [[0.25, 90], [0.75, 87], [1.25, 95], [6.25, 92], [6.5, 99], [6.75, 90], [7.25, 94], [7.5, 87]].forEach(([q, n], i) => tap(far, at(f + q), n, 0.16 + 0.05 * rand(), { pan: Math.sin(i * 2.4) * 0.8, dur: 0.4 }));
  }],
  // 로고. 별이 병으로 들어가는 동안 숨을 들이쉬고, 잠깐 비웠다가 건배
  ['logo', OUTRO, 45, () => {
    const o = OUTRO, F = (FULL - BORN) / BEAT; wash(o, o + 0.7, 'C', 0.85, () => 2200, { release: 0.1, up: true }); wash(o + 0.7, F - 0.13, 'F13', 0.85, (x) => 2000 + 1500 * (x - o - 0.7), { release: 0.05, up: true }); deep(o, 0.7, 37, 0.95); deep(o + 0.7, F - o - 0.9, 30, 0.95);
    for (const [n, who] of [[49, 'cello'], [56, 'viola'], [64, 'violin'], [68, 'violin']]) arco(bow, at(o) - 0.08, 0.5, n, 0.036, who, { attack: 0.15, release: 0.15 });
    for (const [n, who] of [[42, 'cello'], [54, 'cello'], [58, 'viola'], [61, 'viola'], [66, 'violin'], [68, 'violin']]) arco(bow, at(o + 0.7) - 0.05, FULL - at(o + 0.7) - 0.09, n, 0.034, who, { attack: 0.14, release: 0.05, lp: 6000 });
    [66, 71, 73, 75, 78, 80, 83, 85, 87, 90, 92].forEach((n, i) => tap(far, at(o) + 0.2 + BEAT * (i / 10) ** 0.75, n, 0.22 + 0.018 * i, { pan: Math.sin(i * 1.7) * (0.8 - 0.07 * i), dur: 0.3 }));
    swell(near, FULL - 0.03, 0.8, 0.3, (to) => [71, 75, 78, 83].forEach((n) => tap(to, 0.01, n, 0.55)), wet);
    toast([[D, 1], [H, 0.24]], FULL, 0.62, 78.1, 82.9); low(sub, FULL, 1.6, 35, 0.12, { attack: 0.01, release: 1.4, edge: 0.7 }); saws(pad, FULL + 0.01, 1.7, [47, 54, 61, 63, 66], 0.075, { attack: 0.02, release: 1.4, cut: (x) => 420 + 2300 * Math.exp(-x * 1.4), seed: 2, detune: 12 });
    [35, 47, 54, 63, 66].forEach((n, i) => piano(near, FULL + 0.012 * i, n, 0.62 - 0.03 * i, { dur: 2.6, release: 0.7 })); for (const [n, who] of [[35, 'contrabass'], [47, 'cello'], [54, 'viola'], [63, 'viola'], [66, 'violin'], [78, 'violin']]) arco(bow, FULL + 0.03, 1.7, n, 0.036, who, { attack: 0.18, release: 1.3, v: 1 });
    [[0.75, 78], [1.25, 83], [1.75, 87]].forEach(([q, n], i) => tap(near, at(F + q), n, 0.46 + 0.05 * i, { ring: 0.5, long: 3, pan: i * 0.25 - 0.25, dark: 0.85 }));
  }],
];

// ── 섞기 ──
const master = (s) => [biquad('hp', 30), biquad('peak', 260, 0.8, -1.5), biquad('hs', 4500, 0.6, 4)].forEach((co) => both(s, co)); // 곡 전체의 음색
const soft = (s, knee, top) => { for (const x of [s.l, s.r]) for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > knee) x[i] = Math.sign(x[i]) * (knee + (top - knee) * Math.tanh((a - knee) / (top - knee))); } }; // 뾰족한 머리만 둥글게
const pieces = []; // [이름, 소리]
function render(name, from, to, draw) {
  ALL.forEach((b) => b.clear()); draw();
  // 큰북이 칠 때마다 바탕이 살짝 숨을 쉰다
  const breath = new Float32Array(P.n).fill(1);
  for (const [t, g] of kicks) { const i0 = Math.round(t * SR), n = Math.round(0.38 * SR); for (let i = 0; i < n && i0 + i < P.n; i++) breath[i0 + i] = Math.min(breath[i0 + i], 1 - 0.45 * Math.min(1, g) * Math.min(1, i / 300) * (1 - i / n) ** 1.6); }
  for (let i = 0; i < P.n; i++) { P.l[i] *= breath[i]; P.r[i] *= breath[i]; }
  const start = Math.max(0, Math.round((at(from) - (from > 0 ? LEAD : 0)) * SR)), long = Math.round((to === 45 ? 0 : TAIL) * SR), end = Math.round(at(to) * SR) + long;
  const [d, h, p, a, k, r, l] = ALL.map((b) => b.slice(start, end));
  both(h, biquad('hp', 210)); both(p, biquad('hp', 85)); both(p, biquad('peak', 420, 0.8, -1.5)); both(a, biquad('hs', 5500, 0.7, -2)); both(k, biquad('hp', 45)); soft(k, 0.0256, 0.0597);
  const rest = new Bus(0).slice(0, 0); rest.n = d.n; rest.l = new Float32Array(d.n); rest.r = new Float32Array(d.n); rest.mix(d, 1.3).mix(k).mix(l, 0.9).mix(convolve(h, wet)).mix(convolve(r, room), 0.55);
  if (name === 'finale') { p.mix(a, 1.15); keep('bloom', p, long); } else rest.mix(p).mix(a, 1.15); // 이름이 뜰 때 바탕과 현악만 한 발 물러나도록 따로 담는다
  keep(name, rest, long);
}
const keep = (name, s, fade = Math.round(0.03 * SR)) => { master(s); for (let i = 0; i < Math.min(fade, s.n); i++) { const g = Math.sin((Math.PI / 2) * Math.min(1, i / fade)) ** 2; s.l[s.n - 1 - i] *= g; s.r[s.n - 1 - i] *= g; } pieces.push([name, s]); };
for (const [, , , draw] of PARTS) draw(); // 큰북이 치는 때를 먼저 모두 모은다
for (const part of PARTS) render(...part);

// ── 술의 음에 쓰는 낱소리 ── 이름 뒤의 숫자는 음(MIDI). 앱에서 높이와 밝기를 바꿔 쓴다
const single = (name, sec, draw, fade) => { const b = new Bus(sec); draw([[b, 1]]); keep(name, b, fade && Math.round(fade * SR)); };
const power = (s) => { let e = 0; for (let i = 0; i < 0.4 * SR; i++) e += s.l[i] ** 2 + s.r[i] ** 2; return e; };
const even = (name, s) => { let sum = 0; for (let take = 1; take <= GLASS[name]; take++) sum += power(glass(name, take).s); return Math.sqrt(sum / GLASS[name] / power(s)); }; // 녹음마다 크기가 많이 다르다 — 그 음의 평균에 맞춰, 두 녹음을 번갈아 써도 고르게 들리게 한다
for (const [name, midi, takes, sec] of [['B4', 71, [4, 5], 1.75], ['C#5', 73, [4, 6], 1.75], ['D#5', 75, [1, 4], 1.75], ['F#5', 78, [3, 6], 1.6], ['G#5', 80, [2, 5], 1.4], ['B5', 83, [5, 6], 1.2], ['C#6', 85, [4, 8], 1.2], ['D#6', 87, [6, 8], 1.2], ['F6', 90, [1, 5], 1.2]])
  takes.forEach((take, i) => single(`glass${midi}${'ab'[i]}`, sec, (to) => { const { s, midi: real } = glass(name, take); put(to, s, 0, { gain: even(name, s), semi: midi - real, dur: sec }); }, 0.3));
for (const [name, midi, sec] of [['C3', 60, 1.6], ['E3', 64, 1.6], ['G3', 67, 1.6], ['B3', 71, 1.8], ['D4', 74, 1.8], ['F4', 77, 1.8], ['A4', 81, 0.8], ['C5', 84, 1.7]]) single(`vibe${midi}`, sec, (to) => { const { s, midi: real } = vibraphone(name); put(to, s, 0, { gain: 1 / peak(s), semi: midi - real, from: 0.004, dur: sec }); }, 0.2);
for (const [name, midi] of [['G3', 55], ['C4', 60], ['G4', 67], ['C5', 72], ['G5', 79], ['C6', 84]]) single(`piano${midi}`, 2.4, (to) => { const { s, midi: real, level } = upright(name); put(to, s, 0, { gain: level, semi: midi - real, dur: 2.4, attack: 0.0015 }); }, 0.6);
for (const midi of [65, 75, 85]) single(`ring${midi}`, 3.4, (to) => sing(to, 0, midi, 1), 0.3);
both(wet, biquad('hp', 210)); pieces.push(['hall', wet]); // 낱소리를 울리는 홀

// ── 한 파일로 ── 조각마다 크기를 고르게 맞춰 담고, 되돌릴 세기를 적어 둔다. 사이에는 빈틈을 두어 압축하며 번진 소리가 섞이지 않게 한다
const GAP = 0.08, table = {}, gapless = []; let now = GAP;
for (const [name, s] of pieces) { const top = peak(s) / 0.9, sec = Math.ceil((s.n / SR) * 1000) / 1000; table[name] = [Number(now.toFixed(3)), sec, Number(top.toPrecision(4))]; gapless.push([Math.round(now * SR), s, 1 / top]); now = Math.ceil((now + sec + GAP) * 1000) / 1000; }
const all = new Bus(now); for (const [from, s, g] of gapless) for (let i = 0; i < s.n; i++) { all.l[from + i] = s.l[i] * g; all.r[from + i] = s.r[i] * g; }
const out = path.join(import.meta.dirname, '../../assets/recap'), tmp = mkdtempSync(path.join(tmpdir(), 'film-sound-')), file = path.join(out, 'sound.m4a');
writeFileSync(path.join(tmp, 'all.wav'), wav(all));
execFileSync('afconvert', [path.join(tmp, 'all.wav'), file, '-f', 'm4af', '-d', 'aac', '-s', '3', '-u', 'vbrq', '75', '-q', '127']); rmSync(tmp, { recursive: true });
writeFileSync(path.join(out, 'sound.json'), `{\n${Object.entries(table).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v).replace(/,/g, ', ')}`).join(',\n')}\n}\n`);
console.log(`${pieces.length}조각, ${now.toFixed(1)}초, ${Math.round(statSync(file).size / 1000)}KB`);
