// 우주 화면의 3D 엔진 — 그리기만 흉내 내는 GL 로 실제 장면을 돌려, 바라보는 곳의 이름과 서서히 바뀌는 별·연결선을 살핀다. 실행: npm run test:state
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fakeGL } from '../auth/stubs/expo-gl.mjs';

globalThis.require = createRequire(new URL('../../src/three/places.ts', import.meta.url)); // 앱에서는 Metro 가 읽어 주는 지도 JSON
let clock = 1000, queue = [];
performance.now = () => clock;
globalThis.requestAnimationFrame = (f) => queue.push(f);
globalThis.cancelAnimationFrame = () => { queue = []; };
console.log = () => {}; // 엔진이 남기는 첫 프레임 기록

const { UniverseEngine } = await import('../../src/three/UniverseEngine.ts');
const { nameBox, nameWidth } = await import('../../src/three/nearNames.ts');
const { BU } = await import('../../src/data/bottles.ts');
const { bus } = await import('../../src/lib/events.ts');
const { Platform } = await import('react-native');

const W = 402, H = 874, AREA = { top: 194, bottom: 690, hole: { left: 316, right: 402, top: 640, bottom: 760 } };
const KINDS = [['whisky', 'peat'], ['whisky', 'sherry'], ['whisky', 'light'], ['sake', 'ginjo'], ['beer', 'lager'], ['wine', 'red']];
const drinks = (n) => Array.from({ length: n }, (_, i) => { const [cat, cl] = KINDS[i % KINDS.length]; return { id: `${cat}_t${i}`, iso: '826', cat, cl, abv: 40, n: `Drink No ${i}`, at: i + 1 }; });

let eng = null, shown = [];
// 화면 주기 하나(60Hz)씩 시간을 넘긴다
const run = (ms, each) => { for (let t = 0; t < ms; t += 1000 / 60) { clock += 1000 / 60; const q = queue; queue = []; q.forEach((f) => f(clock)); each?.(shown); } return shown; };
function start(records, opts = {}, gl = {}) {
  BU.resetTasted(records); shown = [];
  eng = new UniverseEngine({ onPresented() {}, onBirthEnd() {}, onLabels: (l) => { shown = l; } }, { mode: 'space', focusId: '', cats: 'sake,whisky,wine,beer', hiddenIds: '', onlyIds: '', autoRotate: false, showCatLines: true, ...opts });
  eng.init(Object.assign(fakeGL(), gl), W, H);
  eng.setNames(AREA); eng.setVisible(true);
  return eng;
}
const OS = Platform.OS;
afterEach(() => { eng?.dispose(); eng = null; queue = []; BU.resetTasted([]); Platform.OS = OS; });
const star = (id) => { for (const g of Object.values(eng._points)) { const i = g.bs.findIndex((b) => b.id === id); if (i >= 0) return g.geo.attributes.color.array[i * 4 + 3]; } return null; };
const lines = () => eng._catLines.map((l) => l.obj.material.opacity);
const tap = (x, y) => { let got; const off = bus.on('bottle-select', ({ id }) => { got = id; }); eng.touchStart([{ id: 1, x, y }]); eng.touchEnd([], [{ id: 1, x, y }]); off(); return got; };

test('바라보는 곳에 가까운 네다섯 병의 이름이 서서히 나타난다', () => {
  start(drinks(42));
  const seen = []; run(900, (l) => seen.push(Math.max(0, ...l.map((x) => x.o))));
  assert.ok(shown.length >= 4 && shown.length <= 5, `${shown.length}개`);
  assert.ok(seen.some((o) => o > 0.1 && o < 0.5), '갑자기 나타나지 않는다');
  for (const l of shown) {
    const box = nameBox(l, nameWidth(l.text), W);
    assert.ok(box.top >= AREA.top && box.bottom <= AREA.bottom && box.left >= 9 && box.right <= W - 9, `${l.text} 제목과 전환 버튼 사이`);
    assert.ok(l.o > 0.5 && l.o <= 1);
  }
});

test('별이 적으면 있는 만큼, 하나면 그 이름이 늘 떠 있다', () => {
  start(drinks(1)); run(600);
  assert.deepEqual(shown.map((l) => [l.text, l.o]), [['Drink No 0', 1]]);
  eng.dispose(); start(drinks(3)); run(600);
  assert.ok(shown.length >= 2 && shown.length <= 3, `${shown.length}개`);
});

