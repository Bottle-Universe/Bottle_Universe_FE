// 우주 화면에 떠 있는 조작 — 위의 버튼 넷(공유·필터·연결선·검색)과, 탭 바 위 왼쪽의 전환 버튼, 오른쪽의 바틀 길잡이. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { loginBody, mockFetch, reply } from '../auth/helpers.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import { lists } from '../auth/stubs/atlas.mjs';
import { native } from '../auth/stubs/expo.mjs';
import { Animated, Keyboard } from '../auth/stubs/react-native.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';
native.BuVideo = {}; // 영상을 만들 수 있는 기기. 앱 코드를 읽기 전에 넣어 둔다

const { button, findProps, mount, press, settle, text, unmount } = await import('./mount.mjs');
const { default: UniverseScreen } = await import('../../src/screens/UniverseScreen.tsx?flags=pub0,desc0');
const { clearSession, setSession } = await import('../../src/auth/session.ts');
const { BU } = await import('../../src/data/bottles.ts');
const { setLang } = await import('../../src/i18n/index.ts');

const stars = (n) => Array.from({ length: n }, (_, i) => ({ id: `whisky_t${i}`, iso: '826', cat: 'whisky', cl: 'light', abv: 40, n: `Whisky ${i}`, at: i + 1 }));
const HINT = /라벨만 찍으면|드래그해 회전|나라를 눌러|주종을 선택하면/, SHARE = '내 우주 공유';
const picked = (name) => findProps((p) => p.accessibilityLabel === name && p.accessibilityState)?.accessibilityState.selected;

let get;
const sky = (n) => act(async () => { BU.resetTasted(stars(n)); get().set((s) => ({ introOn: false, dataVersion: s.dataVersion + 1 })); });
beforeEach(async () => { setLang('ko'); asyncStore.__reset(); mockFetch(async () => reply(404, { error: { code: 'not_found' } })); get = await mount(UniverseScreen); });
afterEach(async () => { await unmount(); await clearSession(); BU.resetTasted([]); setLang('en'); });

// 화면에 놓인 차례대로의 버튼 이름
const names = () => { const all = []; findProps((p) => { if (p.onPress && p.accessibilityLabel && !all.includes(p.accessibilityLabel)) all.push(p.accessibilityLabel); return false; }); return all; };

test('위에는 공유·필터·연결선·검색. 공유는 이름이 함께 적힌 맨 왼쪽 버튼이고, 누르면 영상 만들기가 열린다', async () => {
  for (const n of [1, 40, 140]) {
    await sky(n);
    for (const name of [SHARE, '필터', '검색']) assert.ok(button(name), `별 ${n}개 ${name}`);
    assert.equal(!!button('연결선'), n > 1, `별 ${n}개 — 이을 별이 있을 때만`);
  }
  assert.ok(text().includes('공유') && !text().includes('필터'), '공유만 이름을 적는다');
  assert.deepEqual(names().filter((n) => [SHARE, '필터', '연결선', '검색'].includes(n)), [SHARE, '필터', '연결선', '검색']);
  await press('필터');
  assert.ok(get().st.filterOn);
  await press(SHARE);
  assert.deepEqual([get().st.page, get().st.filterOn], ['recap', false]);
});

test('연결선은 별이 몇 개든 처음부터 켜져 있고, 눌러서 끄고 켠다', async () => {
  const drawn = () => findProps((p) => 'showCatLines' in p).showCatLines;
  await sky(40);
  assert.deepEqual([picked('연결선'), drawn()], [true, true]);
  await press('연결선');
  assert.deepEqual([picked('연결선'), drawn()], [false, false]);
  await press('연결선');
  assert.equal(drawn(), true);
  await unmount(); get = await mount(UniverseScreen); await sky(140);
  assert.deepEqual([picked('연결선'), drawn()], [true, true]);
});

