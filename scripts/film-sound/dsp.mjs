// 소리를 만들고 섞는 작은 도구. 모두 48kHz 스테레오 실수(-1–1)로 다룬다
import { execFileSync } from 'node:child_process';
export const SR = 48000;
export const db = (v) => 10 ** (v / 20);
export const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const midiOf = (name) => { const [, n, sharp, octave] = /^([A-G])(#)?(-?\d)$/.exec(name); return 12 * (Number(octave) + 1) + NAMES[n] + (sharp ? 1 : 0); };
export const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

export function decode(file) {
  const b = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'f32le', '-ac', '2', '-ar', String(SR), '-'], { maxBuffer: 1 << 30 });
  const f = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), n = f.length / 2, l = new Float32Array(n), r = new Float32Array(n);
  for (let i = 0; i < n; i++) { l[i] = f[2 * i]; r[i] = f[2 * i + 1]; }
  return { l, r };
}
export function wav({ l, r }) { // 24비트
  const n = l.length, b = Buffer.alloc(44 + n * 6), int = (v) => Math.max(-8388607, Math.min(8388607, Math.round(v * 8388607)));
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 6, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 6, 28); b.writeUInt16LE(6, 32); b.writeUInt16LE(24, 34); b.write('data', 36); b.writeUInt32LE(n * 6, 40);
  for (let i = 0; i < n; i++) { b.writeIntLE(int(l[i]), 44 + i * 6, 3); b.writeIntLE(int(r[i]), 47 + i * 6, 3); }
  return b;
}
export const peak = (s) => { let p = 0; for (let i = 0; i < s.l.length; i++) p = Math.max(p, Math.abs(s.l[i]), Math.abs(s.r[i])); return p; };

