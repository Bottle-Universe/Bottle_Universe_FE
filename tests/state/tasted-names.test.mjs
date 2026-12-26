// 앱을 켤 때 저장된 시음 기록의 이름 맞추기(BUProvider) — 기록을 먼저 보여 주고, 서버 이름 → 앱에 든 이름 순으로 채운 뒤 저장한다.
// 실행: npm run test:state
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { gate, loginBody, mockFetch, reply, sleep } from '../auth/helpers.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import { bundled } from '../auth/stubs/collection-records.mjs';

process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';

// 화면 없이 스토어만 띄우는 데 필요한 만큼의 DOM
const listen = { addEventListener() {}, removeEventListener() {} };
globalThis.window = globalThis;
globalThis.document = { nodeType: 9, activeElement: null, ...listen };
globalThis.HTMLIFrameElement = class {};
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { createRoot } = await import('react-dom/client');
const { BUProvider, useBU } = await import('../../src/state/store.tsx');
const { BU } = await import('../../src/data/bottles.ts');
const { db } = await import('../../src/data/db.ts');
const { setSession, clearSession } = await import('../../src/auth/session.ts');

const old = (id, n) => ({ id, iso: '392', cat: 'sake', cl: 'ginjo', abv: 16, n, at: 1 });
const HAKKAISAN = { n: '八海山', nk: '핫카이산', ne: 'Hakkaisan' };
const names = () => BU.tastedList().map((r) => [r.id, r.nk]);
const settle = () => act(async () => { await sleep(20); });

let root = null;
let api = null;
async function mount() {
  function Probe() { api = useBU(); return null; }
  root = createRoot({ nodeType: 1, tagName: 'DIV', ownerDocument: document, ...listen });
  await act(async () => { root.render(React.createElement(BUProvider, null, React.createElement(Probe))); });
  await settle();
}

beforeEach(async () => { await clearSession(); secure.__reset(); asyncStore.__reset(); });
afterEach(async () => {
  await act(async () => { root.unmount(); });
  bundled.find = async () => [];
  BU.resetTasted([]);
});

test('게스트: 이름을 찾는 동안에도 기록이 보이고, 그사이 취소한 기록은 되살아나지 않는다', async () => {
  await db.setProfile({ name: 'Ghost', joined: 1, ghost: true });
  await db.setTasted('ghost', [old('sake_0209', '八海山'), old('sake_0300', '月山'), old('sake_0301', '未訳')]);
  const found = gate();
  bundled.find = async () => {
    await found.promise;
    return [{ id: 'sake_0209', ...HAKKAISAN }, { id: 'sake_0300', n: '月山', nk: '갓산', ne: 'Gassan' }, { id: 'sake_0301', n: '未訳', nk: null, ne: null }];
  };
  await mount();
  assert.deepEqual(names(), [['sake_0209', undefined], ['sake_0300', undefined], ['sake_0301', undefined]]);
  await act(async () => { api.unmarkTasted('sake_0300'); });
  const version = api.st.dataVersion;
  found.open();
  await settle();
  assert.deepEqual(names(), [['sake_0209', '핫카이산'], ['sake_0301', null]]);
  assert.ok(api.st.dataVersion > version, '화면을 다시 그린다');
  assert.deepEqual(await db.getTasted('ghost'), BU.tastedList(), '다음에는 찾지 않게 저장한다');
});

test('게스트: 앱에 든 이름을 읽지 못해도 기록은 그대로 보인다', async () => {
  await db.setProfile({ name: 'Ghost', joined: 1, ghost: true });
  await db.setTasted('ghost', [old('sake_0209', '八海山')]);
  bundled.find = async () => { throw new Error('파일을 읽지 못함'); };
  await mount();
  assert.deepEqual(BU.tastedList(), [old('sake_0209', '八海山')]);
});