test('필터에 걸리는 별이 없어도 버튼이 자리를 옮기지 않는다', async () => {
  await sky(40);
  await act(async () => { get().set({ cats: { sake: true, wine: true, beer: true, whisky: false } }); });
  assert.ok(text().includes('조건에 맞는 별이 없어요') && button(SHARE) && button('필터') && button('연결선'));
});

test('전환 버튼에는 아이콘 아래 이름이 있고, 고른 쪽을 읽어 준다', async () => {
  await sky(40);
  assert.ok(text().includes('별자리') && text().includes('지구본'), text());
  assert.deepEqual([picked('별자리'), picked('지구본')], [true, false]);
  await press('지구본'); await settle(200);
  assert.equal(get().st.uniMode, 'globe');
  assert.deepEqual([picked('별자리'), picked('지구본')], [false, true]);
  assert.ok(!button(SHARE) && !button('필터') && !button('연결선') && button('검색'), '지구본에는 검색만');
  assert.ok(!HINT.test(text()));
  await press('별자리'); await settle(200);
  assert.ok(get().st.uniMode === 'space' && button(SHARE));
});

test('바라보는 곳의 이름은 별자리를 보고 있을 때만 띄운다 — 필터·검색·다른 화면에서는 거둔다', async () => {
  const area = () => findProps((p) => 'showCatLines' in p).names;
  await sky(40);
  const { top, bottom, hole } = area();
  assert.ok(top > 48 + 100 && bottom < 844 - 14 - 82 - 50 && bottom - top > 380, `제목 아래에서 전환 버튼 위까지 ${top}–${bottom}`);
  assert.ok(hole.left > 390 / 2 && hole.right <= 390 && hole.bottom - hole.top > 50, '길잡이의 자리는 비켜 간다');
  for (const [open, close] of [[{ filterOn: true }, { filterOn: false }], [{ searchOn: true }, { searchOn: false }], [{ page: 'settings' }, { page: null }], [{ tab: 'atlas' }, { tab: 'universe' }], [{ uniMode: 'globe' }, { uniMode: 'space' }]]) {
    await act(async () => { get().set(open); }); assert.equal(area(), null, JSON.stringify(open));
    await act(async () => { get().set(close); }); assert.ok(area(), JSON.stringify(close));
  }
});

test('나라 시트에서 검색하면 시트가 키보드 위로 올라가고, 술을 열거나 시트를 떠나면 키보드도 내려간다', async (t) => {
  const heard = {}, real = { add: Keyboard.addListener, dismiss: Keyboard.dismiss, timing: Animated.timing };
  t.after(() => { Object.assign(Keyboard, { addListener: real.add, dismiss: real.dismiss }); Animated.timing = real.timing; lists.rows = []; });
  let dropped = 0;
  Keyboard.addListener = (name, fn) => { (heard[name] ??= new Set()).add(fn); return { remove: () => heard[name].delete(fn) }; };
  Keyboard.dismiss = () => { dropped++; };
  Animated.timing = (v, to) => ({ start(done) { v.setValue(to.toValue); done?.({ finished: true }); }, stop() {} });
  lists.rows = [{ id: 'w_1', n: 'Beta', cat: 'whisky', cl: 'light', abv: 43, rg: null, src: null }];
  await unmount(); get = await mount(UniverseScreen); await sky(3);
  const set = (patch) => act(async () => { get().set(patch); });
  const keyboard = (top) => act(async () => { for (const fn of heard[top ? 'keyboardDidShow' : 'keyboardDidHide']) fn({ endCoordinates: { screenY: top } }); });
  const layer = () => findProps((p) => [p.style].flat(3).some((s) => s?.zIndex === 3 && s.transform));
  const up = () => -[layer().style].flat(3).find((s) => s?.transform).transform[0].translateY._v;
  const country = (id) => ({ id, name: id, ko: id, drunk: 0, total: 1 });
  await set({ uniMode: 'globe' });
  await act(async () => { layer().onLayout({ nativeEvent: { layout: { height: 844 } } }); });
  await keyboard(508); assert.equal(up() + 0, 0, '위의 검색창이 부른 키보드에는 움직이지 않는다'); await keyboard(0);

  await set({ country: country('826') }); await settle();
  await keyboard(508);
  assert.equal(844 - 14 - 78 - up(), 508 - 10, '시트의 아래 끝이 키보드 바로 위에');
  await keyboard(0); assert.equal(up() + 0, 0, '키보드가 내려가면 제자리로');
  dropped = 0;
  await press('위스키 · 43%미시음›'); assert.deepEqual([get().st.page, dropped], ['detail', 1]);
  await set({ page: null }); assert.equal(dropped, 1);
  await set({ country: country('392') }); assert.equal(dropped, 2, '다른 나라');
  await set({ country: null }); assert.equal(dropped, 3, '닫기');
});

