// 길잡이의 몸짓 — 기분 좋게 취한 별이라 살랑살랑 흔들리고, 눈이 스르르 감기고, 가끔 딸꾹한다. 모두 네이티브 드라이버로 움직인다.
// 길잡이는 앱에 하나뿐이라 움직이는 값도 한 벌만 둔다. 우주 화면과 탐색 탭이 같은 값을 보고 그려, 자리를 넘겨받는 순간에도 자세가 이어진다.
import { useEffect } from 'react';
import { Animated, Easing } from 'react-native';
import { ease, motionReduced } from '../Motion';
import { clamp } from '../welcome/layout';
import { speed } from './ride';
import type { Body } from './ride';

export const FRAMES = 16, COLS = 4, REST = 6; // 팔을 든 정도를 나눠 그린 그림의 수와 배치, 쉬는 자세(scripts/render-guide.mjs 와 맞춘다)
const UP = FRAMES - 1, CHEER = 12; // 한 팔을 끝까지 든 자세, 두 팔을 함께 든 자세(더 들면 별 모양이 흐려진다)
const OPEN = 0.93, SAY = 0.72; // 쉬는 얼굴 — 눈을 뜬 정도와 입을 벌린 정도(끝까지가 1)

const value = (v: number) => new Animated.Value(v);
export const pose = {
  float: value(0), breath: value(0), sway: value(0), // 되풀이하는 0 → 1
  squash: value(0), // + 납작하게 눌림, − 길게 늘어남
  tilt: value(0), // 고개를 기울인 정도(−1 ~ 1)
  left: value(REST), right: value(REST), // 두 팔을 든 정도(그림 번호)
  lookX: value(0), lookY: value(0), // 보는 쪽(−1 ~ 1)
  lid: value(OPEN), joy: value(0), // 눈을 뜬 정도(거의 감으면 지그시 감은 눈이 된다), 웃는 눈
  mouth: value(SAY), gasp: value(0), // 벌린 입(다물면 미소), 놀라 오므린 입
  hop: value(0), // 제자리에서 튀어 오른 정도
  fizz: value(0), // 머리에서 기포가 솟아 흩어질 때까지 0 → 1
  lift: value(0), // 잡혀서 들린 정도
  lean: value(0), // 끌려가며 뒤로 처진 각도
  pull: value(0), aim: value(0), // 말랑하게 늘어난 정도와 늘어난 쪽(도)
};

const smooth = Easing.inOut(Easing.quad);
const to = (v: Animated.Value, toValue: number, duration: number, easing = ease.out, delay = 0) => Animated.timing(v, { toValue, duration, easing, delay, useNativeDriver: true });
const bounce = (v: Animated.Value, toValue: number, bounciness = 14, speed = 13) => Animated.spring(v, { toValue, bounciness, speed, useNativeDriver: true });
const { sequence } = Animated;
// 한 값에 다른 몸짓이 끼어들어도 나머지 부위는 하던 몸짓을 마친다(기본값은 하나가 멈추면 모두 멈춘다)
const parallel = (all: Animated.CompositeAnimation[]) => Animated.parallel(all, { stopTogether: false });

// 말하거나 날아다니는 몸짓을 하는 동안(ms)에는 혼자 졸거나 둘러보지 않는다
let until = 0;
const busy = (ms: number) => { until = Math.max(until, Date.now() + ms); };
// 졸고 있었으면 눈을 뜬다. 웃는 눈으로 바뀔 때는 그 눈이 덮은 다음에(late) 뒤에서 뜬다
const wake = (late = 0) => to(pose.lid, OPEN, 130, smooth, late);

