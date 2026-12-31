// 내 우주 영상의 배경 음악 — 연주 조각들을 박에 맞춰 이어 처음부터 끝까지 한 곡으로 만들고, 그 위에 화면과 함께 울리는 음을 얹는다. 마침(logo)은 맨 끝의 로고에서 한 번만 온다.
// 별자리에서는 술마다 자기 소리가 있다. 이름이 음을, 잔이 음색을 정한다 — 위스키는 낮고 묵직하게, 와인은 맑고 길게, 맥주는 짧고 둥글게, 사케는 작고 높게. 같은 술은 언제나 같은 소리를 낸다.
// 여기서는 무엇을 언제 얼마나 크게 낼지만 정한다. 조각은 scripts/film-sound 가 만들고, 섞어서 영상에 담는 일은 네이티브(bu-video)가 한다.
import type { Note } from '../../modules/bu-video';
import type { Cat } from '../data/bottles';
import type { Shown } from './film';
import { SKY } from './night';
import type { Cues, SceneId } from './scenes';
import { FEW } from './stars';
import type { Star } from './stars';
import { B, clamp } from './time';

const PIECES: Record<string, [number, number, number]> = require('../../assets/recap/sound.json'); // 조각마다 [파일 속의 자리(초), 길이(초), 세기]
export const HALL = PIECES.hall.slice(0, 2); // 홀의 울림이 있는 자리와 길이
const LEAD = 0.1, TAIL = 2.2; // 연주 조각은 박보다 이만큼(초) 먼저 시작하고(활은 박보다 조금 앞서 긋는다), 끝난 뒤에도 이만큼 울린다. scripts/film-sound/render.mjs 와 같은 값
const beatsOf = (name: string) => Math.round(((PIECES[name][1] - LEAD - TAIL) / B(1)) * 2) / 2; // 연주 조각의 길이(박)

// 0–1 사이의 고른 값. 같은 글에는 늘 같은 값을 준다 — 다시 만들어도 술의 음이 바뀌지 않는다
function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
}

// ── 음 ── MIDI 번호(60 = C4). B 장조 5음(B C# D# F# G#)만 써서, 어떤 술이 함께 울려도 어느 화음 위에서도 어울린다
const LADDER = [59, 71, 83].flatMap((root) => [0, 2, 4, 7, 9].map((k) => root + k));
const LOWEST: Record<Cat, number> = { whisky: 0, beer: 0, wine: 5, sake: 10 }; // 잔마다 쓰는 다섯 음이 시작하는 자리
export const noteOf = (s: Pick<Star, 'cat' | 'label'>) => LADDER[LOWEST[s.cat] + Math.floor(hash(s.label) * 5)]; // 앱 언어를 바꿔도 달라지지 않게 라벨의 이름으로 정한다
const high = (s: Star) => noteOf(s) + (s.cat === 'sake' ? 0 : 12); // 연주 위로 떠오르게 할 때의 음
const above = (note: number, steps: number) => LADDER[Math.min(LADDER.length - 1, LADDER.filter((n) => n < note).length + steps)];

// 낱소리는 몇몇 음만 녹음해 두고, 가장 가까운 것의 높이를 바꿔 쓴다
const tuned = (kind: string) => Object.keys(PIECES).filter((k) => k.startsWith(kind)).map((k) => parseInt(k.slice(kind.length), 10));
const GLASS = tuned('glass'), VIBE = tuned('vibe'), PIANO = tuned('piano'), RING = tuned('ring');
const nearest = (list: number[], note: number) => list.reduce((a, b) => (Math.abs(b - note) < Math.abs(a - note) ? b : a));

// 소리가 놓이는 자리 — [바로 들리는 세기, 그에 견주어 홀에 울리는 정도]
type Space = [number, number];
const NEAR: Space = [1.3, 0.26], FAR: Space = [0.55, 1.14], DRY: Space = [1.3, 0.11], DEEP: Space = [0.98, 0.67];
interface Touch { pan?: number; space?: Space; attack?: number; dur?: number; release?: number; low?: number; high?: number } // dur: 이만큼 울린 뒤 release 동안 사그라든다 · low, high: 이보다 낮은·높은 소리를 덜어 낸다(Hz)

