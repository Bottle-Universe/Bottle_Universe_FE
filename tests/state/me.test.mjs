// 프로필 탭과 탭 바 — 이름, 목록의 줄(좋아요·관심·리뷰·배지)과 설정이 저마다 어디로 가는지, 말할 것이 없을 때는 무엇을 보여 주는지. 그리고 다섯 탭. 내 취향과 배지 목록은 me-cards, 전체 목록은 atlas.test.mjs. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React, { act } from 'react';
import { loginBody, mockFetch, reply } from '../auth/helpers.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';

const { button, findProps, mount, press, settle, text, unmount } = await import('./mount.mjs');
const { default: AccountScreen } = await import('../../src/screens/AccountScreen.tsx');
const { default: TabBar } = await import('../../src/components/TabBar.tsx');
const { BU } = await import('../../src/data/bottles.ts');
const { useBU } = await import('../../src/state/store.tsx');
const { clearSession, setSession } = await import('../../src/auth/session.ts');
const { setLang } = await import('../../src/i18n/index.ts');
globalThis.require = createRequire(new URL('../../src/three/places.ts', import.meta.url)); // 앱에서는 Metro 가 읽어 주는 지도와 지역

// 계정에 있는 것 — 리뷰를 쓴 바틀과 관심에 담은 바틀
const account = ({ wrote = [], saved = [] } = {}) => mockFetch(async (req) => {
  const items = req.path === '/v1/users/me/reviews' ? wrote.map((id) => ({ id: `r-${id}`, product_id: id, type: 'short', body: null, scores: { sweet: 5 }, analysis: { status: 'not_required' }, updated_at: '2026-12-20T00:00:00Z' }))
    : req.url.includes('filter=favorite') ? saved.map((id) => ({ product: { id, name: id, name_en: id, category: '위스키', is_active: true }, is_favorite: true, tasted_at: null, updated_at: '2026-12-20T00:00:00Z' })) : [];
  return req.path === '/v1/auth/me' ? reply(200, loginBody().user) : reply(200, { items, results: [], next_cursor: null });
});
beforeEach(async () => { setLang('ko'); await clearSession(); secure.__reset(); asyncStore.__reset(); account(); });
afterEach(async () => { await unmount(); BU.resetTasted([]); setLang('en'); });

const rec = (id, over = {}) => ({ id, iso: '826', cat: 'whisky', cl: 'sherry', abv: 43, n: id, at: Date.UTC(2026, 2, 5), ...over });
const MIX = [rec('a'), rec('b', { at: Date.UTC(2026, 10, 5) }), rec('c', { cat: 'wine', cl: 'red', abv: 13, iso: '250' }), rec('d', { cat: 'beer', cl: 'lager', abv: 5, iso: '276' })];
const Me = () => (useBU().st.tab === 'acct' ? React.createElement(AccountScreen) : null);
async function open({ signedIn = false, tasted = [] } = {}) {
  if (signedIn) await setSession(loginBody());
  const get = await mount(Me, TabBar);
  await settle(40);
  await act(async () => { BU.resetTasted(tasted); get().set((s) => ({ introOn: false, tab: 'acct', dataVersion: s.dataVersion + 1 })); });
  await settle();
  return get;
}
// 프로필 탭으로 돌아와 name 을 누르고, 무엇이 달라졌는지
async function goes(get, name, ...keys) {
  await act(async () => { get().set({ tab: 'acct', page: null, authReturn: null }); });
  await press(name);
  return keys.map((k) => get().st[k]);
}

test('탭은 다섯 — 우주·기록·스캔·탐색·프로필. 가운데의 스캔만 둥근 버튼이고, 고른 탭을 읽어 준다', async () => {
  const get = await open(), bar = findProps((p) => Array.isArray(p.tabs) && p.onChange);
  assert.deepEqual(bar.tabs.map((t) => [t.key, t.label, !!t.round]), [['universe', '우주', false], ['atlas', '기록', false], ['scan', '스캔', true], ['find', '탐색', false], ['acct', '프로필', false]]);
  const on = () => bar.tabs.map((t) => t.label).filter((name) => findProps((p) => p.accessibilityLabel === name && p.accessibilityRole === 'tab').accessibilityState.selected);
  for (const { label, key } of bar.tabs) { await press(label); assert.deepEqual([get().st.tab, on()], [key, [label]]); }
});