export function blink(twice = false) {
  const once = () => [to(pose.lid, 0, 70, smooth), to(pose.lid, OPEN, 130, smooth)];
  sequence(twice ? [...once(), ...once()] : once()).start();
}
// 취기에 눈이 스르르 감겼다가, 잠깐 뒤에 다시 뜬다
function drowse(side: number) {
  parallel([
    sequence([to(pose.lid, 0, 560, smooth), to(pose.lid, OPEN, 330, smooth, 900)]),
    sequence([to(pose.mouth, 0, 260, smooth, 300), to(pose.mouth, SAY, 260, smooth, 940)]),
    sequence([to(pose.tilt, side * 0.4, 760, smooth), to(pose.tilt, 0, 620, smooth, 620)]),
  ]).start();
}
// 머리에서 기포가 보글보글 솟는다. 날아다닐 때는 도착해서 말풍선이 피기 전에 흩어지도록 더 빠르다
export const FIZZ_MS = 1600;
const TRAIL_MS = 1000;
function fizz(ms: number, delay = 0) {
  pose.fizz.setValue(0);
  to(pose.fizz, 1, ms, Easing.linear, delay).start();
}
// 딸꾹 — 움찔했다가 톡 튀어 오르고, 멋쩍은 듯 눈을 감는다. 앞의 말풍선이 접히는 동안 움찔하고, "딸꾹!"이 피어날 때 튄다
export function hiccup() {
  if (motionReduced()) return;
  busy(1800);
  fizz(FIZZ_MS, 190);
  parallel([
    sequence([to(pose.squash, 0.55, 120, smooth), to(pose.squash, -0.62, 110), to(pose.squash, 0, 230, smooth), to(pose.squash, 0.6, 70, smooth, 10), bounce(pose.squash, 0)]),
    sequence([to(pose.hop, 1, 180, Easing.out(Easing.quad), 140), to(pose.hop, 0, 180, Easing.in(Easing.quad))]),
    ...[pose.left, pose.right].map((arm) => sequence([to(arm, CHEER, 140, ease.out, 120), to(arm, REST, 340, smooth, 140)])),
    sequence([to(pose.lid, 1.06, 80, smooth, 120), to(pose.lid, 0, 160, smooth, 340), to(pose.lid, OPEN, 300, smooth, 800)]),
    sequence([to(pose.gasp, 1, 40, smooth, 120), to(pose.gasp, 0, 60, smooth, 380)]),
    to(pose.mouth, SAY, 100), to(pose.lookX, 0, 120), to(pose.lookY, 0, 120), to(pose.tilt, 0, 160),
  ]).start();
}
function glance(x: number, y: number, hold: number) {
  const turn = (a: number, b: number, ms: number) => [to(pose.lookX, a, ms, smooth), to(pose.lookY, b, ms, smooth), to(pose.tilt, a * 0.55, ms * 1.3, smooth)];
  parallel([...turn(x, y, 260), sequence([Animated.delay(hold), parallel(turn(0, 0, 320))])]).start();
}
// 오른팔을 들어 좌우로 흔든다
export function wave() {
  if (motionReduced()) return;
  busy(1200);
  const swing = [UP, 9, UP, 9, UP].map((f, i) => to(pose.right, f, i ? 150 : 220, smooth));
  parallel([
    sequence([...swing, to(pose.right, REST, 300, smooth)]),
    sequence([to(pose.tilt, -0.8, 260, smooth), to(pose.tilt, -0.8, 560), to(pose.tilt, 0, 360, smooth)]),
  ]).start();
}
// 말풍선이 뜨는 동안 입을 오물거리고 말풍선을 쳐다본다 — 머리 위에 뜨면 올려다보고, 옆에 뜨면(beside) 그쪽으로 고개를 돌린다
export function speak(beside = false) {
  if (motionReduced()) return;
  busy(1300);
  wake().start();
  const ms = 760, words = Array.from({ length: 4 }, (_, i) => [to(pose.mouth, i % 2 ? 0.8 : 1, 85, smooth), to(pose.mouth, 0.3, 105, smooth)]).flat();
  sequence([...words, to(pose.mouth, SAY, 110, smooth)]).start();
  const [turn, by] = beside ? [pose.lookX, 0.85] : [pose.lookY, 0.55];
  sequence([to(turn, by, 200, smooth), to(turn, by, ms), to(turn, 0, 320, smooth)]).start();
  if (beside) sequence([to(pose.tilt, 0.5, 260, smooth), to(pose.tilt, 0.5, ms - 60), to(pose.tilt, 0, 360, smooth)]).start();
}
// 오른쪽 아래에서 날아오는 별들을 바라보며, 두 팔을 벌리고 기다린다(ms 동안). 받아 들면 cheer 로 이어진다
export function reach(ms: number) {
  if (motionReduced()) return;
  busy(ms + 240);
  const watch = (v: Animated.Value, at: number) => sequence([to(v, at, 240, smooth), to(v, at, Math.max(0, ms - 240)), to(v, 0, 240, smooth)]);
  parallel([
    watch(pose.lookX, 0.75), watch(pose.lookY, -0.8), watch(pose.tilt, 0.5),
    to(pose.left, 10, 300, smooth), to(pose.right, 10, 300, smooth), wake(), to(pose.mouth, 1, 240),
  ]).start();
}
// 제자리에서 폴짝 — 웅크렸다 튀어 오르며 두 팔을 번쩍 들고 웃는다
export function cheer() {
  if (motionReduced() || airborne || held) return;
  busy(900);
  fizz(TRAIL_MS, 90);
  parallel([
    sequence([to(pose.squash, 0.6, 100), to(pose.squash, -0.6, 110), to(pose.squash, 0, 230, smooth), to(pose.squash, 0.6, 70, smooth), bounce(pose.squash, 0)]),
    sequence([to(pose.hop, 1, 180, Easing.out(Easing.quad), 90), to(pose.hop, 0, 180, Easing.in(Easing.quad))]),
    ...[pose.left, pose.right].map((arm) => sequence([to(arm, CHEER, 150, ease.out, 80), to(arm, REST, 340, smooth, 150)])),
    sequence([to(pose.joy, 1, 110), to(pose.joy, 0, 200, ease.out, 640)]),
    wake(100), to(pose.gasp, 0, 60), to(pose.mouth, SAY, 100),
  ]).start();
}
// 세 별이 모인 자리에서 톡 태어난다 — 처음부터 두 팔을 들고 웃고 있다. 다 나오면 land 로 푼다
export function born() {
  if (motionReduced()) return;
  busy(900);
  fizz(TRAIL_MS, 120);
  parallel([to(pose.left, CHEER, 60), to(pose.right, CHEER, 60), to(pose.joy, 1, 60), to(pose.mouth, SAY, 60), wake(60)]).start();
}
// 누르고 있는 동안 움츠린다. 짧게 누르면 뛰어오른 뒤에 손을 뗐다는 신호가 오므로, 떠 있는 동안의 rise 는 넘긴다
let airborne = false, held = false;
export const duck = () => { if (!motionReduced()) bounce(pose.squash, 0.85, 0, 40).start(); };
export const rise = () => { if (!motionReduced() && !airborne && !held) bounce(pose.squash, 0).start(); };
// 폴짝 — 두 팔을 번쩍 들고 웃으며 뛰어오르고, 기포가 보글 솟는다
export function leap() {
  if (motionReduced() || airborne) return;
  airborne = true;
  busy(900);
  fizz(TRAIL_MS, 30);
  parallel([
    to(pose.joy, 1, 90), wake(100), to(pose.mouth, 1, 130), to(pose.lookX, 0, 120), to(pose.lookY, 0, 120), to(pose.tilt, 0, 160),
    to(pose.left, CHEER, 150), to(pose.right, CHEER, 150),
    sequence([to(pose.squash, -0.75, 130), to(pose.squash, 0, 460, smooth)]),
  ]).start();
}
// 내려앉기 — 눌렸다 펴진다
export function land() {
  airborne = false;
  if (motionReduced()) return;
  parallel([
    sequence([to(pose.squash, 0.7, 90), bounce(pose.squash, 0)]),
    to(pose.left, REST, 260, smooth), to(pose.right, REST, 260, smooth), to(pose.mouth, SAY, 200),
    to(pose.joy, 0, 160, ease.out, 640),
  ]).start();
}
// 뛰어가다 말고 다른 탭으로 갔다 — 떠 있던 자세를 푼다
export const ground = () => { if (airborne) land(); };
// 팔을 벌리고 기포를 남기며 떠내려오는 자세. 도착하면 land 로 푼다
export function drop() {
  if (motionReduced()) return;
  busy(900);
  fizz(TRAIL_MS);
  parallel([to(pose.left, CHEER, 200), to(pose.right, CHEER, 200), wake(), to(pose.mouth, SAY, 160)]).start();
}

