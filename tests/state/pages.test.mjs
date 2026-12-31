// 쌓이는 화면과 넘어감 — 목록에서 상세를 열었다 닫으면 보던 자리로 돌아오고, 물러나는 것은 마지막 모습 그대로 사라진다. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { mockFetch, reply } from '../auth/helpers.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import { AccessibilityInfo, Animated } from '../auth/stubs/react-native.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';
let reduce; // 동작 줄이기를 켜고 끈다. 테스트에서는 켜진 채로 시작한다
AccessibilityInfo.addEventListener = (_name, fn) => { reduce = fn; return { remove() {} }; };

const { button, findProps, mount, text, unmount } = await import('./mount.mjs');
const { default: Pages, turn } = await import('../../src/screens/Pages.tsx?flags=pub0,desc0');
const { Leaving, Press, PressScale, Swap, Tone } = await import('../../src/components/Motion.tsx');
const { BU } = await import('../../src/data/bottles.ts');
const { useBU } = await import('../../src/state/store.tsx');
const { setLang } = await import('../../src/i18n/index.ts');

const h = React.createElement;
const now = Animated.timing; // 테스트의 움직임은 시작하자마자 끝난다
// 움직임이 끝나기 전의 모습을 보려고 붙들어 둔다. 돌려주는 함수를 부르면 붙들린 것이 차례로 끝난다
function hold() {
  let waiting = [];
  Animated.timing = () => ({ start: (cb) => { waiting.push(cb); }, stop() {} });
  return () => act(async () => { Animated.timing = now; for (let all = waiting; all.length; all = waiting) { waiting = []; all.forEach((cb) => cb?.({ finished: true })); } });
}
let get;
const go = (patch) => act(async () => { get().set(patch); });

beforeEach(() => { setLang('ko'); asyncStore.__reset(); mockFetch(async () => reply(404, { error: { code: 'not_found' } })); });
afterEach(async () => { Animated.timing = now; await unmount(); BU.resetTasted([]); setLang('en'); });

test('화면은 쌓인다 — 목록 위에 상세를 열면 목록은 밑에 남고, 돌아오면 상세만 물러난다', () => {
  const show = (l) => l.map((x) => `${x.id}:${x.state}`).join(' ');
  let l = turn([], 'scans', 'scans', 1);
  assert.equal(show(l), 'scans:open');
  l = turn(l, 'detail', 'detail:a', 2);
  assert.equal(show(l), 'scans:open detail:a:open');
  const similar = turn(l, 'detail', 'detail:b', 3);
  assert.equal(show(similar), 'scans:open detail:a:spent detail:b:open', '비슷한 바틀은 앞의 상세를 대신한다');
  assert.equal(show(turn(similar, 'scans', 'scans', 4)), 'scans:open detail:a:leaving detail:b:leaving', '닫으면 바로 목록이다');
  assert.equal(show(turn(l, 'scans', 'scans', 4)), 'scans:open detail:a:leaving');
  assert.equal(turn(l, 'scans', 'scans', 4)[0], l[0], '밑에 있던 목록은 그대로다');
  assert.equal(show(turn(l, null, '', 4)), 'detail:a:leaving', '다 닫으면 가려져 있던 것은 스치지 않고 바로 치운다');
  assert.equal(show(turn(turn(l, null, '', 4), 'settings', 'settings', 5)), 'detail:a:leaving settings:open', '닫히는 중에 다른 화면을 열 수 있다');
});

test('상세를 여는 동안 밑의 화면은 멈춰 있고, 돌아오면 지금 상태를 보여 준다', async () => {
  const named = (name) => ({ profile: { name, joined: 1 } });
  get = await mount(Pages);
  await go({ introOn: false, page: 'settings', ...named('별지기') });
  assert.ok(text().includes('별지기'), text());
  await act(async () => { BU.resetTasted([{ id: 't0', n: 'T0', iso: '826', cat: 'whisky', cl: 'light', abv: 40, at: 1 }]); });
  await go((s) => ({ page: 'detail', detailId: 't0', dataVersion: s.dataVersion + 1 }));
  assert.ok(text().includes('별지기') && text().includes('리뷰 쓰기'), `설정 위에 상세가 있다: ${text()}`);
  const under = findProps((p) => p.accessibilityElementsHidden === true && p.pointerEvents === 'none' && 'importantForAccessibility' in p);
  assert.ok(under, '가려진 화면은 누르거나 읽을 수 없다');
  await go(named('달지기'));
  assert.ok(text().includes('별지기') && !text().includes('달지기'), '밑에서는 다시 그리지 않는다');
  await go({ page: 'settings' });
  assert.ok(text().includes('달지기') && !text().includes('별지기'), text());
  await go({ page: null });
  assert.equal(text().trim(), '');
});

test('닫은 화면은 다 물러날 때까지 마지막 모습 그대로 남는다', async () => {
  get = await mount(Pages);
  await go({ introOn: false, page: 'settings' });
  assert.ok(text().includes('언어'), text());
  const finish = hold();
  await go({ page: null });
  assert.ok(text().includes('언어'), '사라지는 동안에도 비지 않는다');
  assert.ok(findProps((p) => p.pointerEvents === 'none' && p.accessibilityElementsHidden), '사라지는 동안에는 눌리지 않는다');
  await finish();
  assert.equal(text().trim(), '');
});

// st.q 가 가리키는 카드를 보여 준다
const Card = () => { const { st } = useBU(); return h(Swap, { id: st.q || null, sheet: st.searchOn }, h('span', null, `카드 ${st.q}`)); };

