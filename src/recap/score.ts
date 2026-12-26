// 내 우주 영상의 배경 음악 — 장면에 맞춰 연주 조각을 이어 놓고, 그 위에 술마다의 음을 얹는다.
// 술마다 자기 소리가 있다. 이름이 음을, 잔이 음색을 정한다 — 위스키는 낮고 묵직하게, 와인은 맑고 길게, 맥주는 짧고 둥글게, 사케는 작고 높게. 같은 술은 언제나 같은 소리를 낸다.
// 여기서는 무엇을 언제 얼마나 크게 낼지만 정한다. 조각은 scripts/film-sound 가 만들고, 섞어서 영상에 담는 일은 네이티브(bu-video)가 한다.
import type { Note } from '../../modules/bu-video';
import type { Cat } from '../data/bottles';
import type { Stage } from './overlay';
import { hash } from './poster';
import type { Star } from './stars';
import { BEAT, FEW, PACE, W } from './timeline';

const PIECES: Record<string, [number, number, number]> = require('../../assets/recap/sound.json'); // 조각마다 [파일 속의 자리(초), 길이(초), 세기]
export const HALL = PIECES.hall.slice(0, 2); // 홀의 울림이 있는 자리와 길이
const LEAD = 0.1; // 연주 조각은 장면보다 이만큼(초) 먼저 시작한다 — 활은 박보다 조금 앞서 긋는다. scripts/film-sound/render.mjs 와 같은 값
const beats = (n: number) => n * BEAT * PACE; // 박 → 초

// ── 음 ── MIDI 번호(60 = C4). B 장조 5음(B C# D# F# G#)만 써서, 어떤 술이 함께 울려도 어느 화음 위에서도 어울린다
const LADDER = [59, 71, 83].flatMap((root) => [0, 2, 4, 7, 9].map((k) => root + k));
const LOWEST: Record<Cat, number> = { whisky: 0, beer: 0, wine: 5, sake: 10 }; // 잔마다 쓰는 다섯 음이 시작하는 자리
export const noteOf = (s: Pick<Star, 'cat' | 'label'>) => LADDER[LOWEST[s.cat] + Math.floor(hash(s.label) * 5)]; // 앱 언어를 바꿔도 달라지지 않게 라벨의 이름으로 정한다
const above = (note: number, steps: number) => LADDER[Math.min(LADDER.length - 1, LADDER.filter((n) => n < note).length + steps)];

// 낱소리는 몇몇 음만 녹음해 두고, 가장 가까운 것의 높이를 바꿔 쓴다
const tuned = (kind: string) => Object.keys(PIECES).filter((k) => k.startsWith(kind)).map((k) => parseInt(k.slice(kind.length), 10));
const GLASS = tuned('glass'), VIBE = tuned('vibe'), PIANO = tuned('piano'), RING = tuned('ring');
const nearest = (list: number[], note: number) => list.reduce((a, b) => (Math.abs(b - note) < Math.abs(a - note) ? b : a));

// 소리가 놓이는 자리 — [바로 들리는 세기, 그에 견주어 홀에 울리는 정도]
type Space = [number, number];
const NEAR: Space = [1.3, 0.26], FAR: Space = [0.55, 1.14], DRY: Space = [1.3, 0.11], DEEP: Space = [0.98, 0.67];
interface Touch { pan?: number; space?: Space; attack?: number; dur?: number; release?: number; low?: number; high?: number } // dur: 이만큼 울린 뒤 release 동안 사그라든다 · low, high: 이보다 낮은·높은 소리를 덜어 낸다(Hz)

