// 나 탭과 탭 바 — 이름과 마신 개수, 내 취향, 배지 일곱 개, 다섯 탭. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { loginBody, mockFetch, reply } from '../auth/helpers.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';

const { button, findProps, mount, press, settle, text, unmount } = await import('./mount.mjs');
const { default: AccountScreen } = await import('../../src/screens/AccountScreen.tsx');
const { default: TabBar } = await import('../../src/components/TabBar.tsx');
const { computeQuestData } = await import('../../src/data/quests.ts');
const { BU } = await import('../../src/data/bottles.ts');
const { useBU } = await import('../../src/state/store.tsx');
const { clearSession, setSession } = await import('../../src/auth/session.ts');
const { setLang } = await import('../../src/i18n/index.ts');

beforeEach(async () => {
  setLang('ko'); await clearSession(); secure.__reset(); asyncStore.__reset();
  mockFetch(async (req) => (req.path === '/v1/auth/me' ? reply(200, loginBody().user) : reply(200, { items: [], results: [], next_cursor: null })));
});
afterEach(async () => { await unmount(); BU.resetTasted([]); setLang('en'); });

const rec = (id, over = {}) => ({ id, iso: '826', cat: 'whisky', cl: 'sherry', abv: 43, n: id, at: 1, ...over });
const Me = () => (useBU().st.tab === 'acct' ? React.createElement(AccountScreen) : null);
async function open({ signedIn = false, tasted = [] } = {}) {
  if (signedIn) await setSession(loginBody());
  const get = await mount(Me, TabBar);
  await settle(40);
  await act(async () => { BU.resetTasted(tasted); get().set((s) => ({ introOn: false, tab: 'acct', dataVersion: s.dataVersion + 1 })); });
  await settle();
  return get;
}

test('탭은 다섯 — 우주·도감·스캔·탐색·나. 가운데의 스캔만 둥근 버튼이고, 고른 탭을 읽어 준다', async () => {
  const get = await open(), bar = findProps((p) => Array.isArray(p.tabs) && p.onChange);
  assert.deepEqual(bar.tabs.map((t) => [t.key, t.label, !!t.round]), [['universe', '우주', false], ['atlas', '도감', false], ['scan', '스캔', true], ['find', '탐색', false], ['acct', '나', false]]);
  const on = () => bar.tabs.map((t) => t.label).filter((name) => findProps((p) => p.accessibilityLabel === name && p.accessibilityRole === 'tab').accessibilityState.selected);
  for (const { label, key } of bar.tabs) { await press(label); assert.deepEqual([get().st.tab, on()], [key, [label]]); }
});

test('로그인 전에는 게스트로, 기록과 배지는 똑같이 보인다. 로그인과 설정으로 갈 수 있다', async () => {
  const get = await open();
  assert.ok(text().includes('게스트') && text().includes('시음 0개 · 0개국') && text().includes('첫 바틀을 기록하면') && text().includes('0 / 7'));
  assert.ok(!button('리포트 보기'), '기록이 없으면 리포트도 없다');
  await press('로그인하기');
  assert.equal(get().st.page, 'auth');
  await act(async () => { get().set({ page: null, authReturn: null }); });
  await press('설정');
  assert.equal(get().st.page, 'settings');
});

test('로그인하면 이름과 마신 개수, 취향을 보여 준다. 메일 주소는 적지 않는다', async () => {
  const get = await open({ signedIn: true, tasted: [rec('a'), rec('b'), rec('c', { cat: 'wine', cl: 'red', abv: 13, iso: '250' }), rec('d', { cat: 'beer', cl: 'lager', abv: 5, iso: '276' })] });
  assert.ok(text().includes('BottleFriend') && text().includes('시음 4개 · 3개국') && !button('로그인하기') && !text().includes('a@b.com'));
  for (const part of ['위스키', '50%', '25%', '가장 많은 향미', '평균 도수']) assert.ok(text().includes(part), part);
  await press('리포트 보기');
  assert.equal(get().st.page, 'report');
});

test('배지는 일곱 개가 모두 보인다. 누르면 설명과 바로 가기가 열리고, 다시 누르면 닫힌다', async () => {
  const get = await open({ tasted: [rec('a'), rec('b')] }), { quests, questDone } = computeQuestData();
  assert.equal(quests.length, 7);
  assert.ok(text().includes(`${questDone} / 7`));
  const label = (q) => `${q.name}, ${q.done ? '획득' : `${q.cur} / ${q.max}`}`;
  for (const q of quests) assert.ok(button(label(q)), label(q));
  const [first, world] = quests;
  await press(label(first));
  assert.ok(text().includes(first.d) && text().includes('획득 완료') && !button('스캐너 열기'), '딴 배지에는 바로 가기가 없다');
  await press(label(world));
  assert.ok(text().includes(world.d) && !text().includes(first.d));
  await press('지구본에서 찾기');
  assert.deepEqual([get().st.tab, get().st.uniMode], ['universe', 'globe']);
  await act(async () => { get().set({ tab: 'acct' }); });
  await press(label(world));
  await press(label(world));
  assert.ok(!text().includes(world.d));
});
