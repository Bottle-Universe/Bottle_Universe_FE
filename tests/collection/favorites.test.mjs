// 관심에 담은 술의 개수(collection/favorites.ts) — 다 받아 보기 전에는 모른다고 하고, 마신 술은 세지 않는다. 실행: npm run test:collection
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loginBody, mockFetch, reply } from '../auth/helpers.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';

const { clearSession, setSession } = await import('../../src/auth/session.ts');
const { clearFavorites, isFavorite, loadFavorites, markFavorite, retryFavorites, wantedCount } = await import('../../src/collection/favorites.ts');
const { BU } = await import('../../src/data/bottles.ts');

const item = (id) => ({ product: { id, name: id, category: '위스키', is_active: true }, is_favorite: true, tasted_at: null, updated_at: '2026-12-01T00:00:00Z' });
let answer;
beforeEach(async () => {
  await clearSession(); secure.__reset(); asyncStore.__reset(); clearFavorites(); BU.resetTasted([]);
  mockFetch(async (req) => { const out = answer(new URL(req.url).searchParams.get('cursor')); return out ? reply(200, out) : reply(503, {}); });
  await setSession(loginBody());
});

test('목록을 다 받아야 센다. 여러 쪽이면 모두 받은 뒤에', async () => {
  answer = (cursor) => (cursor ? { items: [item('c')], next_cursor: null } : { items: [item('a'), item('b')], next_cursor: 'n' });
  assert.equal(wantedCount(), null);
  const all = loadFavorites();
  assert.equal(wantedCount(), null, '받는 동안에도 0이라고 하지 않는다');
  await all;
  assert.equal(wantedCount(), 3);
  BU.resetTasted([{ id: 'b', n: 'b', cat: 'whisky', cl: 'light', abv: 40, iso: null, at: 1 }]);
  assert.equal(wantedCount(), 2, '마신 술은 관심에서 빠진다');
});

test('하나도 없으면 0, 받지 못했으면 모르는 채로 두었다가 다시 받는다', async () => {
  answer = () => null;
  await loadFavorites();
  assert.equal(wantedCount(), null);
  markFavorite('x', true);
  assert.deepEqual([isFavorite('x'), wantedCount()], [true, null], '하나를 담았다고 모두 센 것은 아니다');
  answer = () => ({ items: [], next_cursor: null });
  retryFavorites(); await new Promise((r) => setTimeout(r, 20));
  assert.equal(wantedCount(), 0);
});

test('로그아웃하면 앞 계정의 개수를 남기지 않는다', async () => {
  answer = () => ({ items: [], next_cursor: null });
  await loadFavorites();
  assert.equal(wantedCount(), 0);
  clearFavorites();
  assert.equal(wantedCount(), null, '담은 것이 없던 계정이라도 다시 모르는 상태로');
});