test('하늘이 저절로 도는 동안 이름은 별을 따라다니고, 하나씩 느긋하게 바뀐다', () => {
  start(drinks(60), { autoRotate: true });
  run(3000);
  const before = new Set(shown.map((l) => l.id)); let swaps = 0, last = before, most = 0, jump = 0, at = new Map(shown.map((l) => [l.id, l]));
  run(20000, (l) => {
    const now = new Set(l.map((x) => x.id)); for (const id of now) if (!last.has(id)) swaps++;
    most = Math.max(most, l.filter((x) => x.o > 0.55).length); last = now;
    for (const x of l) { const p = at.get(x.id); if (p) jump = Math.max(jump, Math.hypot(p.x - x.x, p.y - x.y), Math.abs(p.o - x.o) * 10); } at = new Map(l.map((x) => [x.id, x]));
  });
  assert.ok(swaps >= 1 && swaps <= 24, `20초 동안 ${swaps}번 바뀐다`);
  assert.ok(most <= 6, `또렷한 이름은 ${most}개`);
  assert.ok(jump < 3, `한 번에 움직이는 만큼 ${jump.toFixed(2)}`);
});

test('가까이 다가가면 더 많은 이름이, 별을 고르면 그 이름만 남는다', () => {
  start(drinks(160)); run(800);
  const far = shown.length;
  eng._goal.r = 5; eng._tgtGoal = [...eng._byId.whisky_t2.fpos]; run(2500); // 별이 모인 곳으로 두 손가락으로 다가간다
  assert.ok(shown.length > far + 2 && shown.every((l) => l.o === 1), `${far} → ${shown.length}`);
  eng.setFocus('whisky_t1'); eng._goal.r = 8.5; run(2500);
  assert.deepEqual(shown.map((l) => l.id), ['whisky_t1']);
  eng.setFocus(''); run(1500);
  assert.ok(shown.length >= 3, '고르기를 풀면 다시 나타난다');
});

test('고른 별의 이름은 추천을 찾는 동안 새로 뜨지 않고, 추천이 펼쳐지면 별 아래에만 나타난다', () => {
  start(drinks(42)); run(800);
  const lit = new Set(shown.map((l) => l.id)), quiet = drinks(42).map((d) => d.id).find((id) => !lit.has(id)), [named] = lit;
  const of = (id, seen) => (l) => { const x = l.find((v) => v.id === id && v.o > 0.02); if (x) seen.push(x.kind ?? '위'); };
  const items = ['a', 'b', 'c'].map((id) => ({ id, text: id, color: '#ffffff', near: 0.5 }));
  let seen = [];
  eng.setFocus(quiet); eng.setGuides({ anchor: quiet, items: [], selected: null }); run(600, of(quiet, seen));
  assert.deepEqual(seen, [], '찾는 동안');
  eng.setGuides({ anchor: quiet, items, selected: null }); run(1500, of(quiet, seen));
  assert.deepEqual([...new Set(seen)], ['anchor']);
  assert.equal(shown.find((l) => l.id === quiet).o, 1);
  eng.setFocus(''); eng.setGuides(null); run(1500);
  // 이미 떠 있던 이름은 그대로 두었다가 옮긴다
  seen = []; const kept = shown.find((l) => l.id === named) ? named : shown[0].id;
  eng.setFocus(kept); eng.setGuides({ anchor: kept, items: [], selected: null }); run(500, of(kept, seen));
  assert.deepEqual([...new Set(seen)], ['위']);
  // 새로 기록한 별도 빛이 멎고 추천이 펼쳐질 때 처음 나타난다
  seen = [];
  BU.addTastedRec({ id: 'sake_new', iso: '392', cat: 'sake', cl: 'ginjo', abv: 15, n: 'New Sake', at: 99 }); bus.emit('bu-data-updated');
  eng.setNames(null); eng.setGuides(null); eng.setFocus('sake_new'); eng.setBirth({ id: 'sake_new', first: false }); run(4000, of('sake_new', seen));
  eng.setNames(AREA); eng.setGuides({ anchor: 'sake_new', items: [], selected: null }); run(400, of('sake_new', seen));
  eng.setGuides({ anchor: 'sake_new', items, selected: null }); run(1500, of('sake_new', seen));
  assert.deepEqual([...new Set(seen)], ['anchor']);
  // 추천이 없으면 별 위에 뜬다
  eng.setFocus(quiet); eng.setGuides({ anchor: quiet, items: [], selected: null }); run(400); eng.setGuides(null); run(900);
  assert.deepEqual(shown.map((l) => [l.id, l.kind, l.o]), [[quiet, undefined, 1]]);
});