// ── 악기 ── vel: 치는 세기. 여릴수록 어둡다
type Kit = ReturnType<typeof kit>;
function kit(start: number) { // start: 영상에서 이 장면이 시작하는 때
  const notes: Note[] = [], turn = new Map<number, number>();
  const play = (name: string, t: number, gain: number, { pan = 0, space = NEAR, attack = 0.001, dur = 99, release = 0.08, low = 0, high: top = 0 }: Touch = {}, shift = 0) => { // shift: 옮길 높이(반음)
    const [from, long, level] = PIECES[name], rate = 2 ** (shift / 12), skip = Math.max(0, -(start + t)); // skip: 영상이 시작하기 전의 소리는 잘라 낸다
    notes.push({ at: start + t + skip, from: from + skip, long: Math.min((long - skip) / rate, dur + release), rate, gain: gain * level * space[0], wet: space[1] * PIECES.hall[2], pan, low, high: top, attack, release });
  };
  const ring = (t: number, note: number, gain: number, long: number, o: Touch) => { const base = nearest(RING, note); play(`ring${base}`, t, gain, { ...o, dur: 0, release: long }, note - base); }; // 잔이 오래 우는 소리
  const tap = (t: number, note: number, vel: number, { hum = 0, long = 3, dark = 1, ...o }: Touch & { hum?: number; long?: number; dark?: number } = {}) => { // 물 담은 잔을 두드린다. hum: 뒤에 남는 울음의 세기 · long: 그 길이(초)
    const octave = note < 69.5 ? -12 : note > 91 ? 12 : 0, base = nearest(GLASS, note - octave), take = turn.get(base) ?? 0, gain = 0.5 * vel ** 1.3; // 녹음에 없는 높이는 한 옥타브 옮긴다
    turn.set(base, 1 - take); // 같은 음을 되풀이할 때 두 녹음을 번갈아 쓴다
    play(`glass${base}${'ab'[take]}`, t, gain, { high: Math.min(18000, dark * (2200 + 15000 * vel ** 1.3) * (octave < 0 ? 0.6 : 1)), ...o }, note - base);
    if (hum) ring(t + 0.004, note, gain * hum, long, o);
  };
  const vibe = (t: number, note: number, vel: number, o: Touch) => { const base = nearest(VIBE, note); play(`vibe${base}`, t, 0.42 * vel ** 1.25, { high: 1200 + 9000 * vel, release: 0.5, ...o }, note - base); };
  const piano = (t: number, note: number, vel: number, o: Touch) => { const base = nearest(PIANO, note); play(`piano${base}`, t, 0.11 * vel ** 1.15, { high: 700 + 5600 * vel ** 1.4, release: 0.4, ...o }, note - base); };
  // 술 하나의 소리. body: 잔의 몸통이 울리는 정도
  const say = (s: Star, t: number, vel: number, { note = noteOf(s), body = 1, ...o }: Touch & { note?: number; body?: number } = {}) => {
    if (s.cat === 'wine') return tap(t, note, vel, { hum: 0.42, ...o });
    if (s.cat === 'sake') { tap(t, note, vel * 0.6, { dur: 0.45, release: 0.3, low: 700, ...o }); return ring(t, note, vel * 0.04, 0.6, o); }
    if (s.cat === 'beer') tap(t, note, vel * 0.95, { dur: 0.28, release: 0.2, dark: 1.05, ...o }); else tap(t, note, vel, { hum: 0.25, long: 1.3, dark: 1.2, ...o });
    if (s.cat === 'beer') vibe(t, note, vel * 0.42 * body, { dur: 0.35, release: 0.35, high: 1700, ...o }); else vibe(t, note > 68 ? note - 12 : note, vel * 0.36 * body, { dur: 1, ...o });
  };
  // 연주 한 조각. beats 를 주면 그만큼만 쓰고 사그라든다
  const bed = (name: string, t: number, beats?: number, gain = 1) => play(name, t - LEAD, gain, { space: [1, 0], ...(beats ? { dur: B(beats) + LEAD, release: 0.35 } : { release: 0.03 }) });
  // 여러 조각을 차례로 이어 놓는다. 끝(stop)까지 남은 박이 모자라면 잘라 내고, 한 박도 남지 않았으면 앞 조각의 울림에 맡긴다
  const run = (t: number, stop: number, ...names: string[]) => { for (const name of names) { const left = (stop - t) / B(1) + 1e-6, long = beatsOf(name); if (left < 1) return; bed(name, t, left < long ? left : undefined); t += B(long); } };
  return { notes, tap, vibe, piano, say, bed, run };
}