// names: 마지막 장면에서 이름이 뜨는 별과 그때(시간표의 초)
export function makeScore(stage: Stage, names: { star: number; at: number }[]): Note[] {
  const { time: T, stars, births, homes, cast, cats, orbs } = stage, notes: Note[] = [], turn = new Map<number, number>();
  const at = (t: number) => t * PACE, has = (t: number) => t < T.end, side = (x: number) => Math.max(-1, Math.min(1, (2 * x) / W - 1));
  const play = (name: string, t: number, gain: number, { pan = 0, space = NEAR, attack = 0.001, dur = 99, release = 0.08, low = 0, high = 0 }: Touch = {}, shift = 0, skip = 0) => { // shift: 옮길 높이(반음) · skip: 조각의 앞을 건너뛸 만큼(초)
    const [from, long, level] = PIECES[name], rate = 2 ** (shift / 12);
    notes.push({ at: t, from: from + skip, long: Math.min((long - skip) / rate, dur + release), rate, gain: gain * level * space[0], wet: space[1] * PIECES.hall[2], pan, low, high, attack, release });
  };

  // ── 악기 ── vel: 치는 세기. 여릴수록 어둡다
  const ring = (t: number, note: number, gain: number, long: number, o: Touch) => { const base = nearest(RING, note); play(`ring${base}`, t, gain, { ...o, dur: 0, release: long }, note - base); }; // 잔이 오래 우는 소리
  const tap = (t: number, note: number, vel: number, { hum = 0, long = 3, dark = 1, ...o }: Touch & { hum?: number; long?: number; dark?: number } = {}) => { // 물 담은 잔을 두드린다. hum: 뒤에 남는 울음의 세기 · long: 그 길이(초)
    const octave = note < 69.5 ? -12 : note > 91 ? 12 : 0, base = nearest(GLASS, note - octave), take = turn.get(base) ?? 0, gain = 0.5 * vel ** 1.3; // 녹음에 없는 높이는 한 옥타브 옮긴다
    turn.set(base, 1 - take); // 같은 음을 되풀이할 때 두 녹음을 번갈아 쓴다
    play(`glass${base}${'ab'[take]}`, t, gain, { high: Math.min(18000, dark * (2200 + 15000 * vel ** 1.3) * (octave < 0 ? 0.6 : 1)), ...o }, note - base);
    if (hum) ring(t + 0.004, note, gain * hum, long, o);
  };
  const vibe = (t: number, note: number, vel: number, o: Touch) => { const base = nearest(VIBE, note); play(`vibe${base}`, t, 0.42 * vel ** 1.25, { high: 1200 + 9000 * vel, release: 0.5, ...o }, note - base); };
  const piano = (t: number, note: number, vel: number, o: Touch) => { const base = nearest(PIANO, note); play(`piano${base}`, t, 0.11 * vel ** 1.15, { high: 700 + 5600 * vel ** 1.4, release: 0.4, pan: Math.max(-0.5, Math.min(0.5, (note - 62) / 40)), ...o }, note - base); };
  // 술 하나의 소리. body: 잔의 몸통이 울리는 정도
  const high = (s: Star) => noteOf(s) + (s.cat === 'sake' ? 0 : 12); // 연주 위로 떠오르게 할 때의 음
  const sound = (s: Star, t: number, vel: number, { note = noteOf(s), body = 1, dark = 1, ...o }: Touch & { note?: number; body?: number; dark?: number } = {}) => {
    if (s.cat === 'wine') return tap(t, note, vel, { hum: 0.42, dark, ...o });
    if (s.cat === 'sake') { tap(t, note, vel * 0.6, { dur: 0.45, release: 0.3, low: 700, dark, ...o }); return ring(t, note, vel * 0.04, 0.6, o); }
    if (s.cat === 'beer') tap(t, note, vel * 0.95, { dur: 0.28, release: 0.2, dark: 1.05 * dark, ...o }); else tap(t, note, vel, { hum: 0.25, long: 1.3, dark: 1.2 * dark, ...o });
    if (!body) return;
    if (s.cat === 'beer') vibe(t, note, vel * 0.42 * body, { dur: 0.35, release: 0.35, high: 1700, ...o }); else vibe(t, note > 68 ? note - 12 : note, vel * 0.36 * body, { dur: 1, ...o });
  };

  // ── 연주 ── 장면마다 한 조각씩 이어 놓는다
  const bed = (name: string, t: number) => play(name, at(t) - LEAD, 1, { space: [1, 0], release: 0.03 });
  const land = has(T.globe), next = Math.min(T.cast, T.bands, T.taste, T.finale), room = land ? Math.round((next - T.globe) / BEAT) : 3, count = room % 2 ? 3 : 2; // next: 몇 종인지 다 센 뒤의 장면 · room: 지구에 내려앉아 다 셀 때까지의 박
  play('open', 0, 1, { space: [1, 0], release: 0.03 });
  if (land) bed('fall', T.fall);
  for (let k = 0; k < (room - count) / 2; k++) bed(k % 2 ? 'globe2' : 'globe1', T.globe + 2 * k * BEAT);
  bed(`count${count}`, next - count * BEAT);
  if (cast.length > 1) bed('wall', T.cast);
  cast.forEach((_, i) => bed(`look${i + 1}`, i ? T.turns[i - 1] : T.zoom));
  if (has(T.bands)) bed('bands', T.bands);
  if (has(T.taste)) bed('taste', T.taste);
  bed('rise', T.finale - 1.5 * BEAT);
  bed('finale', T.finale); bed('bloom', T.finale); // bloom: 넓은 바탕과 현악. 이름이 뜰 때만 한 발 물러난다
  bed('logo', T.outro);

  // ── 별이 켜진다 ── 첫 별은 멀리서 하나. 별이 늘면 유리구슬처럼 번지고, 많으면 촘촘한 것은 건너뛰며 몇만 또렷하게 친다
  const few = stars.length <= FEW;
  sound(stars[0], at(births[0]), 0.66, { space: DEEP });
  tap(at(births[0]) + beats(1), above(high(stars[0]), 1), 0.2, { pan: 0.45, hum: 0.4, space: FAR });
  let last = 0;
  stars.forEach((s, i) => {
    const t = at(births[i]), u = i / stars.length, [luck, lift] = ['세기', '높이'].map((k) => hash(s.id + k)), loud = luck < 0.22 && noteOf(s) > 63;
    if (!i || t - last < (few ? 0 : 0.085)) return;
    last = t;
    sound(s, t, few ? 0.62 : loud ? 0.5 + 0.12 * u : 0.2 + 0.16 * luck, { note: !few && u > 0.45 && lift > 0.3 ? high(s) : noteOf(s), pan: 0.85 * side(stage.screens(births[i])[2 * i]), space: few || loud ? NEAR : FAR, body: 0.4 });
  });

  // ── 고향 ── 나라가 켜질 때. 이름이 뜨는 나라는 한 계단씩 오른다
  let step = 0;
  for (const [i, home] of homes.entries()) {
    const t = at(home.t), pan = [0, -0.45, 0.45, -0.25, 0.3][i % 5], note = [71, 75, 78, 83][Math.min(3, step)];
    if (!home.named) { tap(t, [83, 85, 87, 80][i % 4], 0.16, { pan, dur: 0.3, space: FAR }); continue; }
    step++;
    tap(t, note, 0.66, { pan, hum: 0.45, long: 2.4, dark: 0.75 }); vibe(t, note, 0.36, { pan, dur: 1.2 });
    tap(t + beats(0.5), note > 78 ? note : note + 12, 0.16, { pan: -pan, dark: 0.7, space: FAR });
  }

  // ── 몇 종 ── 숫자가 굴러가는 빠르기대로(overlay 의 value) 잔이 또르르 구른다
  const ticks = Math.max(4, Math.min(16, stars.length)), roll = at(0.97);
  for (let k = 0; k < ticks; k++) {
    const u = k / (ticks - 1), t = at(T.count - 0.45) + roll * (k < ticks - 1 ? 1 - (1 - (k + 1) / ticks) ** 0.25 : 0.9);
    tap(t, k % 2 ? 95 : 92, 0.2 + 0.12 * u, { pan: k % 2 ? 0.25 : -0.25, dur: 0.05 + 0.06 * u, low: 900, space: DRY });
  }

  // ── 주요 술 ── 저마다 자기 잔의 소리로, 저마다 다른 말투로 부른다. [몇 박 뒤, 몇 계단 위, 세기]
  const calls = [[[0, 0, 0.84], [0.75, 0, 0.5], [1.25, 1, 0.42]], [[0, 0, 0.84], [0.5, 1, 0.46], [1.5, 0, 0.5]], [[0, 0, 0.84], [1, 2, 0.5], [1.5, 1, 0.42]]];
  cast.forEach(({ star }, i) => {
    const s = stars[star], t = at(i ? T.turns[i - 1] : T.zoom), note = noteOf(s);
    for (const [wait, up, vel] of calls[i % 3]) sound(s, t + beats(wait), vel, { note: above(high(s), up), pan: wait ? 0.35 - 0.2 * i : 0 });
    piano(t, note > 75 ? note - 12 : note, 0.42, { dur: 1 });
  });

  // ── 주종의 띠와 취향의 행성 ── 하나씩 나타날 때마다
  if (has(T.bands)) cats.forEach((_, i) => {
    const t = at(T.bands + 0.07 * i) + 0.05;
    tap(t, [66, 71, 73, 78][i % 4], 0.6, { pan: [-0.45, 0.45, -0.2, 0.2][i % 4], hum: 0.3 }); piano(t, [54, 59, 61, 66][i % 4], 0.4, { dur: 1.6 });
  });
  orbs.forEach(({ x }, i) => {
    const t = at(T.taste + 0.6 + 0.07 * i), note = [64, 68, 71, 75, 78, 83][i % 6];
    tap(t, note, 0.4 - 0.02 * i, { pan: side(x), hum: 0.4, long: 2.6 }); piano(t, note - 12, 0.4, { dur: 2, pan: 0.6 * side(x) });
  });

  // ── 내 우주 ── 이름이 뜰 때마다 그 술의 음이 울리고, 바탕은 그동안 조금 작아진다
  names.forEach(({ star, at: when }, i) => {
    const s = stars[star], t = at(when), note = high(s), pan = 0.6 * side(stage.screens(when)[2 * star]);
    sound(s, t, 1.12 + 0.04 * i, { note, pan, dark: 0.3 });
    tap(t, Math.min(97, note + 12), 0.3, { pan, dur: 0.16, release: 0.12, dark: 0.55 }); tap(t, note - 12, 0.62, { pan, hum: 0.3, long: 1.1 }); // 위아래 한 옥타브를 겹쳐 연주를 뚫고 들리게 한다
    piano(t, note > 84 ? note - 12 : note, 0.84 + 0.02 * i, { dur: 1.6, pan: pan / 2 });
    sound(s, t + beats(0.75), 0.2, { note, pan: -pan, body: 0, space: FAR });
    play('bloom', t - 0.03, -0.5, { space: [1, 0], attack: 0.03, dur: 0.22, release: 0.4 }, 0, t - 0.03 - (at(T.finale) - LEAD)); // 같은 소리를 뒤집어 겹치면 그만큼 작아진다
  });
  sound(stars[0], at(T.outro) + beats(3.5) + 0.36, 0.42, { note: high(stars[0]), space: FAR }); // 끝에 첫 별이 한 번 더
  return notes;
}
