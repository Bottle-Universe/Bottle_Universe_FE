// 악기 — CC0 로 공개된 녹음이거나 여기서 만들어 내는 소리다. 음은 MIDI 번호(60 = C4), 세기(vel)는 0–1
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { biquad, both, Bus, convolve, decode, hz, midiOf, pitch, put, rng, SR, tone } from './dsp.mjs';

// 녹음은 처음 한 번 받아 두고 쓴다. 모두 CC0 1.0 이고, 받는 판을 커밋으로 고정한다
const REPOS = {
  glass: 'freepats/glass/8b2fd2c0dfc334b6c16eaac418c8e73020be1105',
  vcsl: 'sgossner/VCSL/7f9e4b50cf48d03092cbcb8091c77bc67cd81409',
  vsco: 'sgossner/VSCO-2-CE/52ceb8232052f43e60090dbdccc6eff7d0252ac2',
  bass: 'sfzinstruments/karoryfer.sneakybass/cc1a67e5c913678b85eaad1a3b5cb180d3be3e2d',
  drums: 'sfzinstruments/karoryfer.swirly-drums/c40dafe0011cb2e54c0c220ff0fa308a11fc60f5',
};
let shelf = ''; // 받은 녹음을 두는 폴더
export const keepIn = (folder) => { shelf = folder; };
const kept = new Map(), once = (key, make) => { if (!kept.has(key)) kept.set(key, make()); return kept.get(key); };
// low: 이보다 낮은 잡음을 덜어 낸다(Hz)
const get = (repo, file, low) => once(`${repo}/${file}`, () => {
  const at = path.join(shelf, repo, file);
  if (!existsSync(at)) execFileSync('curl', ['-sSfL', '--create-dirs', '-o', at, `https://raw.githubusercontent.com/${REPOS[repo]}/${file.split('/').map(encodeURIComponent).join('/')}`]);
  return both(decode(at), biquad('hp', low));
});
const exact = (s, near, from) => once(s, () => pitch(s.l, Math.round(from * SR), near, s.l.length - from * SR > 70000 ? 65536 : 32768)); // 녹음의 실제 음
const nearest = (names, up, midi) => names.reduce((a, b) => (Math.abs(midiOf(b) + up - midi) < Math.abs(midiOf(a) + up - midi) ? b : a));
const turns = new Map(), next = (key, n) => { const k = ((turns.get(key) ?? -1) + 1) % n; turns.set(key, k); return k; }; // 같은 음을 되풀이할 때 녹음을 돌려 쓴다

// ── 물 담은 잔을 두드린 소리 ── 여릴수록 어둡게. ring: 뒤에 남는 울음
export const GLASS = { 'B4': 6, 'C#5': 7, 'D#5': 6, 'E5': 9, 'F#5': 8, 'G#5': 9, 'A#5': 7, 'B5': 8, 'C#6': 8, 'D#6': 8, 'F6': 9 }; // 음마다 녹음의 수
export const glass = (name, take) => { const s = get('glass', `samples/${name}_0${take}.flac`, 120); return { s, midi: exact(s, midiOf(name), 0.08) }; };
export function tap(to, t, midi, vel, { pan = 0, dur = 9, ring = 0, long = 3, dark = 1, hp = 0, release = 0.08 } = {}) {
  const down = midi < 69.5 ? -12 : midi > 91 ? 12 : 0, name = nearest(Object.keys(GLASS), down, midi), { s, midi: real } = glass(name, next(name, GLASS[name]) + 1), g = 0.5 * vel ** 1.3; // 녹음에 없는 높이는 한 옥타브 옮긴다
  put(to, s, t, { gain: g, pan, semi: midi - real, dur, release, lp: Math.min(18000, dark * (2200 + 15000 * vel ** 1.3) * (down < 0 ? 0.6 : 1)), hp });
  if (ring) sing(to, t + 0.004, midi, g * ring, { pan, long });
}
// 잔이 오래 우는 소리 — 살짝 다른 두 음이 맞물려 천천히 일렁인다
export function sing(to, t, midi, g, { pan = 0, long = 3 } = {}) {
  const f = 2 * Math.PI * hz(midi), beat = 2 * Math.PI * 0.45;
  tone(to, t, long * 1.15, (x) => { const e = g * Math.min(1, x / 0.012) * 10 ** ((-3 * x) / long) * Math.min(1, (long * 1.15 - x) / 0.05), u = Math.sin((f - beat) * x), v = Math.sin((f + beat) * x), w = 0.12 * Math.sin(2.32 * f * x) * Math.exp(-5 * x); return [e * (0.62 * u + 0.38 * v + w), e * (0.38 * u + 0.62 * v + w)]; }, pan);
}
// 건배 — 잔의 떨림(1 : 2.32 : 4.25 : …)을 더해 만든다. 진짜 잔은 손과 술 때문에 금방 잦아들고, 부딪히는 순간 딱딱한 '챙'이 먼저 난다
export function toast(to, t, g, a, b) {
  const rand = rng(4), long = 0.62, hits = [[0, 1], [0.047, 0.3], [0.0846, 0.1]]; // 한 번 부딪히고 두 번 작게 튄다
  const modes = [a, b].flatMap((m, k) => [[1, 0.7, 1], [2.32, 1, 0.62], [4.25, 0.85, 0.34], [6.63, 0.6, 0.2], [9.38, 0.4, 0.12], [12.2, 0.25, 0.07]].flatMap(([r, amp, d]) => [-1, 1].map((q) => ({ w: 2 * Math.PI * hz(m) * r * (1 + q * (0.0012 + 0.0016 * rand())), amp: amp * (k ? 0.85 : 1), d: long * d * (0.85 + 0.3 * rand()), ph: rand() * 6.28, side: q * (k ? 0.4 : -0.4) })))).filter((m) => m.w < 2 * Math.PI * 18000);
  tone(to, t, long * 1.6, (x) => {
    let l = 0, r = 0;
    for (const [h, e] of hits) {
      const y = x - h; if (y < 0) continue;
      for (const m of modes) { const v = e * m.amp * Math.sin(m.w * y + m.ph) * 10 ** ((-3 * y) / m.d) * Math.min(1, y / 0.00025); l += v * (1 - m.side); r += v * (1 + m.side); }
      if (y < 0.012) { const n = e * 2.4 * Math.exp(-y / 0.0016); l += (rand() * 2 - 1) * n; r += (rand() * 2 - 1) * n; }
    }
    const z = g * 0.16 * Math.min(1, (long * 1.6 - x) / 0.05); return [l * z, r * z];
  });
}

