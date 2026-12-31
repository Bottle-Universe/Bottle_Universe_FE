// 숫자로 본 기록 — 기록 탭의 맨 아래에 옆으로 넘겨 보는 카드. 무엇을 읽어 주는지, 할 말이 없으면 어떻게 하는지, 그림은 언제부터 움직이는지. 계산은 my-log.test.mjs. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { act } from 'react';
import { mockFetch, reply } from '../auth/helpers.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import { AccessibilityInfo } from '../auth/stubs/react-native.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';
let reduce; // 동작 줄이기를 켜고 끈다. 테스트에서는 켜진 채로 시작한다
AccessibilityInfo.addEventListener = (_name, fn) => { reduce = fn; return { remove() {} }; };

const { allProps, findProps, mount, press, settle, text, unmount } = await import('./mount.mjs');
const { default: AtlasScreen } = await import('../../src/screens/AtlasScreen.tsx');
const { BU } = await import('../../src/data/bottles.ts');
const { setLang } = await import('../../src/i18n/index.ts');
globalThis.require = createRequire(new URL('../../src/three/places.ts', import.meta.url)); // 앱에서는 Metro 가 읽어 주는 지도와 지역

const rec = (id, over = {}) => ({ id, n: id, cat: 'whisky', cl: 'sherry', abv: 43, iso: '826', at: 1, ...over });
const OLD = rec('Barolo 1998', { cat: 'wine', cl: 'red', iso: '380' });
const LOG = [rec('Alpha 12 Year Old'), rec('Beta 18 Year Old'), rec('Gamma'), OLD, rec('Rioja 2015', { cat: 'wine', cl: 'red', iso: '724' }), rec('Junmai', { cat: 'sake', cl: 'junmai', iso: '392' })];
let get;
const left = (list) => act(async () => { BU.resetTasted(list); get().set((s) => ({ introOn: false, tab: 'atlas', dataVersion: s.dataVersion + 1 })); });
async function open(tasted = LOG) {
  get = await mount(AtlasScreen);
  await left(tasted);
  await settle();
}
beforeEach(() => { setLang('ko'); asyncStore.__reset(); mockFetch(async () => reply(404, { error: { code: 'not_found' } })); });
afterEach(async () => { await unmount(); BU.resetTasted([]); setLang('en'); });
const cards = () => allProps((p) => p.s && 'on' in p && p.w), labelled = (start) => findProps((p) => p.accessibilityLabel?.startsWith(start));

test('카드마다 무엇을 센 것인지를 읽어 준다. 오래된 빈티지를 누르면 그 와인이 열린다', async () => {
  await open();
  assert.deepEqual(cards().map((p) => p.s.key), ['oak', 'far', 'old', 'kinds']);
  assert.ok(labelled('오크통에서 보낸 시간, 30년, 내 위스키 2병의 나이를 더하면') && labelled('서울까지 건너온 거리, ') && labelled('가장 자주 만난 술, 위스키, 6개 중 3개, 위스키 3, 와인 2, 사케 1'), text());
  await press('가장 오래된 빈티지, 1998년, Barolo');
  assert.deepEqual([get().st.page, get().st.detailId, get().st.backTo], ['detail', OLD.id, null]);
});

test('할 말이 있는 카드만 놓는다. 한 장뿐이면 폭을 다 쓰고, 기록이 없으면 제목도 없다', async () => {
  await open([rec('Junmai', { cat: 'sake', cl: 'junmai', iso: '392' })]);
  assert.deepEqual([cards().map((p) => p.s.key), cards()[0].w, !!labelled('시작은, 사케, Junmai, 사케 1')], [['kinds'], 350, true], text()); // 화면의 폭 390 에서 양쪽을 20씩 뺀 것
  await left([]);
  assert.ok(!cards().length && !text().includes('숫자로 본 기록'), text());
});

test('그림은 그 카드가 보이기 시작한 때부터 움직인다. 동작 줄이기면 기다리지 않는다', async (t) => {
  t.after(() => reduce(true));
  const on = () => cards().map((p) => p.on), box = () => findProps((p) => p.onLayout && Array.isArray(p.children) && p.children[0]?.props?.children === '숫자로 본 기록');
  const place = (y) => act(async () => { box().onLayout({ nativeEvent: { layout: { y } } }); });
  const down = (y) => act(async () => { findProps((p) => p.onScroll && !p.horizontal).onScroll({ nativeEvent: { contentOffset: { x: 0, y } } }); });
  const across = (x) => act(async () => { findProps((p) => p.onScroll && p.horizontal).onScroll({ nativeEvent: { contentOffset: { x, y: 0 } } }); });
  await open();
  assert.deepEqual(on(), [true, true, true, true], '동작 줄이기');
  await unmount();
  reduce(false);
  await open(); // 화면의 높이는 844
  await place(900);
  assert.deepEqual(on(), [false, false, false, false]);
  await down(200);
  assert.deepEqual(on(), [false, false, false, false], '윗부분만 살짝 걸친 것으로는 모자란다');
  await down(300);
  assert.deepEqual(on(), [true, true, false, false], '옆의 카드도 절반은 보인다');
  await down(0); await across(242);
  assert.deepEqual(on(), [true, true, false, false], '한 번 보인 것은 다시 시작하지 않고, 화면 밖에서는 넘겨도 시작하지 않는다');
  await down(300);
  assert.deepEqual(on(), [true, true, true, false]);
  await across(484); await across(0);
  assert.deepEqual(on(), [true, true, true, true]);
  await unmount();
  await open();
  await place(500);
  assert.deepEqual(on(), [true, true, false, false], '처음부터 보이는 자리에 있으면 바로');
});

test('영어로도 같은 것을 읽는다', async () => {
  setLang('en');
  await open();
  assert.ok(text().includes('By the numbers') && labelled('Time spent in oak, 30 years, Ages of my 2 whiskies') && labelled('Met most often, Whisky, 3 of 6, Whisky 3, Wine 2, Sake 1'), text());
});