test('검색창이나 필터가 열려 있는 동안에는 이름을 거둔다', () => {
  start(drinks(42)); run(800);
  eng.setNames(null); run(60);
  assert.ok(shown.length && shown.every((l) => l.o < 0.9), '서서히');
  run(400); assert.deepEqual(shown, []);
  eng.setNames(AREA); run(600); assert.ok(shown.length >= 4);
});

test('떠 있는 이름을 누르면 그 술이 골라진다', () => {
  start(drinks(42)); run(800);
  for (const l of shown) assert.equal(tap(l.x, l.y - 23), l.id, l.text);
});

test('주종을 끄면 그 별과 연결선이 서서히 사라지고, 켜면 돌아온다. 사라진 별은 눌리지 않는다', () => {
  start(drinks(42)); run(800);
  assert.equal(star('whisky_t0'), 1);
  assert.deepEqual(lines().map((o) => o.toFixed(2)), Array(4).fill('0.45'), '주종마다 한 벌');
  eng.setCats('sake,wine,beer'); run(100);
  assert.ok(star('whisky_t0') > 0.1 && star('whisky_t0') < 0.95 && star('sake_t3') === 1, `${star('whisky_t0')}`);
  assert.ok(lines().some((o) => o > 0.05 && o < 0.42), '선도 함께');
  run(500);
  assert.deepEqual([star('whisky_t0'), lines().length], [0, 3]);
  assert.ok(shown.every((l) => !l.id.startsWith('whisky')), '이름도 거둔다');
  const at = eng.nameAt.fromArray(eng._byId.whisky_t0.fpos).project(eng.cam);
  assert.ok(!String(tap((at.x + 1) * W / 2, (1 - at.y) * H / 2)).startsWith('whisky'));
  eng.setCats('sake,whisky,wine,beer'); run(500);
  assert.deepEqual([star('whisky_t0'), lines().length], [1, 4]);
});

test('향미나 도수로 거른 별도 서서히 바뀌고, 한 병만 남으면 그 별이 한가운데에 온다', () => {
  start(drinks(42)); run(800);
  eng.setOnly('sake_t3'); run(100);
  assert.ok(star('whisky_t0') > 0.1 && star('whisky_t0') < 0.95);
  run(3000);
  assert.deepEqual([star('whisky_t0'), star('sake_t3'), lines().length, shown.map((l) => l.id)], [0, 1, 0, ['sake_t3']]);
  assert.ok(Math.abs(shown[0].x - W / 2) < 3, '한가운데');
  eng.setOnly(''); run(500);
  assert.equal(star('whisky_t0'), 1);
});

test('연결선은 끄면 잦아들고 켜면 서서히 나타난다. 처음에는 켜진 채로 나온다', () => {
  start(drinks(42)); run(34);
  assert.ok(lines().every((o) => o === 0.45), '첫 장면부터');
  eng.setShowCatLines(false); run(100);
  assert.ok(lines().every((o) => o > 0.05 && o < 0.42));
  run(400); assert.equal(lines().length, 0);
  eng.setShowCatLines(true); run(100);
  assert.ok(lines().length === 4 && lines().every((o) => o > 0.05 && o < 0.42));
  run(400); assert.ok(lines().every((o) => o === 0.45));
});

test('새로 기록한 별은 서서히 나타나고, 떠 있던 별은 그대로다', () => {
  start(drinks(20)); run(800);
  BU.addTastedRec({ id: 'sake_new', iso: '392', cat: 'sake', cl: 'ginjo', abv: 15, n: 'New Sake', at: 99 }); bus.emit('bu-data-updated');
  run(80);
  assert.ok(star('sake_new') > 0.05 && star('sake_new') < 0.9 && star('sake_t3') === 1);
  run(500); assert.equal(star('sake_new'), 1);
});