// 통통 뛰어간다(영상을 만드는 동안 막대 위에서) — 발이 닿을 때마다 눌렸다 튀어 오르고, 두 팔을 번갈아 들고, 가끔 눈웃음을 짓는다.
// 한 바퀴를 곡선 하나로 그려 네이티브가 되풀이하므로, 자바스크립트가 영상을 그리느라 바빠도 끊기지 않는다. 돌려받은 함수로 멈춘다
const STEP = 560;
export function march(): () => void {
  if (motionReduced()) return () => {};
  busy(600_000); // 가는 동안에는 혼자 졸거나 둘러보지 않는다
  const round = (v: Animated.Value, from: number, by: number, steps: number, curve: (k: number) => number) => { v.setValue(from); return Animated.loop(to(v, from + by, STEP * steps, curve)); };
  const bump = (k: number, a: number, peak: number, b: number) => (k <= a || k >= b ? 0 : smooth(k < peak ? (k - a) / (peak - a) : (b - k) / (b - peak))), turn = (k: number) => 0.5 - 0.5 * Math.cos(2 * Math.PI * k);
  const loops = [
    round(pose.hop, 0, 1.25, 1, (k) => (k < 0.22 ? 0 : 4 * ((k - 0.22) / 0.78) * (1 - (k - 0.22) / 0.78))), round(pose.squash, 0, 1, 1, (k) => 0.62 * bump(k, 0, 0.1, 0.27) - 0.42 * bump(k, 0.24, 0.42, 0.74)),
    round(pose.left, 4, 8, 2, turn), round(pose.right, 4, 8, 2, (k) => 1 - turn(k)), round(pose.tilt, 0, 0.42, 2, (k) => Math.sin(2 * Math.PI * k)),
    round(pose.joy, 0, 1, 8, (k) => Math.min(1, 6 * bump(k, 0.5, 0.64, 0.78))), round(pose.lid, OPEN, -OPEN, 5, (k) => bump(k, 0.92, 0.95, 0.99)), round(pose.fizz, 0, 1, 6, (k) => Math.min(1, (k * 6 * STEP) / FIZZ_MS)),
  ];
  loops.forEach((l) => l.start());
  parallel([to(pose.lookX, 0.55, 240, smooth), to(pose.lookY, 0.1, 240, smooth)]).start(); // 가는 쪽을 본다
  return () => { until = 0; loops.forEach((l) => l.stop()); STILL.forEach(([v, still]) => v.setValue(still)); };
}