const GASP = B(1.5); // 큰 장면이 열리기 전에 숨을 들이쉬는 조각(rise)의 길이
type Part = Cues & { long: number; next?: SceneId; stop: number }; // stop: 연주가 멈추는 때. 다음이 카드면 숨을 들이쉴 자리를 남긴다
const SCORES: Record<SceneId, (k: Kit, part: Part, stars: Star[]) => void> = {
  // 로고 — 깊은 바탕이 차오르고 잔이 두 번 맑게 울린다. 로고가 내려가는 동안 음도 한 계단씩 내려온다
  intro({ tap, bed }, { long }) {
    bed('open', LEAD, 4.5); bed('rise', long - GASP); tap(0.1, 78, 0.6, { hum: 0.45, long: 3.4, space: DEEP }); tap(0.22, 85, 0.42, { pan: 0.25, hum: 0.4, space: DEEP });
    [90, 87, 83, 80, 78, 73].forEach((note, i) => tap(B(2.9) + 0.19 * i, note, 0.3 - 0.02 * i, { pan: 0.3 * (i % 2 ? -1 : 1), dur: 0.5, space: FAR }));
  },

  // 술이 앞에 와서 서는 박마다 그 술의 음이 울린다
  days({ tap, vibe, piano, say, bed, run }, { lands = [], next, stop }, stars) {
    run(0, next === 'sky' ? stop + B(1.5) : stop, 'look1', ...(lands.length > 1 ? ['look2'] : []), 'look3', ...(lands.length > 2 ? ['look1', 'look2'] : []), 'bands'); // 길 끝의 빛이 다가와 제목이 뜰 때까지 장단이 잦아든다
    lands.forEach(({ star, at }, i) => { const pan = [0, 0.3, -0.3][i]; say(stars[star], at, 0.8); tap(at, [85, 87, 90][i], 0.5, { pan, hum: 0.4, dark: 0.8 }); piano(at, [66, 68, 71][i], 0.45, { dur: 1.2 }); vibe(at + B(0.5), [78, 80, 83][i], 0.24, { pan: -pan, dur: 0.8, space: FAR }); tap(at + B(1.5), [83, 85, 87][i], 0.22, { pan: -pan, hum: 0.3, space: FAR }); });
    if (lands.length < 2) { tap(B(3.25), 83, 0.5, { pan: 0.35, hum: 0.4 }); tap(B(4.25), 90, 0.24, { pan: -0.4, hum: 0.4, space: FAR }); }
  },

  // 별이 켜질 때마다 그 술의 음이 울리고, 다 이어지는 박에 장단이 돌아온다. 별이 많으면 촘촘한 것은 건너뛰며 이름이 뜨는 별과 몇몇만 또렷하게 친다
  sky({ tap, piano, say, bed, run }, { births = [], tags = [], long, next }, stars) {
    const { go, full } = SKY, few = stars.length <= FEW; // open 은 1.74초째에 첫 박이 온다 — 그 박에 첫 별이 켜진다
    bed('open', go - 1.74 + LEAD, (full - go + 1.74) / B(1));
    say(stars[0], go, 0.66, { space: DEEP }); tap(go + B(1), above(high(stars[0]), 1), 0.2, { pan: 0.45, hum: 0.4, space: FAR });
    let last = 0;
    births.forEach(({ star, at, x }, i) => {
      const s = stars[star], u = i / stars.length, [luck, lift] = ['세기', '높이'].map((k) => hash(s.id + k)), named = tags.some((g) => g.star === star && !g.stays), loud = named || (luck < 0.22 && noteOf(s) > 63);
      if (!i || (at - last < 0.085 && !named && !few)) return;
      last = at;
      say(s, at, few ? 0.62 : loud ? 0.5 + 0.12 * u : 0.2 + 0.16 * luck, { note: !few && u > 0.45 && lift > 0.3 ? high(s) : noteOf(s), pan: 0.85 * x, space: few || loud ? NEAR : FAR, body: 0.4 });
    });
    run(full, next === 'homes' ? SKY.long : long - GASP, 'look1', 'look3'); tap(full, 83, 0.9, { hum: 0.45 }); piano(full, 59, 0.6, { dur: 2 });
    for (const { star, at, x, stays } of tags) if (stays) say(stars[star], at + 0.06, 0.5, { note: high(stars[star]), pan: 0.7 * x, space: FAR, body: 0.5 });
    tap(full + B(3), 90, 0.24, { pan: -0.4, hum: 0.4, space: FAR });
    if (next !== 'homes') bed('rise', long - GASP);
  },

  // 하늘이 위로 물러나는 동안 잔이 고르게 한 계단씩 올라가고, 지구가 다 떠오른 순간 낮게 한 번 받친다. 첫 나라에 닿을 때 다시 낮게 울린다
  homes({ tap, vibe, bed, run }, { trip = 0, stops = 0, homes = 0, wide = 0, stop }) {
    const globe = (i: number) => (i % 2 ? 'globe2' : 'globe1');
    bed('fall', trip - B(2.5)); [66, 71, 73, 78, 80, 85, 90, 95].forEach((note, i) => tap(-0.7 + 0.08 * i, note, 0.34 + 0.02 * i, { pan: 0.4 * Math.sin(i * 1.7), dur: 0.6 })); vibe(-0.02, 59, 0.5, { dur: 0.8, space: DEEP }); tap(0, 71, 0.5, { hum: 0.4, space: DEEP }); for (let i = 0; i < stops; i++) bed(globe(i), trip + B(2 * i));
    run(wide, stop, globe(stops), 'look2');
    [[83, 0], [87, 0.4], [90, -0.4]].slice(0, stops).forEach(([note, pan], i) => { // 나라의 이름이 뜰 때마다 한 계단씩 오른다
      const t = trip + B(2 * i); tap(t, note, 0.72, { pan, hum: 0.45, long: 2.4, dark: 0.75 }); vibe(t, note - 12, 0.36, { pan, dur: 1.2 }); tap(t + B(0.5), note, 0.18, { pan: -pan, dark: 0.7, space: FAR });
    });
    if (homes > 1) [78, 80, 85, 90, 92].slice(0, homes).forEach((note, i) => tap(wide + B(0.24 + 0.16 * i), note, 0.26, { pan: (i % 2 ? 1 : -1) * 0.4, dur: 0.4, space: FAR })); // 물러나며 모든 나라가 켜질 때
    tap(wide + B(2), 83, 0.5, { hum: 0.4 });
  },

  count({ tap, piano, bed, run }, { kinds = 0, stop }, stars) {
    const ticks = clamp(stars.length, 4, 16);
    bed('count3', 0); tap(0.02, 85, 0.5, { hum: 0.4, space: DEEP }); piano(0.02, 61, 0.5, { dur: 1.4 }); // 빛의 고리가 지나갈 때
    for (let k = 0; k < ticks; k++) { // 숫자가 굴러가는 빠르기대로 잔이 또르르 구른다
      const u = k / (ticks - 1), t = 0.1 + (B(3) - 0.2) * (1 - (1 - (k + 1) / ticks) ** 0.45);
      tap(t, k % 2 ? 95 : 92, 0.2 + 0.12 * u, { pan: k % 2 ? 0.25 : -0.25, dur: 0.05 + 0.06 * u, low: 900, space: DRY });
    }
    run(B(3), stop, 'look1', 'look3'); tap(B(3), 83, 0.9, { hum: 0.45 }); piano(B(3), 59, 0.6, { dur: 2 });
    if (kinds > 1) [66, 71, 75, 78].slice(0, kinds).forEach((note, i) => { const t = B(3.7) + i * 0.11 + 0.04; tap(t, note + 12, 0.46, { pan: 0.3 * (i - (kinds - 1) / 2), hum: 0.3 }); piano(t, note, 0.32, { dur: 0.9 }); });
  },

  heroes({ tap, vibe, piano, bed, run }, { list = 0, off = 0, heroes = 0, wide = 0, stop }) {
    if (wide) { bed('wall', 0); [78, 80, 85, 90, 92].forEach((note, i) => tap(B(0.6 + 0.62 * i), note, 0.26, { pan: [0, 0.45, 0.3, -0.45, 0][i], dur: 0.4, space: FAR })); } else bed('bands', 0, list / B(1)); // 돋보기가 사진들 위를 지나갈 때
    run(list, stop, 'look1', ...(heroes > 2 ? ['look2'] : []), 'look3'); vibe(list, 78, 0.4, { dur: 1 }); piano(list + B(1.9), 59, 0.5, { dur: 2 });
    [90, 85, 82, 78, 73].slice(0, heroes).forEach((note, i) => tap(off + 0.42 + i * 0.09, note, 0.52 - 0.04 * i, { pan: -0.4 + 0.2 * i, hum: 0.3, dur: 1 })); // 사진이 제자리에 내려앉을 때
    [83, 87, 90, 87, 83].slice(0, heroes).forEach((note, i) => tap(list + B(1.9 + i * 0.5), note, 0.3, { pan: 0.4 - 0.2 * i, space: FAR, hum: 0.3 })); // 하나씩 살짝 뛸 때
  },

  // 육각형이 퍼져 나갈 때마다 잔이 작게 울리다가, 마지막 셋이 차례로 멈추며 또렷해지고, 갈래가 뻗는 박에 연주가 돌아온다
  taste({ tap, piano, bed, run }, { stop, rings = [], grow = 0 }) {
    bed('bands', 0, 1.5); bed('taste', B(1.5), undefined, 1.5); run(B(3.5), stop, 'globe1', 'globe2');
    rings.forEach((at, i) => { const last = i - rings.length + 3; if (last < 0) tap(at + 0.1, [78, 83, 80, 85][i % 4], 0.24, { pan: 0.35 * (i % 2 ? 1 : -1), dur: 0.5, space: FAR }); else tap(at + 0.5, [90, 87, 83][last], 0.42, { pan: [-0.3, 0.3, 0][last], hum: 0.35 }); });
    tap(grow, 80, 0.7, { hum: 0.4, dark: 0.8 }); piano(grow, 61, 0.6, { dur: 1.6 });
    [68, 73, 76, 80, 85, 88].forEach((note, i) => { const t = grow + 0.1 + i * 0.09, pan = [0, 0.45, 0.35, 0, -0.35, -0.45][i]; tap(t, note, 0.5 - 0.02 * i, { pan, hum: 0.4, long: 2.4 }); piano(t, note - 12, 0.4, { dur: 1.6, pan: pan * 0.6 }); }); // 갈래가 뻗는 쪽에서
    tap(grow + 0.86, 83, 0.4, { hum: 0.3, dur: 1 });
  },

  // 가장 넓게 열린 채 이어진다
  card({ tap, piano, bed }) {
    bed('finale', 0); bed('bloom', 0); tap(B(2), 85, 0.7, { hum: 0.4 }); piano(B(2), 66, 0.5, { dur: 1.4 }); tap(B(4), 87, 0.36, { pan: -0.35, hum: 0.4, space: FAR });
  },

  // 이름표가 올라오는 동안 숨을 들이쉬고, 로고가 다 커지는 순간 잔이 부딪힌다
  outro({ tap, bed }) {
    bed('logo', 0); tap(0, 90, 0.4, { pan: 0.35, hum: 0.3 }); tap(B(2.5), 83, 0.5, { hum: 0.4 }); tap(B(3.5), 95, 0.24, { hum: 0.4, space: FAR });
  },
};

// 영상 한 편의 악보. scenes: 영상에 나오는 차례대로(film.ts)
export function makeScore(scenes: Pick<Shown, 'id' | 'at' | 'long' | 'cues'>[], stars: Star[]): Note[] {
  return scenes.flatMap(({ id, at, long, cues }, i) => {
    const k = kit(at), next = scenes[i + 1]?.id, stop = next === 'card' ? long - GASP : long;
    SCORES[id](k, { ...cues, long, next, stop }, stars);
    if (next === 'card') k.bed('rise', stop);
    return k.notes;
  });
}