test('고른 표시와 이웃 별로 잇는 선은 서서히 켜지고, 고르기를 풀면 잦아든 뒤 치운다', () => {
  start(drinks(42)); run(800);
  eng.setFocus('whisky_t1'); run(80);
  const mark = () => [eng._marker.visible, eng._marker.material.opacity, eng._lines.length];
  assert.ok(mark()[0] && mark()[1] > 0.05 && mark()[1] < 0.8 && mark()[2] === 3);
  run(600); assert.ok(mark()[1] > 0.9);
  eng.setFocus(''); run(80); assert.ok(mark()[0] && mark()[1] > 0.05 && mark()[1] < 0.9);
  run(500); assert.deepEqual([mark()[0], mark()[2]], [false, 0]);
});

test('지구본으로 바꾸면 이름과 선을 바로 치우고, 돌아오면 다시 나타난다', () => {
  start(drinks(42)); run(800);
  eng.setMode('globe'); run(50);
  assert.deepEqual([shown, lines().length], [[], 0]);
  run(400);
  eng.setMode('space'); run(700);
  assert.ok(shown.length >= 4 && lines().length === 4);
});

test("'동작 줄이기'에서는 이름과 별이 바로 바뀐다", () => {
  start(drinks(42)); eng.setStill(true); run(400);
  assert.ok(shown.length >= 4);
  eng.setCats('sake'); run(34);
  assert.deepEqual([star('whisky_t0'), star('sake_t3')], [0, 1]);
});

test('별이 화면 밖으로 나가면 이름도 서서히 사라지고, 돌아오면 다시 나타난다', () => {
  const two = (x) => [{ id: 1, x: x - 40, y: 400 }, { id: 2, x: x + 40, y: 400 }];
  const push = (from, to) => { // 두 손가락으로 하늘을 민다
    eng.touchStart(two(from));
    for (let k = 1; k <= 14; k++) { eng.touchMove(two(from + ((to - from) * k) / 14)); run(16); }
    eng.touchEnd([], two(to)); run(500);
  };
  const at = (id) => (eng.nameAt.fromArray(eng._byId[id].fpos).project(eng.cam).x + 1) * W / 2;
  for (const [n, id] of [[1, 'whisky_t0'], [20, 'sake_t3']]) { // 하나뿐인 별, 고른 별
    start(drinks(n)); run(700);
    if (n > 1) { eng.setFocus(id); run(2000); }
    assert.deepEqual(shown.map((l) => l.id), [id]);
    const view = { ...eng._goal }, middle = [...eng._tgtGoal];
    for (let k = 0; k < 3; k++) push(60, 340);
    run(1000);
    assert.ok(at(id) > W, `별은 화면 밖 ${Math.round(at(id))}`);
    assert.deepEqual(shown, []);
    assert.ok(!tap(W - 45, 400), '보이지 않는 이름은 눌리지 않는다');
    Object.assign(eng._goal, view); eng._tgtGoal = middle; // 보던 자리로
    const o = []; run(3000, () => o.push(shown[0]?.o ?? 0));
    assert.ok(o.some((v) => v > 0.1 && v < 0.9), '서서히');
    assert.deepEqual(shown.map((l) => [l.id, l.o]), [[id, 1]], `돌아온 자리 ${Math.round(at(id))}`);
    eng.dispose(); queue = [];
  }
});

// 아이폰의 그리기 — 낸 그림은 따로 도는 줄에서 하나씩 그려진다(한 장에 cost ms). flushEXP 는 줄이 빌 때까지 서서 기다리고, 앱이 앞에 없으면 돌아올 때까지(away ms) 기다린다
const TICK = 1000 / 60;
function phone(cost) {
  Platform.OS = 'ios';
  const p = { cost, away: 0, till: 0, drawn: 0, waited: 0, behind: 0 };
  p.gl = {
    endFrameEXP() { p.behind = Math.max(p.behind, p.till - clock); p.till = Math.max(p.till, clock) + p.cost; p.drawn++; },
    flushEXP() { const from = clock; clock = Math.max(clock + p.away, p.till); p.away = 0; p.waited += clock - from; },
  };
  p.hold = (ms) => { // 화면이 새로 그려질 때마다 한 번씩
    p.drawn = p.waited = p.behind = 0;
    for (const end = clock + ms; clock < end;) { clock = (Math.floor(clock / TICK + 1e-6) + 1) * TICK; const q = queue; queue = []; q.forEach((f) => f(clock)); }
    return { fps: (p.drawn / ms) * 1000, waited: p.waited / ms, behind: p.behind };
  };
  return p;
}
const grab = () => eng.touchStart([{ id: 1, x: 200, y: 400 }]); // 손가락으로 잡고 있는 동안 — 가만히 두면 반으로 줄여 그린다