// 잡혔다 — 깜짝 놀라 쭉 늘어나며 들린다. 이어서 매달린 팔과 눈길은 carry 가 움직인다
let thrill = false;
export function caught() {
  if (motionReduced()) return;
  held = true; thrill = false;
  parallel([
    bounce(pose.lift, 1, 11, 15),
    sequence([to(pose.squash, -0.85, 120), bounce(pose.squash, 0, 15, 10)]),
    sequence([to(pose.lid, 1.1, 70, smooth), to(pose.lid, OPEN, 200, smooth, 480)]),
    sequence([to(pose.gasp, 1, 50, smooth), to(pose.gasp, 0, 90, smooth, 520)]),
    to(pose.mouth, SAY, 90), to(pose.joy, 0, 80), to(pose.hop, 0, 120), to(pose.tilt, 0, 160),
  ]).start();
}
// 손에 매달려 가거나 놓여서 미끄러지는 매 순간. t 는 잡힌 뒤로 지난 시간(초) — 처음에는 팔을 버둥거리다가, 끌려가는 반대쪽으로 처진다
const gaze = { x: 0, y: 0 };
export function carry(b: Body, t: number, dt: number) {
  const s = Math.hypot(b.flat, b.slant);
  pose.lean.setValue(b.lean); pose.pull.setValue(s);
  if (s > 0.004) pose.aim.setValue((Math.atan2(b.slant, b.flat) * 90) / Math.PI);
  if (!held) return;
  const kick = 3 * Math.exp(-t / 0.55) * Math.sin(20 * t) + 0.8 * Math.sin(5.5 * t), side = 3 * clamp(b.vx / 700, -1, 1), down = 3 * clamp(b.vy / 700, -1, 1);
  pose.left.setValue(clamp(CHEER + kick - side + down, 0, UP)); pose.right.setValue(clamp(CHEER - kick + side + down, 0, UP));
  const k = 1 - Math.exp(-dt / 0.09);
  gaze.x += (clamp(b.vx / 420, -1, 1) - gaze.x) * k; gaze.y += (clamp(-b.vy / 420, -1, 1) - gaze.y) * k;
  pose.lookX.setValue(gaze.x); pose.lookY.setValue(gaze.y);
  // 빠르게 날면 신이 나서 웃는다
  const fast = speed(b);
  if (t > 0.35 && fast > (thrill ? 130 : 520) !== thrill) { thrill = !thrill; parallel([to(pose.joy, thrill ? 1 : 0, 140), to(pose.mouth, thrill ? 1 : SAY, 160)]).start(); }
}
// 놓인 자리에 툭 내려앉는다 — 폭신하게 눌렸다 펴지며 흐뭇하게 웃는다
export const SETTLE_MS = 150; // 발이 닿을 때까지
export function settle() {
  if (!held) return;
  held = false;
  parallel([
    to(pose.lift, 0, SETTLE_MS, Easing.in(Easing.quad)),
    sequence([to(pose.squash, -0.3, SETTLE_MS - 20, smooth), to(pose.squash, 0.85, 90), bounce(pose.squash, 0)]),
    to(pose.left, REST, 300, smooth), to(pose.right, REST, 300, smooth), to(pose.lookX, 0, 220, smooth), to(pose.lookY, 0, 220, smooth),
    to(pose.gasp, 0, 80), to(pose.lid, OPEN, 120), to(pose.mouth, SAY, 200),
    sequence([to(pose.joy, 1, 120), to(pose.joy, 0, 160, ease.out, 860)]),
  ]).start();
}