// ── 주파수로 바꾸기 ── 제자리에서, 길이는 2의 거듭제곱
const tables = new Map();
function twiddle(n) {
  if (!tables.has(n)) { const c = new Float64Array(n / 2), s = new Float64Array(n / 2); for (let i = 0; i < n / 2; i++) { c[i] = Math.cos((2 * Math.PI * i) / n); s[i] = -Math.sin((2 * Math.PI * i) / n); } tables.set(n, [c, s]); }
  return tables.get(n);
}
export function fft(re, im, inverse = false) {
  const n = re.length, [c, s] = twiddle(n);
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= n; len <<= 1) for (let i = 0, half = len >> 1, step = n / len; i < n; i += len) for (let j = 0, k = 0; j < half; j++, k += step) {
    const wr = c[k], wi = inverse ? -s[k] : s[k], a = i + j, b = a + half, x = re[b] * wr - im[b] * wi, y = re[b] * wi + im[b] * wr;
    re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
  }
  if (inverse) for (let i = 0; i < n; i++) { re[i] /= n; im[i] /= n; }
}
// from 부터 살펴, near(MIDI) 둘레 0.8 반음 안에서 가장 센 봉우리의 음
export function pitch(x, from, near, size) {
  const re = new Float64Array(size), im = new Float64Array(size); for (let i = 0; i < size; i++) re[i] = (x[from + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  fft(re, im);
  const mag = (i) => Math.log(Math.hypot(re[i], im[i]) + 1e-12); let k = Math.floor((hz(near - 0.8) * size) / SR);
  for (let i = k; i <= Math.ceil((hz(near + 0.8) * size) / SR); i++) if (mag(i) > mag(k)) k = i;
  const [p, q, r] = [mag(k - 1), mag(k), mag(k + 1)], f = ((k + (0.5 * (p - r)) / (p - 2 * q + r)) * SR) / size;
  return 69 + 12 * Math.log2(f / 440);
}

// ── 필터 ── lp·hp: 높은·낮은 소리를 덜어 낸다 · peak·hs: 그 둘레·그 위를 gain(dB)만큼 키운다 (RBJ Audio EQ Cookbook)
export function biquad(type, f, q = 0.707, gain = 0) {
  const w = (2 * Math.PI * Math.min(f, SR * 0.49)) / SR, c = Math.cos(w), al = Math.sin(w) / (2 * q), A = 10 ** (gain / 40), s = 2 * Math.sqrt(A) * al;
  const [b0, b1, b2, a0, a1, a2] = {
    lp: () => [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al],
    hp: () => [(1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al],
    peak: () => [1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A],
    hs: () => [A * (A + 1 + (A - 1) * c + s), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - s), A + 1 - (A - 1) * c + s, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - s],
  }[type]();
  return [b0 / a0, b1 / a0, b2 / a0, a1 / a0, a2 / a0];
}
export function filter(x, [b0, b1, b2, a1, a2]) { let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; } return x; }
export const both = (s, co) => { filter(s.l, co); filter(s.r, co); return s; };

// ── 소리판 ──
export class Bus {
  constructor(sec) { this.n = Math.ceil(sec * SR); this.l = new Float32Array(this.n); this.r = new Float32Array(this.n); }
  mix(o, g = 1) { for (let i = 0; i < Math.min(this.n, o.l.length); i++) { this.l[i] += o.l[i] * g; this.r[i] += o.r[i] * g; } return this; }
  shape(f) { for (let i = 0; i < this.n; i++) { const g = f(i / SR); this.l[i] *= g; this.r[i] *= g; } return this; }
  slice(from, to) { const out = new Bus(0); out.l = this.l.slice(from, to); out.r = this.r.slice(from, to); out.n = out.l.length; return out; }
  clear() { this.l.fill(0); this.r.fill(0); }
}
const spread = (pan) => [Math.cos(((pan + 1) * Math.PI) / 4) * Math.SQRT2, Math.sin(((pan + 1) * Math.PI) / 4) * Math.SQRT2]; // pan: 왼쪽 -1 ~ 오른쪽 1
// 녹음 하나를 t초에 놓는다. to: [[판, 세기], …] · semi: 반음 이동 · from: 녹음의 어디부터 · shape(초): 시간에 따른 세기
export function put(to, s, t, { gain = 1, pan = 0, semi = 0, from = 0, dur = 1e9, attack = 0.001, release = 0.06, lp = 0, hp = 0, shape = null } = {}) {
  const rate = 2 ** (semi / 12), n = s.l.length, out = Math.min(Math.floor((n - from * SR - 3) / rate), Math.floor((dur + release) * SR)); if (out <= 0) return;
  const L = new Float32Array(out), R = new Float32Array(out);
  for (let i = 0, p = from * SR; i < out; i++, p += rate) {
    const k = Math.max(1, Math.floor(p)), f = p - k; if (k + 2 >= n) continue;
    for (const [src, dst] of [[s.l, L], [s.r, R]]) { const a = src[k - 1], b = src[k], c = src[k + 1], d = src[k + 2]; dst[i] = (((0.5 * (d - a) + 1.5 * (b - c)) * f + a - 2.5 * b + 2 * c - 0.5 * d) * f + 0.5 * (c - a)) * f + b; }
  }
  for (const co of [lp && biquad('lp', lp), hp && biquad('hp', hp)]) if (co) { filter(L, co); filter(R, co); }
  const [gl, gr] = spread(pan), start = Math.round(t * SR);
  for (let i = 0; i < out; i++) { const g = gain * Math.min(1, i / Math.max(1, attack * SR)) * Math.min(1, (out - i) / Math.max(1, release * SR)) * (shape ? shape(i / SR) : 1); L[i] *= g * gl; R[i] *= g * gr; }
  for (const [bus, amt] of to) for (let i = Math.max(0, -start); i < out && start + i < bus.n; i++) { bus.l[start + i] += L[i] * amt; bus.r[start + i] += R[i] * amt; }
}
// 만들어 내는 소리. f(초) → [왼쪽, 오른쪽]
export function tone(to, t, dur, f, pan = 0) {
  const start = Math.round(t * SR), [gl, gr] = spread(pan);
  for (let i = 0; i < Math.round(dur * SR); i++) { const [a, b] = f(i / SR), k = start + i; if (k >= 0) for (const [bus, amt] of to) if (k < bus.n) { bus.l[k] += a * amt * gl; bus.r[k] += b * amt * gr; } }
}

// ── 울림 ── 높낮이마다 다르게 사그라드는 잡음 꼬리. low·mid·high: 60dB 줄어드는 시간(초)
export function hall({ low, mid, high, pre, seed, build = 0.03 }) {
  const n = Math.ceil((Math.max(low, mid) + 0.3) * SR), rand = rng(seed), out = new Bus(0); out.n = n; out.l = new Float32Array(n); out.r = new Float32Array(n);
  for (const ch of ['l', 'r']) for (const [t60, co] of [[low, [biquad('lp', 350), biquad('hp', 60)]], [mid, [biquad('hp', 350), biquad('lp', 2600)]], [high, [biquad('hp', 2600), biquad('lp', 9000)]]]) {
    const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = rand() * 2 - 1; co.forEach((c) => filter(x, c));
    for (let i = 0; i < n; i++) { const t = i / SR - pre; if (t >= 0) out[ch][i] += x[i] * Math.min(1, t / build) ** 0.5 * 10 ** ((-3 * t) / t60); }
  }
  for (const [ms, g, side] of [[11, 0.5, 0], [17, 0.42, 1], [23, 0.36, 0], [31, 0.3, 1], [41, 0.22, 0], [47, 0.2, 1]]) { const k = Math.round((ms / 1000) * SR); (side ? out.r : out.l)[k] += g * 6; (side ? out.l : out.r)[k + 13] += g * 2; } // 첫 반사
  let e = 0; for (let i = 0; i < n; i++) e += out.l[i] ** 2 + out.r[i] ** 2;
  return out.shape(() => 1 / Math.sqrt(e / 2));
}
export function convolve(x, h) {
  let size = 1; while (size < x.n + h.n) size <<= 1;
  const out = new Bus(0); out.n = x.n;
  for (const ch of ['l', 'r']) { // 두 실수 신호를 실수부와 허수부에 담아 한 번에 바꾼다
    const re = new Float64Array(size), im = new Float64Array(size), cr = new Float64Array(size), ci = new Float64Array(size); re.set(x[ch]); im.set(h[ch]); fft(re, im);
    for (let k = 0; k < size; k++) { const m = (size - k) % size, xr = (re[k] + re[m]) / 2, xi = (im[k] - im[m]) / 2, yr = (im[k] + im[m]) / 2, yi = (re[m] - re[k]) / 2; cr[k] = xr * yr - xi * yi; ci[k] = xr * yi + xi * yr; }
    fft(cr, ci, true); out[ch] = Float32Array.from(cr.subarray(0, x.n));
  }
  return out;
}