test('아이폰 — 그리기가 느려도 낸 그림을 쌓아 두지 않고, 기다리느라 서 있지도 않는다. 다시 빨라지면 촘촘히 그린다', () => {
  const p = phone(30); start(drinks(20), {}, p.gl);
  grab(); p.hold(500);
  const slow = p.hold(3000);
  assert.ok(slow.behind < 1, `앞 그림이 끝나기 전에 새로 내지 않는다 ${slow.behind.toFixed(1)}ms`);
  assert.ok(slow.fps > 26 && slow.waited < 0.12, `초에 ${slow.fps.toFixed(1)}장, 기다린 시간 ${(slow.waited * 100).toFixed(1)}%`);
  eng.setMode('globe');
  assert.ok(p.hold(100).waited * 100 <= p.cost * 2, '지구본으로 바꿀 때 밀린 그림을 한꺼번에 기다리지 않는다');
  p.cost = 4; grab(); p.hold(500);
  const fast = p.hold(1000);
  assert.ok(fast.fps > 57 && fast.waited < 0.01, `초에 ${fast.fps.toFixed(1)}장, 기다린 시간 ${(fast.waited * 100).toFixed(1)}%`);
});

test('아이폰 — 앱을 벗어났다 돌아와도, 다른 화면에 다녀와도 우주가 멈춰 있지 않는다', () => {
  for (const mode of ['space', 'globe']) {
    const p = phone(5); start(drinks(20), { mode }, p.gl);
    grab(); p.hold(500);
    p.away = 90_000; p.hold(TICK * 2); // 앱을 벗어나는 순간 앞 그림을 기다리기 시작해, 1분 반 뒤 돌아올 때까지 그대로 서 있었다
    const back = p.hold(1000);
    assert.ok(back.fps > 40, `${mode} 앱으로 돌아와서 초에 ${back.fps.toFixed(1)}장`);
    p.away = 90_000; p.hold(TICK * 2); eng.setVisible(false); eng.setVisible(true); grab(); // 돌아오자마자 밀려 있던 소식(벗어났다, 돌아왔다)을 듣는다
    const soon = p.hold(300);
    assert.ok(soon.fps > 50, `${mode} 돌아온 직후 초에 ${soon.fps.toFixed(1)}장`);
    eng.setVisible(false); clock += 60_000; p.away = 6; // 다른 화면을 보다가 돌아올 때 기기가 바빠 조금 기다렸다
    eng.setVisible(true); grab();
    const again = p.hold(1000);
    assert.ok(again.fps > 50, `${mode} 우주 탭으로 돌아와서 초에 ${again.fps.toFixed(1)}장`);
    p.cost = 700; p.hold(TICK); p.cost = 5; p.hold(700); // 한 장만 유난히 오래 걸렸다
    const next = p.hold(1000);
    assert.ok(next.fps > 40, `${mode} 오래 걸린 그림 다음에 초에 ${next.fps.toFixed(1)}장`);
    eng.dispose(); queue = [];
  }
});

test('지구본에서 누른 자리의 나라를 찾는다 — 날짜 변경선을 넘는 나라도, 바다는 아무 나라도 아니다', () => {
  start(drinks(1), { mode: 'globe' });
  const at = (lat, lon) => { const [x, y, z] = BU.ll(lat, lon); return eng.pickCountry({ x, y, z, length: () => Math.hypot(x, y, z) })?.id ?? null; };
  assert.deepEqual([[46.6, 2.4], [39, -98], [36.4, 127.9], [66.3, -172.5], [-17.8, 178], [0, -30]].map((p) => at(...p)), ['250', '840', '410', '643', '242', null]);
});
