// 바틀 길잡이를 잡아 옮기기 — 손을 따라가고 놓으면 멎는 움직임, 옮긴 자리 기억, 누르기와 끌기 구분, 말풍선. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act, useState } from 'react';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import { AccessibilityInfo, Animated } from '../auth/stubs/react-native.mjs';

AccessibilityInfo.isReduceMotionEnabled = async () => false; // 움직임이 켜진 기기

// 화면이 그려지는 순간을 시험이 하나씩 넘긴다
const waiting = new Map();
let ids = 0, clock = 0;
globalThis.requestAnimationFrame = (f) => { waiting.set(++ids, f); return ids; };
globalThis.cancelAnimationFrame = (id) => { waiting.delete(id); };
const frames = (n = 1) => act(async () => { for (let i = 0; i < n; i++) { clock += 1000 / 60; const all = [...waiting.values()]; waiting.clear(); all.forEach((f) => f(clock)); } });

const { findProps, mount, settle, text, unmount } = await import('./mount.mjs');
const { SkyBuddy } = await import('../../src/components/buddy/SkyBuddy.tsx');
const { Bubble } = await import('../../src/components/buddy/Bubble.tsx');
const { says } = await import('../../src/components/buddy/lines.ts');
const { ahead, nearlyStill, outside, reach, settled, speed, step, still, toss } = await import('../../src/components/buddy/ride.ts');
const { hasMet, keepPlace, loadPlace } = await import('../../src/components/buddy/place.ts');
const { cornerSpot, roomFor, skySpot } = await import('../../src/components/buddy/spots.ts');
const { setLang } = await import('../../src/i18n/index.ts');

const W = 390, H = 844, HEADER = 48, BOTTOM = 14; // 테스트 화면의 크기와 여백
const SKY = skySpot(W, H, HEADER, BOTTOM), ROOM = roomFor(SKY, W, H, HEADER, BOTTOM, true);
const CORNER = cornerSpot(W, H, BOTTOM), SMALL_ROOM = roomFor(CORNER, W, H, HEADER, BOTTOM, false);
const MIDDLE = { left: ROOM.left, right: ROOM.right, top: ROOM.top, bottom: ROOM.bottom }, center = { x: (ROOM.left + ROOM.right) / 2, y: (ROOM.top + ROOM.bottom) / 2 };
const near = (a, b, by, at) => assert.ok(Math.abs(a - b) <= by, `${at} ${a} ≠ ${b}`);

beforeEach(async () => { setLang('ko'); asyncStore.__reset(); await loadPlace(); waiting.clear(); }); // 앞 시험에서 옮긴 자리를 잊는다
afterEach(async () => { await unmount(); setLang('en'); });

// ── 움직임 ──
// 놓은 뒤 다 멎을 때까지. 앱과 같은 순서로 셈한다(useHold.ts 의 frame)
function fly(b, room = MIDDLE, hz = 60) {
  toss(b);
  const slack = outside(b, room) > 0, seen = [{ x: b.x, y: b.y }];
  let goal = null, bump = 0, t = 0;
  for (; t < 8; t += 1 / hz) {
    bump = Math.max(bump, step(b, 1 / hz, room, { goal, slack })); seen.push({ x: b.x, y: b.y });
    if (!goal && nearlyStill(b, room)) goal = ahead(b, room);
    if (goal && settled(b, goal)) break;
  }
  return { goal, bump, t, seen };
}
const thrown = (at, vx, vy) => Object.assign(still(at), { vx, vy });

