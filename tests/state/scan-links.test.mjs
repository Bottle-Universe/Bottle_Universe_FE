// 스캔 탭에서 이어지는 곳 — 오른쪽 위의 스캔 기록, 탐색 탭의 이름으로 찾기. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { loginBody, mockFetch, reply } from '../auth/helpers.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';

const { button, mount, press, settle, unmount } = await import('./mount.mjs');
const { default: ScannerScreen } = await import('../../src/screens/ScannerScreen.tsx');
const { clearSession, setSession } = await import('../../src/auth/session.ts');
const { setAiConsent } = await import('../../src/legal/aiConsent.ts');
const { setLang } = await import('../../src/i18n/index.ts');

beforeEach(async () => {
  setLang('ko'); await clearSession(); secure.__reset(); asyncStore.__reset();
  mockFetch(async (req) => (req.path === '/v1/auth/me' ? reply(200, loginBody().user) : reply(200, { items: [], results: [], next_cursor: null })));
});
afterEach(async () => { await unmount(); setLang('en'); });

async function open(signedIn) {
  if (signedIn) await setSession(loginBody());
  const get = await mount(ScannerScreen);
  await settle(40);
  await act(async () => { get().set({ introOn: false, tab: 'scan' }); });
  await settle();
  return get;
}

test('스캔 기록은 로그인한 계정에만 있다. 사진을 자르는 동안에는 자리를 비켜 준다', async () => {
  await open(false);
  assert.ok(!button('스캔 기록'));
  await unmount();
  const get = await open(true);
  assert.ok(button('스캔 기록'));
  await act(async () => { get().set({ photo: 'file:///cache/a.jpg', photoSize: { width: 1200, height: 1600 } }); });
  assert.ok(!button('스캔 기록'));
  await act(async () => { get().set({ photo: null, photoSize: null }); });
  await press('스캔 기록');
  assert.deepEqual([get().st.page, get().st.tab], ['scans', 'scan']);
});

test('이름 검색은 탐색 탭의 이름으로 찾기를 바로 연다. AI 스캔을 거부했을 때의 안내도 같다', async () => {
  const get = await open(true);
  await press('이름 검색');
  assert.deepEqual([get().st.tab, get().st.finding], ['find', 'name']);
  await act(async () => { get().set({ tab: 'scan', finding: null }); await setAiConsent('denied'); });
  await settle();
  await press('이름으로 검색하기');
  assert.deepEqual([get().st.tab, get().st.finding], ['find', 'name']);
});