const STILL: [Animated.Value, number][] = [[pose.squash, 0], [pose.tilt, 0], [pose.left, REST], [pose.right, REST], [pose.lookX, 0], [pose.lookY, 0], [pose.lid, OPEN], [pose.joy, 0], [pose.mouth, SAY], [pose.gasp, 0], [pose.hop, 0], [pose.fizz, 0], [pose.lift, 0]];
function begin() {
  const loops = ([[pose.float, 4600], [pose.breath, 3300], [pose.sway, 5600]] as const).map(([v, ms]) => { v.setValue(0); return Animated.loop(to(v, 1, ms, Easing.linear)); });
  loops.forEach((l) => l.start());
  // 가만히 있을 때 — 눈을 깜빡이고, 자주 스르르 감고, 가끔 둘레를 둘러본다
  let timer: ReturnType<typeof setTimeout>;
  const next = (ms = 1700 + Math.random() * 2300) => {
    timer = setTimeout(() => {
      const left = until - Date.now();
      if (left > 0 && !held) { next(left + 300); return; }
      const dice = Math.random(), side = Math.random() < 0.5 ? -1 : 1;
      if (held) { if (!thrill) blink(); } else if (dice < 0.4) blink(dice < 0.1);
      else if (dice < 0.78) drowse(side);
      else { blink(); glance(side * (0.6 + Math.random() * 0.4), Math.random() - 0.35, 900 + Math.random() * 900); }
      next();
    }, ms);
  };
  next();
  return () => { clearTimeout(timer); loops.forEach((l) => l.stop()); STILL.forEach(([v, still]) => { v.stopAnimation(); v.setValue(still); }); };
}

// 길잡이가 보이는 동안만 살아 움직인다. 우주 화면에서 탐색 탭으로 넘어가는 순간에는 멈추지 않고, 물러날 때는 다 사라진 뒤에 멈춘다
let watching = 0, stop: (() => void) | null = null;
export function useLife(live: boolean) {
  useEffect(() => {
    if (!live || motionReduced()) return;
    watching++;
    stop ??= begin();
    return () => {
      watching--;
      setTimeout(() => { if (!watching && stop) { stop(); stop = null; } }, 260);
    };
  }, [live]);
}