test('손을 바로 따라가며, 끌려가는 반대쪽으로 처지고 움직이는 쪽으로 늘어난다', () => {
  const go = (dx, dy, secs = 0.3) => { const b = still(center), hand = { ...center }; for (let i = 0; i < secs * 60; i++) { hand.x += dx / 60; hand.y += dy / 60; step(b, 1 / 60, MIDDLE, { hand }); } return { b, hand }; };
  for (const [dx, dy] of [[300, 0], [-300, 0], [0, 300], [0, -300], [260, 260], [260, -260]]) {
    const { b, hand } = go(dx, dy), at = `${dx},${dy}`;
    assert.ok(Math.hypot(b.x - hand.x, b.y - hand.y) < 8, `${at} 손에서 떨어지지 않는다`);
    assert.equal(Math.sign(Math.round(b.lean)), Math.sign(dx), `${at} 기운 쪽`);
    if (!dy) assert.ok(b.flat > 0.01, `${at} 가로로 늘어난다`);
    else if (!dx) assert.ok(b.flat < -0.05, `${at} 세로로 늘어난다`);
    else assert.equal(Math.sign(b.slant), Math.sign(dx * dy), `${at} 비스듬히 늘어난다`);
  }
  const { b, hand } = go(300, 0);
  for (let i = 0; i < 120; i++) step(b, 1 / 60, MIDDLE, { hand });
  assert.ok(Math.abs(b.lean) < 0.5 && Math.abs(b.slant) < 0.01, '손이 멈추면 흔들리다 바로 선다');
});

test('범위 밖으로 끌면 갈수록 덜 따라간다 — 옆은 조금, 위아래는 넉넉히', () => {
  assert.deepEqual(reach(center, MIDDLE), center);
  let last = MIDDLE.right;
  for (let d = 0; d <= 400; d += 10) {
    const { x, y } = reach({ x: MIDDLE.right + d, y: center.y }, MIDDLE);
    assert.ok(x >= last - 1e-9 && x - MIDDLE.right <= Math.min(d, 60) && y === center.y, `${d} ${x}`);
    last = x;
  }
  assert.ok(MIDDLE.top - reach({ x: center.x, y: MIDDLE.top - 600 }, MIDDLE).y < 140);
  assert.ok(reach({ x: center.x, y: MIDDLE.bottom + 100 }, MIDDLE).y - MIDDLE.bottom > 30);
});

test('어떻게 던져도 몇 초 안에 범위 안에 멎고, 몸이 화면 밖으로 사라지지 않는다', () => {
  for (const [vx, vy] of [[0, 0], [400, 0], [-900, 300], [5000, 0], [0, -5000], [2400, 2400], [-3000, 1200]]) for (const at of [center, { x: MIDDLE.left, y: MIDDLE.top }, { x: MIDDLE.right + 50, y: center.y }, { x: center.x, y: MIDDLE.top - 120 }]) {
    const b = thrown(at, vx, vy), { goal, t, seen } = fly(b), name = `${vx},${vy} @ ${Math.round(at.x)},${Math.round(at.y)}`;
    assert.ok(goal && t < 3.5, `${name} ${t}초`);
    near(outside(b, MIDDLE), 0, 0.5, name); near(Math.hypot(b.x - goal.x, b.y - goal.y), 0, 0.5, name);
    assert.ok(seen.every((p) => outside(p, MIDDLE) < 150 && p.x > 0 && p.x < W), `${name} 화면 안`);
  }
});

test('벽에 부딪치면 살짝 튀고 그 빠르기를 알려 준다. 밖에서 놓으면 튀지 않고 가장자리로 돌아온다', () => {
  const hit = thrown(center, 1500, 0), a = fly(hit);
  assert.ok(a.bump > 260 && a.goal.x < MIDDLE.right - 2, `${a.bump} ${a.goal.x}`);
  assert.equal(fly(thrown(center, 200, 0)).bump, 0, '벽까지 가지 않았다');
  for (const from of [{ x: MIDDLE.right + 55, y: center.y }, { x: center.x, y: MIDDLE.top - 130 }]) {
    const { goal, seen } = fly(still(from));
    near(Math.hypot(goal.x - Math.min(from.x, MIDDLE.right), goal.y - Math.max(from.y, MIDDLE.top)), 0, 4, '가장자리');
    seen.forEach((p, i) => assert.ok(!i || Math.hypot(p.x - from.x, p.y - from.y) >= Math.hypot(seen[i - 1].x - from.x, seen[i - 1].y - from.y) - 1.5, '되돌아 튀어 나가지 않는다'));
  }
});

