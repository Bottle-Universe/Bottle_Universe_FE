// 우주 화면에 떠 있는 조작 — 위의 버튼 넷(공유·필터·연결선·검색)과, 탭 바 위 왼쪽의 전환 버튼, 오른쪽의 바틀 길잡이. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { loginBody, mockFetch, reply } from '../auth/helpers.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import { native } from '../auth/stubs/expo.mjs';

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

test('위에는 공유·필터·연결선·검색. 공유는 맨 왼쪽이고, 누르면 영상 만들기가 열린다', async () => {
  for (const n of [1, 40, 140]) {
    await sky(n);
    for (const name of [SHARE, '필터', '검색']) assert.ok(button(name), `별 ${n}개 ${name}`);
    assert.equal(!!button('연결선'), n > 1, `별 ${n}개 — 이을 별이 있을 때만`);
  }
  assert.ok(!text().includes('공유'), '글자 없이 아이콘만');
  const row = findProps((p) => Array.isArray(p.children) && p.children.flat().filter((c) => c?.props?.label).length > 2).children.flat().filter((c) => c?.props?.label).map((c) => c.props.label);
  assert.deepEqual(row, [SHARE, '필터', '연결선', '검색'], '나머지는 있던 자리 그대로');
  await press('필터');
  assert.ok(get().st.filterOn);
  await press(SHARE);
  assert.deepEqual([get().st.page, get().st.filterOn], ['recap', false]);
});

test('연결선은 처음에 켜져 있고 눌러서 끄고 켠다. 별이 백 개를 넘으면 꺼진 채로 시작한다', async () => {
  const drawn = () => findProps((p) => 'showCatLines' in p).showCatLines;
  await sky(40);
  assert.deepEqual([picked('연결선'), drawn()], [true, true]);
  await press('연결선');
  assert.deepEqual([picked('연결선'), drawn()], [false, false]);
  await press('연결선');
  assert.equal(drawn(), true);
  await unmount(); get = await mount(UniverseScreen); await sky(140);
  assert.deepEqual([picked('연결선'), drawn()], [false, false]);
});

test('필터에 걸리는 별이 없어도 버튼이 자리를 옮기지 않는다', async () => {
  await sky(40);
  await act(async () => { get().set({ cats: { sake: true, wine: true, beer: true, whisky: false } }); });
  assert.ok(text().includes('조건에 맞는 별이 없어요') && button(SHARE) && button('필터') && button('연결선'));
});

test('전환 버튼은 글자 없이 아이콘만 두고, 이름과 고른 쪽은 읽어 준다', async () => {
  await sky(40);
  assert.ok(!text().includes('별자리') && !text().includes('지구본'), text());
  assert.deepEqual([picked('별자리'), picked('지구본')], [true, false]);
  await press('지구본'); await settle(200);
  assert.equal(get().st.uniMode, 'globe');
  assert.deepEqual([picked('별자리'), picked('지구본')], [false, true]);
  assert.ok(!button(SHARE) && !button('필터') && !button('연결선') && button('검색'), '지구본에는 검색만');
  assert.ok(!HINT.test(text()));
  await press('별자리'); await settle(200);
  assert.ok(get().st.uniMode === 'space' && button(SHARE));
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