test('보여 줄 것이 바뀌면 앞의 것은 제 글자를 지닌 채 물러나고 새것이 들어온다', async () => {
  for (const searchOn of [false, true]) {
    get = await mount(Card);
    await go({ q: '하나', searchOn });
    assert.equal(text(), '카드 하나');
    let finish = hold();
    await go({ q: '둘' });
    assert.equal(text(), '카드 하나 카드 둘');
    await finish();
    assert.equal(text(), '카드 둘');
    finish = hold();
    await go({ q: '' });
    assert.equal(text(), '카드 둘', '닫혀도 빈 카드가 되지 않는다');
    await go({ q: '셋' });
    assert.equal(text(), '카드 둘 카드 셋', '물러나는 중에 다시 열 수 있다');
    await finish();
    assert.equal(text(), '카드 셋');
    await unmount();
  }
});

test('뒤를 모두 덮는 것(modal)이 떠 있는 동안에는 그 겹만 읽힌다. 물러나기 시작하면 바로 풀고, 다른 것에 덮인 겹(covered)은 읽히지 않는다', async () => {
  let show; const Host = () => { const [s, set] = React.useState({ id: null, covered: false }); show = (next) => act(async () => { set((p) => ({ ...p, ...next })); }); return h(Swap, { ...s, modal: true, style: { zIndex: 9 } }, '시트'); };
  const layer = () => { const p = findProps((x) => 'accessibilityViewIsModal' in x && x.style?.[0]?.zIndex === 9); return p && [p.accessibilityViewIsModal, p.accessibilityElementsHidden, p.pointerEvents]; };
  await mount(Host);
  assert.equal(layer(), null);
  await show({ id: 'sheet' });
  assert.deepEqual(layer(), [true, false, 'auto']);
  await show({ covered: true });
  assert.deepEqual(layer(), [false, true, 'none']);
  await show({ covered: false });
  const done = hold();
  await show({ id: null });
  assert.deepEqual([layer(), text()], [[false, true, 'none'], '시트'], '아직 물러나는 중이다');
  await done();
  assert.equal(layer(), null);
});

test('켬과 끔은 겹쳐 넘어가고, 끝나면 지금 모습만 남는다', async () => {
  const Look = () => { const { st } = useBU(); return h(Tone, { on: st.filterOn }, (on) => h('button', { onPress: () => {}, accessibilityLabel: on ? '켬' : '끔' }, on ? '켬' : '끔')); };
  get = await mount(Look);
  await go({ filterOn: false });
  assert.equal(text(), '끔');
  const finish = hold();
  await go({ filterOn: true });
  assert.equal(text(), '끔 켬');
  assert.ok(button('켬'));
  await finish();
  assert.equal(text(), '켬');
});

// 이미 놓인 것에 0에서 시작하는 새 값을 물리면 한 순간 비어 보인다(기기에서 확인). 그래서 모습마다 제 값을 끝까지 지닌다
test('넘어가는 중에 또 바뀌면 앞의 것들은 제 값을 지닌 채 물러나고, 끝나면 마지막 것만 남는다', async () => {
  const Look = () => { const { st } = useBU(); return h(Tone, { on: st.q }, (on) => h('span', null, on)); };
  const valueOf = (word) => findProps((p) => p.style && [p.style].flat().some((s) => s?.opacity instanceof Animated.Value) && p.children?.props?.children === word)?.style;
  const opacity = (word) => [valueOf(word)].flat().find((s) => s?.opacity).opacity;
  get = await mount(Look);
  await go({ q: '하나' });
  assert.equal(text(), '하나');
  const first = opacity('하나'), finish = hold();
  await go({ q: '둘' });
  assert.deepEqual([text(), opacity('하나') === first, opacity('둘') === first], ['하나 둘', true, false]);
  const second = opacity('둘');
  await go({ q: '하나' });
  assert.deepEqual([text(), opacity('둘') === second], ['하나 둘 하나', true]);
  await finish();
  assert.equal(text(), '하나');
});

test('바깥 화면이 물러나면 안쪽의 안쪽도 물러나는 중인 줄 안다', async () => {
  let turn, told = [];
  const Deep = () => { told.push(React.useContext(Leaving)); return null; };
  await mount(() => { const [id, set] = React.useState('page'); turn = set; return h(Swap, { id }, h(Swap, { id: 'stage' }, h(Swap, { id: 'step' }, h(Deep)))); });
  assert.deepEqual([...new Set(told)], [false]);
  const release = hold();
  await act(async () => { turn(null); });
  assert.equal(told.at(-1), true);
  await release();
});

test('누르는 동안 살짝 줄어들고, 동작 줄이기가 켜져 있으면 줄어드는 대신 흐려진다', async (t) => {
  const did = [], spring = Animated.spring;
  t.after(() => { Animated.spring = spring; reduce(true); });
  Animated.spring = (_v, o) => ({ start: () => did.push(['크기', o.toValue]), stop() {} });
  Animated.timing = (_v, o) => ({ start: (cb) => { if (o.duration === 90) did.push(['흐림', o.toValue]); cb?.({ finished: true }); }, stop() {} });
  await mount(() => h(React.Fragment, null, h(PressScale, { accessibilityLabel: '하나', onPress() {} }), h(Press, { accessibilityLabel: '둘', onPress() {} })));
  const tap = (name) => act(async () => { const b = findProps((p) => p.accessibilityLabel === name && p.onPressIn); b.onPressIn({}); b.onPressOut({}); });
  for (const on of [false, true]) { reduce(on); await tap('하나'); await tap('둘'); }
  assert.deepEqual(did, [['크기', 0.97], ['크기', 1], ['크기', 0.96], ['크기', 1], ['흐림', 0.6], ['흐림', 1], ['흐림', 0.6], ['흐림', 1]]);
});