test('전환 버튼 쪽으로 던지거나 그 위에서 놓아도, 버튼을 가리지 않는 자리에 멎는다', () => {
  const over = (p) => p.x < SMALL_ROOM.ledge.x - 0.5 && p.y > SMALL_ROOM.ledge.y + 0.5; // 버튼과 겹치는 자리
  for (const hz of [30, 60, 120]) for (const [vx, vy] of [[0, 0], [-500, 0], [-1700, 0], [-5000, 40], [0, 1700], [-1200, 1200], [900, 0]]) {
    for (const at of [CORNER, { x: SMALL_ROOM.left, y: SMALL_ROOM.ledge.y - 60 }, { x: 60, y: CORNER.y }, { x: SMALL_ROOM.ledge.x - 12, y: CORNER.y + 30 }, { x: 20, y: H }]) {
      const b = thrown(at, vx, vy), { goal, t, seen } = fly(b, SMALL_ROOM, hz), name = `${hz}Hz ${vx},${vy} @ ${Math.round(at.x)},${Math.round(at.y)}`;
      assert.ok(goal && t < 3.5, `${name} ${t}초`);
      assert.ok(!over(b) && !over(goal), `${name} 버튼 위 ${b.x},${b.y}`);
      near(outside(b, SMALL_ROOM), 0, 0.5, name);
      assert.ok(seen.every((p) => Number.isFinite(p.x + p.y) && p.x > -40 && p.x < W + 40 && p.y < H + 60), `${name} 화면 안`);
    }
  }
  // 들고 있는 동안은 버튼 위로도 손을 따라간다
  const hand = { x: 65, y: CORNER.y - 4 }, held = still(CORNER);
  for (let i = 0; i < 60; i++) step(held, 1 / 60, SMALL_ROOM, { hand });
  near(Math.hypot(held.x - hand.x, held.y - hand.y), 0, 1, '손');
});

test('화면이 느려도(30Hz) 빨라도(120Hz) 같은 자리에 멎는다', () => {
  for (const [vx, vy] of [[500, -200], [-1500, 900]]) {
    const [slow, usual, fast] = [30, 60, 120].map((hz) => fly(thrown(center, vx, vy), MIDDLE, hz).goal);
    for (const g of [slow, fast]) near(Math.hypot(g.x - usual.x, g.y - usual.y), 0, 14, `${vx},${vy}`);
  }
  assert.ok(speed(thrown(center, 3, 4)) === 5);
});

// ── 화면 ──
let props, opened;
const Sky = () => {
  const [p, set] = useState({ show: true, sky: true, empty: true });
  props = (next) => act(async () => { set((was) => ({ ...was, ...next })); });
  return React.createElement(SkyBuddy, { ...p, onOpen: () => { opened++; } });
};
// 나타나는 동안은 시계를 빨리 감는다
async function swiftly(go, ms) {
  const real = globalThis.setTimeout;
  globalThis.setTimeout = (f, wait = 0, ...rest) => real(f, wait / 20, ...rest);
  try { await go(); await settle(ms); } finally { globalThis.setTimeout = real; }
}
const start = () => { opened = 0; return swiftly(() => mount(Sky), 1800); };
const guide = () => findProps((p) => p.onLongPress && p.accessibilityLabel === '바틀 길잡이');
const pan = () => findProps((p) => p.onPanResponderGrant);
// 처음 자리에서 옮겨진 만큼
const moved = () => { const v = findProps((p) => [].concat(p.style ?? []).some((s) => s?.transform?.length === 2 && s.transform[0].translateX instanceof Animated.Value)); const { transform: [x, y] } = [].concat(v.style).find((s) => s?.transform); return { x: x.translateX._v, y: y.translateY._v }; };
const saved = () => JSON.parse(asyncStore.store.get('bu-guide-place') ?? 'null');
const startled = () => says('grab', { empty: true, picks: [], met: true, hour: 12 }).some((t) => text().includes(t)); // 잡혀서 외치는 중
// 손가락 하나. 네이티브가 알려 주는 순서 그대로 부른다
const finger = (x, y) => {
  const e = (px, py) => { const t = { identifier: 7, pageX: px, pageY: py }; return { nativeEvent: { ...t, touches: [t] } }; };
  let at = { x, y }, grip = null; // 지금 자리, 끌기로 넘어간 자리(여기서부터 따라간다)
  return {
    down: () => act(async () => { guide().onPressIn(e(x, y)); }),
    long: () => act(async () => { guide().onLongPress(e(x, y)); }),
    async to(nx, ny, n = 12) {
      const from = at;
      for (let i = 1; i <= n; i++) {
        at = { x: from.x + ((nx - from.x) * i) / n, y: from.y + ((ny - from.y) * i) / n };
        await act(async () => {
          if (grip) pan().onPanResponderMove(e(at.x, at.y));
          else if (pan().onMoveShouldSetPanResponderCapture(e(at.x, at.y), { dx: at.x - x, dy: at.y - y })) { grip = at; pan().onPanResponderGrant(e(at.x, at.y)); guide().onPressOut(e(at.x, at.y)); }
        });
        await frames(1);
      }
    },
    up: () => act(async () => { if (grip) pan().onPanResponderRelease(e(at.x, at.y)); else { guide().onPress(e(at.x, at.y)); guide().onPressOut(e(at.x, at.y)); } }),
    get held() { return !!grip; },
    get pulled() { return { x: at.x - grip.x, y: at.y - grip.y }; },
  };
};

