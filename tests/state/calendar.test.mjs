// 시음 달력 — 기록 탭의 첫 화면. 어느 달에서 열려 어디까지 넘어가는지, 여러 병을 마신 날의 사진이 어떻게 포개지는지, 날을 고르면 바로 아래의 '최근 마신 술' 자리에 무엇이 놓이는지. 날짜 계산은 my-log.test.mjs. 실행: npm run test:state
import { test, afterEach, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React, { act } from 'react';
import { mockFetch, reply } from '../auth/helpers.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import { AppState } from '../auth/stubs/react-native.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';

const { allProps, button, findProps, mount, press, settle, text, unmount } = await import('./mount.mjs');
const { default: AtlasScreen } = await import('../../src/screens/AtlasScreen.tsx');
const { TastingCalendar } = await import('../../src/components/log/TastingCalendar.tsx');
const { BU } = await import('../../src/data/bottles.ts');
const { setLang } = await import('../../src/i18n/index.ts');
const { C } = await import('../../src/theme/tokens.ts');
globalThis.require = createRequire(new URL('../../src/three/places.ts', import.meta.url)); // 앱에서는 Metro 가 읽어 주는 지도와 지역

const day = (m, d, h = 20, y = 2026) => new Date(y, m - 1, d, h).getTime();
const rec = (id, at, over = {}) => ({ id, n: id, cat: 'whisky', cl: 'sherry', abv: 43, iso: '826', at, ...over });
const [ONE, TWO, THREE, OLD, SAKE] = [rec('Alpha', day(12, 5, 19)), rec('Beta', day(12, 5, 21)), rec('Gamma', day(12, 9)), rec('Barolo', day(10, 3), { cat: 'wine', cl: 'red', iso: '840' }), rec('Junmai', day(10, 3, 22), { cat: 'sake', cl: 'junmai', iso: '392' })];
const WINE = rec('Rioja', day(8, 31), { cat: 'wine', cl: 'red', iso: null });
const TASTED = [ONE, TWO, THREE, OLD, SAKE, WINE];
let get;
const left = (list) => act(async () => { BU.resetTasted(list); get().set((s) => ({ introOn: false, tab: 'atlas', dataVersion: s.dataVersion + 1 })); });
async function open(tasted = TASTED) {
  get = await mount(AtlasScreen);
  await left(tasted);
}
beforeEach(() => { setLang('ko'); asyncStore.__reset(); mock.timers.enable({ apis: ['Date'], now: day(12, 20) }); mockFetch(async () => reply(404, { error: { code: 'not_found' } })); });
afterEach(async () => { await unmount(); mock.timers.reset(); BU.resetTasted([]); setLang('en'); });

const turns = (name) => !findProps((p) => p.accessibilityRole === 'button' && p.accessibilityLabel === name).disabled; // 그쪽으로 더 넘길 수 있는지
const months = ['12월', '11월', '10월', '9월', '8월'], shown = () => months.find((m) => findProps((p) => p.accessibilityRole === 'header' && p.children === m));
// 달력 바로 아래 — 제목(고른 날, 없으면 최근 마신 술)과 거기 놓인 술. 둘 중 무엇이든 그 옆의 버튼은 '전체 보기' 하나다
const TITLES = ['최근 마신 술', '12월 5일', '12월 9일', '10월 3일', '8월 31일'];
const photos = () => allProps((p) => p.r && p.small).map((p) => p.r);
const under = () => {
  assert.ok(button('전체 보기') && !findProps((p) => p.onPress && /닫기|Close/.test(p.accessibilityLabel ?? p.label ?? '')), text());
  return [allProps((p) => p.accessibilityRole === 'header' && TITLES.includes(p.children)).map((p) => p.children).join(), photos().map((r) => r.id).join(' ')];
};
const RECENT = ['최근 마신 술', 'Gamma Beta Alpha'], FIFTH = ['12월 5일', 'Alpha Beta'];
const on = (d) => button(d).accessibilityState.selected;
const faded = () => allProps((p) => p.accessibilityState && 'selected' in p.accessibilityState && p.dim).map((p) => p.accessibilityLabel).join(' / '); // 흐려진 날
const nameOf = (id) => `${id}, ${photos().find((r) => r.id === id).meta}`;

test('마지막으로 기록한 달에서 열리고, 아래에는 최근 마신 술 셋이 놓인다', async () => {
  await open();
  assert.deepEqual([shown(), under()], ['12월', RECENT]);
  assert.ok(button('12월 9일, Gamma') && button('12월 5일, 2개'), text());
  await left([OLD, WINE]);
  assert.deepEqual([shown(), under()], ['10월', ['최근 마신 술', 'Barolo Rioja']], '이번 달에 기록이 없으면 마지막으로 기록한 달부터');
});

test('첫 기록과 이번 달 사이에서만 넘어간다. 달을 넘겨도 아래는 최근 마신 술이다', async () => {
  await open();
  assert.deepEqual([turns('다음 달'), turns('이전 달')], [false, true]);
  const seen = [];
  for (let i = 0; i < 9 && turns('이전 달'); i++) { await press('이전 달'); seen.push(shown()); assert.deepEqual(under(), RECENT); }
  assert.deepEqual(seen, ['11월', '10월', '9월', '8월']);
  assert.ok(button('8월 31일, Rioja') && turns('다음 달'), text());
  await press('다음 달');
  assert.ok(shown() === '9월' && !button('8월 31일, Rioja'));
  await unmount();
  await open([OLD]);
  assert.ok(button('10월 3일, Barolo') && turns('다음 달') && !turns('이전 달'), text());
});

test('날을 고르면 그 자리에 그날의 술이 마신 차례대로 놓이고, 달력에서는 고른 날만 또렷하다. 그날을 다시 누르거나 달을 넘기면 최근 마신 술로 돌아온다', async () => {
  await open();
  assert.equal(faded(), '');
  await press('12월 5일, 2개');
  assert.deepEqual([on('12월 5일, 2개'), on('12월 9일, Gamma'), under(), faded()], [true, false, FIFTH, '12월 9일, Gamma']);
  assert.ok(!findProps((p) => p.style?.borderColor === C.gold), '고른 날에 테두리를 두르지 않는다');
  await press('12월 9일, Gamma');
  assert.deepEqual([on('12월 5일, 2개'), on('12월 9일, Gamma'), under(), faded()], [false, true, ['12월 9일', 'Gamma'], '12월 5일, 2개']);
  await press('12월 9일, Gamma');
  assert.deepEqual([on('12월 9일, Gamma'), under(), faded()], [false, RECENT, '']);
  await press('12월 5일, 2개'); await press('이전 달');
  assert.deepEqual(under(), RECENT);
  await press('다음 달');
  assert.deepEqual([on('12월 5일, 2개'), under(), faded()], [false, RECENT, '']);
});

test('날을 고른 채 "전체 보기"를 누르면 그날이 아니라 마신 술이 모두 열린다. 돌아오면 고른 날이 그대로다', async () => {
  await open();
  await press('12월 5일, 2개'); await press('전체 보기');
  assert.deepEqual([get().st.shelf, findProps((p) => p.data && p.keyExtractor).data.flatMap((r) => r.cells).length], ['book', TASTED.length]);
  await press('← 기록');
  assert.deepEqual([on('12월 5일, 2개'), under()], [true, FIFTH]);
});

// 그날의 사진들 — 놓인 차례(뒤의 것부터)대로 술, 기울기, 맨 앞인지
const pile = () => allProps((p) => p.shouldRasterizeIOS !== undefined).map(({ style, children: { props } }) => ({ id: props.r.id, turn: parseFloat(style.transform[0].rotate), front: !props.back, ...style }));
test('여러 병을 마신 날은 사진을 셋까지 좌우로 기울여 포갠다. 먼저 마신 술이 맨 앞에 가장 덜 기울어 놓인다', async () => {
  await open([THREE]);
  assert.deepEqual(pile().map((p) => [p.turn, p.front]), [[0, true]], '한 병이면 반듯하게');
  await left([ONE, TWO]);
  const [behind, front] = pile();
  assert.deepEqual([behind.id, front.id, behind.front, front.front], ['Beta', 'Alpha', false, true]);
  assert.ok(front.turn < 0 && behind.turn > 0 && front.left < behind.left, '왼쪽으로 기운 것은 왼쪽에, 오른쪽으로 기운 것은 오른쪽에');
  const many = Array.from({ length: 5 }, (_, i) => rec(`술${i}`, day(12, 7, 10 + i)));
  await left(many);
  assert.deepEqual(pile().map((p) => p.id), ['술2', '술1', '술0'], '넷부터는 개수로만 읽어 준다');
  const [l, r, top] = pile();
  assert.ok(l.turn < 0 && r.turn > 0 && l.left < top.left && top.left < r.left && Math.abs(top.turn) < Math.min(-l.turn, r.turn));
  await press('12월 7일, 5개');
  assert.equal(photos().length, 5, '아래에는 모두 놓인다');
});

test('기울여 포갠 사진도 이웃한 날의 사진에 닿지 않는다 — 좁은 화면이나 여섯 줄인 달에서도', async () => {
  const month = 2026 * 12 + 11, turn = (deg) => (Math.abs(deg) * Math.PI) / 180, ROUND = 7;
  for (const width of [280, 320, 335, 350, 362, 390]) for (const m of [month, month - 4 /* 8월, 여섯 줄 */]) for (const n of [2, 3]) {
    const days = new Map([10, 11].map((d) => [d, Array.from({ length: n }, (_, i) => rec(`${d}-${i}`, 0))]));
    await mount(() => React.createElement(TastingCalendar, { width, span: { from: m, till: m, last: m }, month: m, days, day: null, onMonth() {}, onDay() {} }));
    const { width: w, height: h } = findProps((p) => p.accessibilityLabel?.endsWith(`일, ${n}개`)).style, step = (width - 24) / 7, row = findProps((p) => p.style?.flexDirection === 'row' && p.style.height).style.height;
    for (const p of pile()) { // 귀퉁이가 둥근 사진을 기울였을 때 칸의 가운데에서 가장 멀리 나가는 곳
      const c = Math.cos(turn(p.turn)), s = Math.sin(turn(p.turn)), a = p.width / 2 - ROUND, b = p.height / 2 - ROUND;
      const across = Math.abs(p.left + p.width / 2 - w / 2) + a * c + b * s + ROUND, down = Math.abs(p.top + p.height / 2 - h / 2) + a * s + b * c + ROUND;
      assert.ok(step - across * 2 >= 3 && row - down * 2 >= 2, `너비 ${width}, ${n}장: 옆 ${(step - across * 2).toFixed(1)}, 위아래 ${(row - down * 2).toFixed(1)}`);
    }
    await unmount();
  }
});

test('그날의 술을 누르면 상세가 열린다. 상세나 전체 목록에 다녀와도 보던 달과 날이 그대로다', async () => {
  await open();
  await press('이전 달'); await press('이전 달');
  await press('10월 3일, 2개');
  assert.ok(nameOf('Junmai').startsWith('Junmai, 사케 · Japan'));
  await press(nameOf('Junmai'));
  assert.deepEqual([get().st.page, get().st.detailId, get().st.backTo], ['detail', 'Junmai', null]);
  await act(async () => { get().set({ page: null }); });
  const same = () => assert.deepEqual([shown(), on('10월 3일, 2개'), under()], ['10월', true, ['10월 3일', 'Barolo Junmai']]);
  same();
  await press('기록 검색'); await press('취소');
  same();
});

test('기록을 지워 보던 달이 없어지면 남은 달로, 고른 날이 없어지면 최근 마신 술로 돌아간다', async () => {
  await open();
  for (let i = 0; i < 4; i++) await press('이전 달');
  assert.ok(button('8월 31일, Rioja'));
  await left(TASTED.slice(0, 5));
  assert.ok(shown() === '10월' && button('10월 3일, 2개') && !turns('이전 달'), text());
  await press('다음 달'); await press('다음 달');
  await press('12월 9일, Gamma');
  await left([ONE, TWO, OLD]);
  assert.deepEqual(under(), ['최근 마신 술', 'Beta Alpha Barolo']);
});

test('고른 날의 기록을 지워 다른 달로 옮겨 가도, 그 달의 같은 날이 골라져 있지 않는다', async () => {
  const early = rec('Early', day(10, 9));
  await open([THREE, OLD, early]);
  await press('12월 9일, Gamma');
  await left([OLD, early]);
  assert.deepEqual([shown(), on('10월 9일, Early'), under()], ['10월', false, ['최근 마신 술', 'Early Barolo']]);
});

test('달력을 켜 둔 채 자정이 지나거나, 나갔다가 다른 날에 돌아오면 오늘이 바뀐다 — 새 달로 넘어갈 수 있다', async () => {
  const real = globalThis.setTimeout; let bell = null; // 자정을 기다리는 타이머
  globalThis.setTimeout = (fn, ms, ...rest) => { if (ms < 60_000) return real(fn, ms, ...rest); bell = { fn, ms }; return 0; };
  const go = async (at, wake) => { mock.timers.setTime(at); await act(async () => { wake(); }); };
  try {
    await open([THREE]);
    assert.deepEqual([shown(), turns('다음 달'), bell.ms / 3_600_000 > 4 && bell.ms / 3_600_000 < 4.01], ['12월', false, true]);
    await go(new Date(2027, 0, 1, 0, 0, 0, 500).getTime(), bell.fn);
    assert.ok(turns('다음 달') && bell.ms / 3_600_000 > 23.9, '다음 자정도 기다린다');
    await press('다음 달');
    assert.ok(findProps((p) => p.accessibilityRole === 'header' && p.children === '1월') && !turns('다음 달'), text());
    await go(day(2, 3, 9, 2027), () => { AppState.__set('background'); AppState.__set('active'); });
    assert.ok(turns('다음 달'));
  } finally { globalThis.setTimeout = real; }
});

test('날짜를 모르는 기록뿐이면 달력만 놓지 않는다. 날짜가 있는 술이 최근 자리에 먼저 온다', async () => {
  await open([rec('Alpha')]);
  assert.ok(!findProps((p) => p.accessibilityLabel === '이전 달'), text());
  assert.deepEqual(under(), ['최근 마신 술', 'Alpha']);
  await left([rec('Alpha'), OLD]);
  assert.deepEqual([shown(), under()], ['10월', ['최근 마신 술', 'Barolo Alpha']]);
});

test('영어로도 같은 것을 읽는다', async () => {
  setLang('en');
  await open();
  assert.ok(button('December 9, Gamma') && turns('Previous month') && !turns('Next month'), text());
  await press('December 5, 2 drinks');
  assert.ok(button('See all') && text().includes('December 5') && nameOf('Beta').startsWith('Beta, Whisky · United Kingdom') && button(nameOf('Beta')), text());
});