// ── 녹음한 악기 ──
// 부드러운 채로 친 비브라폰. 파일 이름은 실제보다 한 옥타브 낮다
export const vibraphone = (name) => { const s = get('vcsl', `Idiophones/Struck Idiophones/Vibraphone/Soft Mallets/Vibes_soft_${name}_v2_rr1_Main.wav`, 60); return { s, midi: exact(s, midiOf(name) + 12, 0.1) }; };
// 업라이트 피아노 — 녹음마다 다른 크기를 맞추고, 여리게 칠수록 둥글고 어둡게
const PIANO = ['C2', 'G2', 'C3', 'G3', 'C4', 'G4', 'C5', 'G5', 'C6'];
export const upright = (name) => {
  const s = get('vsco', `Keys/Upright Nr1/UR1_${name}_mf_RR1.wav`, 35), n = Math.round(0.6 * SR); let e = 0; for (let i = 0; i < n; i++) e += s.l[i] ** 2 + s.r[i] ** 2;
  return { s, midi: exact(s, midiOf(name), 0.15), level: 1 / Math.sqrt(e / (2 * n)) };
};
export function piano(to, t, midi, vel, { dur = 3, pan = Math.max(-0.5, Math.min(0.5, (midi - 62) / 40)), release = 0.4 } = {}) {
  const { s, midi: real, level } = upright(nearest(PIANO, 0, midi));
  put(to, s, t, { gain: 0.11 * vel ** 1.15 * level, pan, semi: midi - real, dur, attack: 0.0015, release, lp: 700 + 5600 * vel ** 1.4 });
}
// 콘트라베이스. 파일 이름은 실제보다 한 옥타브 높다
const BASS = { 'G#2': 'ab2', 'A#2': 'bb2', 'B2': 'b2', 'C#2': 'db2', 'D#2': 'eb2', 'E2': 'e2', 'F#2': 'gb2', 'C#3': 'db3', 'D#3': 'eb3', 'E3': 'e3', 'F#3': 'gb3', 'G#3': 'ab3', 'B3': 'b3' };
export function bass(to, t, midi, vel, dur) {
  const name = nearest(Object.keys(BASS), -12, midi), s = get('bass', `Samples/pluck/sneakybass_${BASS[name]}_pluck_rr${next(name + 'bass', 2) + 1}.wav`, 28);
  put(to, s, t, { gain: 0.42 * vel, semi: midi + 12 - exact(s, midiOf(name), 0.12), from: 0.004, dur, release: 0.09, lp: 1100 + 4200 * vel });
}
const DRUMS = { kick: ['cajon_kick/cajon_kick_vl5_rr', '_front', 30], snare: ['snare_main/snare_hit_vl6_rr', '_top', 90] };
export const drum = (to, t, name, gain, o) => { const [a, b, low] = DRUMS[name]; put(to, get('drums', `Samples/${a}${next(name, 2) + 1}${b}.wav`, low), t, { gain, ...o }); };
export const shaker = (to, t, g, o) => put(to, get('vcsl', `Idiophones/Struck Idiophones/Shaker, Small/Mid_ShakerHighFaster_${['Down_rr1', 'Up_rr2'][next('shaker', 2)]}.wav`, 600), t, { gain: g * 8, ...o });
// 심벌 구르기 — 저절로 부풀어 at 초에 가장 커진다
export function cymbal(to, at, sec, g, { hp, lp }) {
  const s = get('vsco', 'VSCO 1 Percussion/varMetal/Cymbals/susp/susp_hit_softmall_roll2_cresc.wav', 200), hop = 960; let best = 0, k = 0;
  for (let i = 0; i + hop < s.l.length; i += hop) { let e = 0; for (let j = 0; j < hop; j++) e += s.l[i + j] ** 2 + s.r[i + j] ** 2; if (e > best) { best = e; k = i; } }
  const top = k / SR, use = Math.min(sec, top - 0.02); put(to, s, at - use, { gain: (g * 0.12) / Math.sqrt(best / (2 * hop)), from: top - use, dur: use, attack: use * 0.7, release: 0.5, hp, lp });
}
// 현악 합주 — 활을 긋기 시작하는 앞부분은 건너뛰고 직접 부풀린다. 파일 이름은 실제보다 한 옥타브 낮다
const STRINGS = {
  violin: { file: (n, v) => `Strings/Violin Section/susVib/VlnEns_susVib_${n}_v${v}.wav`, names: ['A2', 'B2', 'D3', 'F#3', 'A3', 'C4', 'E4', 'G4', 'B4', 'D5'], from: [2.1, 0.8], pan: -0.35, low: 80 },
  viola: { file: (n) => `Strings/Viola Section/susvib/ViolaEns_susvib_${n}_v1_1.wav`, names: ['E2', 'G2', 'B2', 'D3', 'F3', 'A3', 'C4', 'E4'], from: [1.3, 1.3], pan: 0.2, low: 80 },
  cello: { file: (n) => `Strings/Cello Section/susvib/susvib_${n}_v1_1.wav`, names: ['E1', 'G1', 'B1', 'D2', 'F2', 'A2', 'C3', 'E3'], from: [0.6, 0.6], pan: 0.4, low: 80 },
  contrabass: { file: (n) => `Strings/Solo Contrabass/SusVib/BKCtbss_SusVib_${n}_v1_rr1.wav`, names: ['E1', 'F#1', 'G#1', 'A1', 'C#2', 'E2'], from: [0.5, 0.5], pan: 0.1, low: 35 },
};
export function arco(to, t, dur, midi, g, who, { v = 2, attack = 0.35, release = 0.6, pan = STRINGS[who].pan, lp = 0, shape = null } = {}) {
  const a = STRINGS[who], name = nearest(a.names, 12, midi), s = get('vsco', a.file(name, v), a.low), real = midiOf(name) + 12;
  const level = once(`${who}${name}${v}`, () => { let e = 0; const from = SR * 2, to2 = Math.min(s.l.length, SR * 9); for (let i = from; i < to2; i++) e += s.l[i] ** 2 + s.r[i] ** 2; return 1 / Math.sqrt(e / (2 * (to2 - from))); });
  const room = s.l.length / SR - 0.4 - (dur + release) * 2 ** ((midi - real) / 12);
  put(to, s, t, { gain: g * level, pan, semi: midi - exact(s, real, 2.5), from: Math.max(0.05, Math.min(a.from[v - 1], room)), dur, attack, release, lp, shape });
}