test('짧게 누르면 리스트가 열리고, 끌면 열리지 않고 옮겨진다. 놓은 자리를 기억하고 거기서 다시 잡힌다', async () => {
  await start();
  const tap = finger(SKY.x, SKY.y);
  await tap.down(); await tap.to(SKY.x + 4, SKY.y + 3, 2); await tap.up();
  assert.deepEqual([opened, tap.held, saved()], [1, false, null], '조금 움직이며 누른 것은 누르기');
  assert.deepEqual(moved(), { x: 0, y: 0 });

  const drag = finger(SKY.x, SKY.y);
  await drag.down(); await drag.to(SKY.x + 60, SKY.y - 40); await frames(30); await settle();
  assert.ok(drag.held && startled(), '잡히면 놀란다');
  near(moved().x, drag.pulled.x, 0.5, '손을 따라'); near(moved().y, drag.pulled.y, 0.5, '손을 따라');
  assert.equal(saved(), null, '놓기 전에는 저장하지 않는다');
  await drag.up(); await frames(90); await settle(140);
  const first = moved();
  near(first.x, drag.pulled.x, 0.5, '놓은 자리'); near(first.y, drag.pulled.y, 0.5, '놓은 자리');
  assert.equal(waiting.size, 0, '다 멎으면 셈을 멈춘다');
  assert.ok(!startled() && opened === 1, '놓이면 외치던 말을 거둔다');
  near(saved().empty[0], (SKY.x + first.x - ROOM.left) / (ROOM.right - ROOM.left), 0.01, '범위 안의 비율');

  const again = finger(SKY.x + first.x, SKY.y + first.y);
  await again.down(); await again.to(SKY.x + first.x - 50, SKY.y + first.y); await frames(30);
  near(moved().x, first.x + again.pulled.x, 0.5, '옮긴 자리에서 이어서'); near(moved().y, first.y, 0.5, '옮긴 자리에서 이어서');
  await again.up(); await frames(120);
  assert.equal(opened, 1);
});

test('지그시 누르고 있으면 잡히고, 그대로 떼면 제자리에 내려앉는다. 리스트는 열리지 않는다', async () => {
  await start();
  const f = finger(SKY.x, SKY.y);
  await f.down(); await f.long(); await frames(20); await settle();
  assert.ok(startled());
  // 길게 누른 뒤에 떼면 onPress 는 오지 않는다
  await act(async () => { guide().onPressOut(); }); await frames(90); await settle(140);
  near(Math.hypot(moved().x, moved().y), 0, 1, '제자리');
  assert.ok(opened === 0 && !startled());
});