test('로그인: 서버 이름을 먼저 쓰고, 서버에 못 닿으면 앱에 든 이름을 쓴다', async () => {
  const { user } = await setSession(loginBody());
  await db.setProfile({ name: 'BottleFriend', joined: 1, sub: user.id });
  const recs = [old('sake_0209', '八海山'), old('sake_0300', '月山')];
  const asked = [];
  bundled.find = async (list) => {
    const left = list.filter((r) => r.nk === undefined);
    asked.push(left.map((r) => r.id));
    return left.map((r) => ({ id: r.id, n: r.n, nk: '앱 이름', ne: null }));
  };
  const server = (up) => mockFetch(async (c) => {
    if (c.path === '/v1/auth/me') return reply(200, user);
    if (!up) return new Error('offline');
    return c.method === 'GET' && c.path === '/v1/users/me/products'
      ? reply(200, { items: recs.map((r) => ({ product: { id: r.id, name: r.n, ...(r.id === 'sake_0209' ? { name_ko: HAKKAISAN.nk, name_en: HAKKAISAN.ne } : {}), category: '사케' }, tasted_at: '2026-11-01T09:00:00Z' })), next_cursor: null })
      : reply(404, { error: { code: 'not_found' } });
  });

  server(true);
  await db.setTasted(user.id, recs);
  await mount();
  assert.deepEqual(names(), [['sake_0209', '핫카이산'], ['sake_0300', '앱 이름']]);
  assert.deepEqual(asked.at(-1), ['sake_0300']);
  assert.deepEqual(await db.getTasted(user.id), BU.tastedList());
  await act(async () => { root.unmount(); });

  server(false);
  await db.setTasted(user.id, recs);
  await mount();
  assert.deepEqual(names(), [['sake_0209', '앱 이름'], ['sake_0300', '앱 이름']]);
});

test('게스트: 이름을 채우는 동안 새로 등록해도 저장된 이름과 새 기록이 모두 남는다', async () => {
  await db.setProfile({ name: 'Ghost', joined: 1, ghost: true });
  await db.setTasted('ghost', [old('sake_0209', '八海山')]);
  const found = gate();
  bundled.find = async () => { await found.promise; return [{ id: 'sake_0209', ...HAKKAISAN }]; };
  await mount();
  // 등록이 예전 목록을 읽고 아직 쓰지 못한 사이에 이름 채우기가 끝난다
  const slow = gate();
  let writes = 0;
  asyncStore.hooks.onSet = (key) => (key === 'bu:tasted:ghost' && writes++ === 0 ? slow.promise : undefined);
  await act(async () => { api.markTasted(old('sake_0300', '月山')); });
  found.open();
  await settle();
  slow.open();
  await settle();
  assert.deepEqual(names(), [['sake_0209', '핫카이산'], ['sake_0300', undefined]]);
  assert.deepEqual(await db.getTasted('ghost'), BU.tastedList());
});

// ── 계정을 바꿀 때 ──
test('로그아웃하면 그 계정의 별은 바로 사라지고, 다음 계정의 기록을 읽는 사이에 남긴 기록도 잃지 않는다', async () => {
  const { user } = await setSession(loginBody()), ids = (list) => list.map((r) => r.id).sort();
  mockFetch(async (c) => (c.path === '/v1/auth/me' ? reply(200, user) : reply(404, { error: { code: 'not_found' } })));
  await db.setProfile({ name: 'BottleFriend', joined: 1, sub: user.id });
  await db.setTasted(user.id, [old('sake_0209', '八海山')]);
  await db.setTasted('anon', [old('sake_0300', '月山')]);
  await mount();
  assert.deepEqual(ids(BU.tastedList()), ['sake_0209']);
  const reading = gate();
  asyncStore.hooks.onGet = (k) => (k === 'bu:tasted:anon' ? reading.promise : null);
  await act(async () => { api.logout(); });
  await settle();
  assert.deepEqual(ids(BU.tastedList()), []);
  await act(async () => { api.markTasted(old('sake_0209', '八海山')); }); // 앞 계정에도 있던 술
  reading.open();
  await settle();
  assert.deepEqual(ids(BU.tastedList()), ['sake_0209', 'sake_0300']);
  assert.deepEqual(ids(await db.getTasted('anon')), ['sake_0209', 'sake_0300']);
});

test('기록을 읽는 사이에 남겼다가 취소한 술은, 먼저 읽어 둔 목록에 있어도 되살아나지 않는다', async () => {
  await db.setProfile({ name: 'Ghost', joined: 1, ghost: true });
  await db.setTasted('ghost', [old('sake_0209', '八海山'), old('sake_0300', '月山')]);
  const reading = gate();
  asyncStore.hooks.onGet = (k) => (k === 'bu:tastes:ghost' ? reading.promise : null); // 시음 기록은 읽었고, 함께 읽는 맛이 아직이다
  await mount();
  await act(async () => { api.markTasted(old('sake_0300', '月山')); });
  await act(async () => { api.unmarkTasted('sake_0300'); });
  reading.open();
  await settle();
  assert.deepEqual(BU.tastedList().map((r) => r.id), ['sake_0209']);
  assert.deepEqual((await db.getTasted('ghost')).map((r) => r.id), ['sake_0209']);
});