test('다른 화면에 덮여 있는 동안 탭 바는 그려져 있되 누르거나 읽을 수 없다', async () => {
  let cover; await mount(() => { const [covered, set] = React.useState(false); cover = (v) => act(async () => { set(v); }); return React.createElement(TabBar, { covered }); });
  assert.ok(button('기록'));
  await cover(true);
  assert.ok(!button('기록') && text().includes('기록'), text());
  await cover(false);
  assert.ok(button('기록'));
});

test('로그인 전, 기록도 없으면 — 게스트와 로그인 권유만. 셀 것이 없어 목록은 없다', async () => {
  const get = await open();
  assert.ok(text().includes('게스트') && text().includes('아직 시음 기록이 없어요') && text().includes('로그인하면'), text());
  for (const name of ['좋아요 0', '관심', '관심 0', '리뷰', '리뷰 0', '배지 0', '스캐너 열기']) assert.ok(!button(name), name);
  assert.ok(!text().includes('내 취향') && !text().includes('첫 바틀을 기록하면'), '로그인해야 기록할 수 있으니 로그인부터 권한다');
  assert.deepEqual(await goes(get, '로그인하기', 'page'), ['auth']);
  assert.deepEqual(await goes(get, '설정', 'page'), ['settings']);
});

test('로그인하지 않았어도 기록이 있으면 좋아요와 배지는 센다. 리뷰와 관심은 계정에 있어 세지 않는다', async () => {
  await open({ tasted: MIX });
  assert.ok(text().includes('마신 술 4개 · 3개국') && button('좋아요 0') && button('배지 1') && button('로그인하기'), text());
  assert.ok(!button('리뷰') && !button('리뷰 0') && !button('관심') && !button('관심 0'));
});

test('로그인하면 이름과 얼마나 마셨는지를 보여 준다. 메일 주소는 적지 않는다. 줄을 누르면 그 목록이 이 탭에서 열린다', async () => {
  account({ wrote: ['a', 'c'], saved: ['x', 'a'] });
  const get = await open({ signedIn: true, tasted: MIX });
  assert.ok(text().includes('BottleFriend') && text().includes('마신 술 4개 · 3개국') && !button('로그인하기') && !text().includes('a@b.com'), text());
  for (const [name, shelf] of [['좋아요 0', 'likes'], ['관심 1', 'wants'], ['리뷰 2', 'reviews'], ['배지 1', 'badges']]) {
    assert.deepEqual(await goes(get, name, 'tab', 'shelf', 'page'), ['acct', shelf, null], name); // 이미 마신 술은 관심으로 세지 않는다
    await press('← 프로필');
  }
  // 같은 곳으로 가는 문을 두 번 놓지 않는다 — 마신 술과 숫자로 본 기록은 기록 탭, 영상은 우주 탭, 스캔 기록은 스캔 탭, 문의는 설정에 있다
  for (const name of ['전체 보기', '숫자로 본 기록', '내 우주 영상 만들기', '스캔 기록', '문의하기']) assert.ok(!text().includes(name), name);
});

test('나라를 모르는 기록뿐이면 "0개국"이라고 하지 않는다', async () => {
  await open({ tasted: [rec('a', { iso: null })] });
  assert.ok(text().includes('마신 술 1개') && !text().includes('개국'), text());
});

test('리뷰와 관심을 받기 전에는 0이라고 하지 않는다', async () => {
  mockFetch(async (req) => (req.path === '/v1/auth/me' ? reply(200, loginBody().user) : reply(503, {})));
  await open({ signedIn: true, tasted: MIX });
  assert.ok(button('리뷰') && !button('리뷰 0') && button('관심') && !button('관심 0') && text().includes('–'), text());
});

test('로그인했는데 기록이 없으면 스캐너로, 맛을 모르는 술뿐이면 리뷰로 잇는다', async () => {
  const get = await open({ signedIn: true });
  assert.ok(text().includes('첫 바틀을 기록하면') && button('좋아요 0') && button('관심 0') && button('배지 0'), text());
  await press('배지 0');
  assert.ok(text().includes('7개 중 0개를 받았어요') && !text().includes('받은 배지'), `비어 있는 묶음은 없다: ${text()}`);
  assert.deepEqual(await goes(get, '프로필', 'shelf'), [null]);
  assert.deepEqual(await goes(get, '스캐너 열기', 'tab', 'page'), ['scan', null]);
  await unmount();
  await open({ signedIn: true, tasted: [rec('user:x', { n: '아무도 모르는 술', cl: 'light', abv: null, iso: null })] });
  assert.ok(text().includes('리뷰에서 맛을 매기면') && !button('스캐너 열기') && !text().includes('첫 바틀을 기록하면'), text());
});