test('던져져 미끄러지는 중에 누르면 붙잡는다 — 리스트를 열지 않는다', async () => {
  await start();
  const f = finger(SKY.x, SKY.y);
  await f.down(); await f.to(SKY.x - 90, SKY.y, 6); await f.up(); await frames(3);
  const at = moved();
  assert.ok(at.x < -60 && waiting.size === 1, '미끄러지는 중');
  await act(async () => { guide().onPressIn(); }); await frames(20);
  near(moved().x, at.x, 1, '그 자리에 붙잡힌다');
  await act(async () => { guide().onPress(); guide().onPressOut(); }); await frames(90);
  assert.equal(opened, 0);
  await act(async () => { guide().onPressIn(); guide().onPress(); guide().onPressOut(); });
  assert.equal(opened, 1, '멎은 뒤에는 평소처럼 열린다');
});

test('범위 밖으로 끌어도 가장자리에 놓인다. 별이 없는 하늘과 생긴 하늘의 자리는 따로 기억한다', async () => {
  await start();
  const f = finger(SKY.x, SKY.y);
  await f.down(); await f.to(SKY.x + 400, SKY.y - 700, 20); await frames(20);
  assert.ok(SKY.x + moved().x < ROOM.right + 60 && SKY.y + moved().y > ROOM.top - 140, '끝에서 버틴다');
  await f.up(); await frames(150);
  near(SKY.x + moved().x, ROOM.right, 1, '오른쪽 끝'); near(SKY.y + moved().y, ROOM.top, 1, '위쪽 끝');

  await props({ show: false }); await props({ empty: false }); await swiftly(() => props({ show: true }), 900);
  assert.deepEqual(moved(), { x: 0, y: 0 }, '별이 생긴 하늘에서는 처음 자리(오른쪽 아래)');
  const g = finger(CORNER.x, CORNER.y);
  await g.down(); await g.to(CORNER.x - 120, CORNER.y - 90); await frames(20); await g.up(); await frames(120);
  near(moved().x, g.pulled.x, 0.5, '작은 길잡이도 옮긴다'); near(moved().y, g.pulled.y, 0.5, '작은 길잡이도 옮긴다');
  assert.deepEqual(saved().empty.map((v) => +v.toFixed(2)), [1, 0]);
  near(saved().stars[1], (CORNER.y + moved().y - SMALL_ROOM.top) / (SMALL_ROOM.bottom - SMALL_ROOM.top), 0.01, '별이 생긴 하늘');
});

test('두 손가락으로 잡았다가 하나를 떼도 건너뛰지 않고 남은 손가락을 따라간다', async () => {
  await start();
  const f = finger(SKY.x, SKY.y);
  await f.down(); await f.to(SKY.x + 40, SKY.y);
  const move = (...touches) => act(async () => { const all = touches.map(([identifier, pageX, pageY]) => ({ identifier, pageX, pageY })); pan().onPanResponderMove({ nativeEvent: { ...all.at(-1), touches: all } }); });
  await move([7, SKY.x + 40, SKY.y], [8, SKY.x - 60, SKY.y + 20]); await frames(20);
  const both = moved();
  near(both.x, f.pulled.x, 0.5, '먼저 댄 손가락만 따른다');
  await move([8, SKY.x - 60, SKY.y + 20]); await frames(20);
  near(moved().x, both.x, 0.5, '건너뛰지 않는다');
  await move([8, SKY.x - 30, SKY.y]); await frames(20);
  near(moved().x, both.x + 30, 0.5, '남은 손가락'); near(moved().y, both.y - 20, 0.5, '남은 손가락');
  await f.up(); await frames(90);
});