test('나라 시트는 서버의 답을 기다리는 동안만 앱에 든 목록을 찾는다', async (t) => {
  t.after(() => { Object.assign(lists, { rows: [], wait: null, wanted: null }); });
  const country = (id) => act(async () => { get().set({ country: id && { id, name: id, ko: id, drunk: 0, total: 1 } }); });
  let answer;
  const wait = () => { lists.wait = new Promise((r) => { answer = r; }); };
  await act(async () => { get().set({ uniMode: 'globe' }); });
  wait(); await country('826');
  const first = lists.wanted; assert.equal(first(), true);
  await act(async () => { answer(); }); await settle();
  assert.equal(first(), false, '답이 왔다');
  wait(); await country('392');
  const second = lists.wanted; assert.equal(second(), true);
  await country('840');
  assert.deepEqual([second(), lists.wanted()], [false, true], '다른 나라로 옮겼다');
  await country(null); await settle(400);
  assert.equal(lists.wanted(), false, '시트를 닫았다');
});

test('별이 생기면 길잡이는 이름표 없이 작게 앉아 있다. 조작 안내는 없다', async () => {
  for (const n of [1, 4, 40]) {
    await sky(n);
    assert.ok(!HINT.test(text()) && button('바틀 길잡이') && !text().includes('바틀 길잡이'), `별 ${n}개`);
  }
});

test('별이 없는 하늘에는 공유도 안내도 없고, 길잡이는 이름표와 함께 한가운데에 있다', async () => {
  await act(async () => { get().set({ introOn: false }); });
  assert.ok(!button(SHARE) && !button('필터') && !HINT.test(text()));
  assert.ok(button('바틀 길잡이') && text().includes('바틀 길잡이'));
  assert.ok(button('별자리') && button('지구본'), '전환 버튼은 같은 자리에');
});

test('마신 별의 카드에는 하트가 있어 바로 좋아요를 켜고 끈다. 방금 기록한 별도 같은 카드다', async () => {
  const on = () => findProps((p) => p.accessibilityLabel === '좋아요' && p.accessibilityState)?.accessibilityState.selected;
  await unmount(); await setSession(loginBody()); get = await mount(UniverseScreen); // 기록은 로그인한 사람만 남긴다
  await sky(3);
  await act(async () => { get().registerTasting({ id: 'whisky_new', iso: '826', cat: 'whisky', cl: 'light', abv: 40, n: 'New Whisky', at: 9 }); });
  await act(async () => { get().set({ birth: null }); });
  assert.deepEqual([on(), !!button('자세히')], [false, true]);
  const photo = () => findProps((p) => p.height && 'uri' in p && 'cat' in p)?.name;
  assert.equal(photo(), 'New Whisky', '고른 술의 사진이 카드에');
  await press('좋아요');
  assert.deepEqual([on(), get().st.likes], [true, { whisky_new: 'like' }]);
  await act(async () => { get().set({ sel: 'whisky_t0' }); });
  assert.deepEqual([on(), photo()], [false, 'Whisky 0'], '별마다 따로');
  await act(async () => { get().set({ sel: 'whisky_new' }); });
  await press('좋아요');
  assert.deepEqual([on(), get().st.likes], [false, {}]);
});