// ── 만들어 내는 소리 ──
// 따뜻한 바탕 — 배음이 여린 음 셋이 살짝 어긋나 넓게 퍼진다
export function warm(to, t, dur, midi, g, { attack, release }) {
  const f = hz(midi), rand = rng(Math.round(midi * 97) + 1), parts = [];
  for (let h = 1; h <= 7; h++) for (const d of [-1, 0, 1]) parts.push({ w: 2 * Math.PI * f * h * 2 ** ((d * 5 + rand() * 2 - 1) / 1200), p: rand() * 6.28, a: (h % 2 ? 1 : 0.55) / h ** 1.6, s: d * 0.6 });
  tone(to, t, dur + release, (x) => {
    let l = 0, r = 0; for (const q of parts) { const v = q.a * Math.sin(q.w * x + q.p); l += v * (1 - q.s); r += v * (1 + q.s); }
    const e = g * 0.3 * Math.sin((Math.PI / 2) * Math.min(1, x / attack)) ** 2 * (x > dur ? Math.cos((Math.PI / 2) * Math.min(1, (x - dur) / release)) ** 2 : 1); return [l * e, r * e];
  });
}
// 낮은 받침 — 휴대전화 스피커에서도 들리도록 배음을 섞는다(edge). fall: 위에서 떨어지며 시작하는 반음 수
export function low(to, t, dur, midi, g, { attack = 0.012, release = 0.12, edge = 0.95, fall = 0, decay = 0 } = {}) {
  let p = 0;
  tone(to, t, dur + release, (x) => { p += (2 * Math.PI * hz(midi) * 2 ** ((fall * Math.exp(-x * 9)) / 12)) / SR; const e = g * Math.min(1, x / attack) * (x > dur ? 1 - (x - dur) / release : 1) * (decay ? Math.exp(-x / decay) : 1), v = e * (Math.sin(p) + edge * (0.5 * Math.sin(2 * p) + 0.28 * Math.sin(3 * p) + 0.12 * Math.sin(4 * p))); return [v, v]; });
}
export function kick(to, t, g, { from = 110, base = 48, snap = 28, decay = 0.15 } = {}) {
  let p = 0; const rand = rng(5);
  tone(to, t, 0.7, (x) => { p += (2 * Math.PI * (base + (from - base) * Math.exp(-x * snap))) / SR; const v = g * (Math.sin(p) * Math.exp(-x / decay) * Math.min(1, x / 0.001) + (x < 0.006 ? 0.03 * (rand() * 2 - 1) * (1 - x / 0.006) : 0)); return [v, v]; });
}
// 바람 — 지나가는 높이가 변하는 잡음. way(0–1) → [주파수, 세기]
export function air(to, t, dur, way, g, q) {
  const rand = rng(3), st = [0, 0, 0, 0]; let pinkL = 0, pinkR = 0;
  tone(to, t, dur, (x) => {
    const [f, a] = way(x / dur), k = 2 * Math.sin(Math.PI * Math.min(0.24, f / SR)), m = rand() * 2 - 1, s = rand() * 2 - 1; pinkL = 0.6 * pinkL + (m + s) * 0.4; pinkR = 0.6 * pinkR + (m - s) * 0.4;
    const go = (v, i) => { const hi = v - st[i] - st[i + 1] / q; st[i + 1] += k * hi; st[i] += k * st[i + 1]; return st[i + 1]; };
    return [go(pinkL, 0) * a * g, go(pinkR, 2) * a * g];
  });
}
// 여러 톱니파를 겹친 화음 — cut(초): 밝기(Hz)
export function saws(to, t, dur, midis, g, { attack, release, cut, detune, seed }) {
  const n = Math.round((dur + release) * SR), s = { l: new Float32Array(n), r: new Float32Array(n) }, rand = rng(seed);
  for (const m of midis) for (let v = 0; v < 5; v++) { // 음마다 다섯 갈래를 조금씩 어긋나게
    const d = v / 2 - 1, dt = (hz(m) * 2 ** ((d * detune) / 1200)) / SR; let ph = rand();
    for (let i = 0; i < n; i++) { ph += dt; if (ph >= 1) ph -= 1; let y = 2 * ph - 1; if (ph < dt) { const q = ph / dt; y -= q + q - q * q - 1; } else if (ph > 1 - dt) { const q = (ph - 1) / dt; y -= q * q + q + q + 1; } s.l[i] += y * (1 - 0.7 * d); s.r[i] += y * (1 + 0.7 * d); }
  }
  for (const x of [s.l, s.r]) { let z1 = 0, z2 = 0, z3 = 0, z4 = 0; for (let i = 0; i < n; i++) { const u = i / SR, k = 1 - Math.exp((-2 * Math.PI * Math.min(16000, cut(u))) / SR); z1 += k * (x[i] - z1); z2 += k * (z1 - z2); z3 += k * (z2 - z3); z4 += k * (z3 - z4); x[i] = z4 * g * 0.3 * Math.min(1, u / attack) * (u > dur ? Math.max(0, 1 - (u - dur) / release) : 1); } }
  put(to, s, t, { attack: 0.0005, release: 0.002 });
}
// 거꾸로 부풀어 오르는 소리 — draw 로 그린 것을 울려서 뒤집고 at 초에 끝나게 놓는다
export function swell(to, at, sec, g, draw, room) {
  const b = new Bus(sec), h = new Bus(sec); draw([[b, 0.25], [h, 1]]);
  const w = convolve(h, room), s = { l: new Float32Array(b.n), r: new Float32Array(b.n) };
  for (let i = 0; i < b.n; i++) { const k = b.n - 1 - i, e = Math.min(1, k / 480) * Math.min(1, i / 4800); s.l[i] = (b.l[k] + w.l[k]) * e; s.r[i] = (b.r[k] + w.r[k]) * e; }
  put(to, s, at - sec, { gain: g, attack: 0.05, release: 0.01 });
}