test('들고 있는 동안 화면이 물러나면 그 자리에 놓인다. 나타나는 중에는 잡히지 않는다', async () => {
  await start();
  const f = finger(SKY.x, SKY.y);
  await f.down(); await f.to(SKY.x + 40, SKY.y + 30); await frames(20);
  await props({ show: false }); await frames(90);
  assert.equal(guide(), null);
  near(saved().empty[0], (SKY.x + f.pulled.x - ROOM.left) / (ROOM.right - ROOM.left), 0.01, '저장');
  assert.ok(!startled(), '말도 거둔다');

  await props({ show: true });
  const early = finger(SKY.x, SKY.y);
  await early.down(); await early.to(SKY.x - 40, SKY.y);
  assert.equal(early.held, false);
  await settle(420);
  const late = finger(SKY.x, SKY.y);
  await late.down(); await late.to(SKY.x - 40, SKY.y); await late.up(); await frames(1);
  assert.ok(late.held);
  await unmount();
  assert.equal(waiting.size, 0, '화면이 없어지면 셈도 멈춘다');
});

test('다시 켜면 옮긴 자리에 있다. 저장된 값이 이상하면 처음 자리', async () => {
  asyncStore.store.set('bu-guide-place', JSON.stringify({ empty: [0, 1] }));
  await loadPlace(); await mount(Sky); await settle();
  near(moved().x, ROOM.left - SKY.x, 1e-6, '왼쪽 끝'); near(moved().y, ROOM.bottom - SKY.y, 1e-6, '아래쪽 끝');
  for (const odd of ['{', '[]', '{"empty":[2,0]}', '{"empty":"x"}', '{"empty":[0.5]}', '{"empty":[null,0]}']) for (const was of ['{}', odd]) { // 비운 다음 읽는다
    asyncStore.store.set('bu-guide-place', was);
    await act(async () => { await loadPlace(); });
    assert.deepEqual(moved(), { x: 0, y: 0 }, odd);
  }
  asyncStore.failSetKeys.add('bu-guide-place');
  await act(async () => { keepPlace(true, SKY, ROOM); });
  await settle(); near(moved().x, 0, 1e-6, '저장하지 못해도 이번에는 그 자리');
});

test('처음 만난 사람에게는 자기소개를 하고, 다시 켜면 인사만 한다', async () => {
  const heard = (all) => all.some((t) => text().includes(t)), hello = () => heard(['저는 바틀 길잡이예요', '추천 바틀은 저를 누르면']);
  const now = { empty: true, picks: [], met: true, hour: new Date().getHours(), guest: true };
  await start();
  assert.ok(hello() && hasMet(), text());
  await unmount(); await loadPlace(); await start();
  assert.ok(!hello() && heard([...says('greet', now), ...says('chat', now)]), text());
});

test('말이 놓이는 사이에 또 바뀌면 옛 말을 피우지 않고 새 말로 넘어간다', async () => {
  const { spring, timing } = Animated;
  let going = null, say; // 지금 도는 움직임. 새 움직임이 시작되면 앞의 것은 멈춘다
  const run = (_v, { toValue }) => ({ start(done) { const was = going; going = { toValue, done }; was?.done?.({ finished: false }); }, stop() {} });
  const finish = () => act(async () => { const g = going; going = null; g.done?.({ finished: true }); });
  const Host = () => { const [v, set] = useState('하나'); say = (t) => act(async () => { set(t); }); return React.createElement(Bubble, { say: v, x: 195, w: W, small: false, press: {} }); };
  const laid = (width = 120) => act(async () => { findProps((p) => p.onLayout).onLayout({ nativeEvent: { layout: { width } } }); });
  Animated.spring = run; Animated.timing = run;
  try {
    await mount(Host);
    await laid(); assert.equal(going.toValue, 1); await finish();
    await say('둘'); assert.ok(going.toValue === 0 && text() === '하나', '먼저 접는다'); await finish();
    assert.ok(text() === '둘' && !going, '너비를 재기 전에는 피우지 않는다');
    await say('셋'); assert.equal(going.toValue, 0);
    await laid(); assert.equal(going.toValue, 0, '늦게 잰 "둘"은 피우지 않는다');
    await finish(); assert.equal(text(), '셋');
    await laid(); assert.equal(going.toValue, 1); await finish();
    await say(null); await finish(); assert.equal(text(), '');
  } finally { Object.assign(Animated, { spring, timing }); }
});
