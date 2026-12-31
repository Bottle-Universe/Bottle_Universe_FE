// 계정이 바뀌거나 기록이 달라지는 사이의 서버 동기화 — 앞 계정의 기록이 새 계정에 섞이지 않는지, 그새 지운 기록이 되살아나지 않는지, 로그인만 풀렸던 계정(새 폰으로 옮겨 프로필만 남은 경우)이 다시 로그인하면 서버와 합치는지. 요청 하나하나는 collection-api.test.mjs. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { gate, loginBody, mockFetch, reply } from '../auth/helpers.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';
import { server } from '../auth/stubs/collection-records.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';

const { button, mount, press, settle, text, unmount } = await import('./mount.mjs');
const { default: AccountScreen } = await import('../../src/screens/AccountScreen.tsx');
const { clearSession } = await import('../../src/auth/session.ts');
const { wantedCount } = await import('../../src/collection/favorites.ts');
const { BU } = await import('../../src/data/bottles.ts');
const { db } = await import('../../src/data/db.ts');
const { setLang } = await import('../../src/i18n/index.ts');
const { reviewCount } = await import('../../src/reviews/mine.ts');

const A = { id: 'user-a', email: 'a@b.com', nickname: '가가' }, B = { id: 'user-b', email: 'b@b.com', nickname: '나나' };
const rec = (id) => ({ id, iso: '826', cat: 'whisky', cl: 'light', abv: 40, n: id, nk: null, at: Date.UTC(2026, 10, 1) });
const row = (id, over = {}) => ({ product: { id, name: id, category: '위스키', is_active: true }, is_favorite: false, tasted_at: '2026-11-01T00:00:00Z', updated_at: '2026-11-01T00:00:00Z', ...over });
const MINE = 'whisky_0001', THERE = 'whisky_0003', GONE = 'whisky_0002'; // 기기에만 있는 것 · 서버에만 있는 것 · 지우기를 기다리는 것

let who, calls, kept, slow; // kept = 계정마다 서버에 있는 것 · slow = 관심 목록의 답을 붙들어 두는 문
const owner = (c) => String(c.headers.Authorization ?? '').replace('Bearer T-', '');
const PATH = '/v1/users/me/products';
beforeEach(async () => {
  setLang('ko'); await clearSession(); secure.__reset(); asyncStore.__reset(); BU.resetTasted([]);
  who = A; slow = null; kept = { [A.id]: { tasted: [THERE] } };
  server.record = async (s) => rec(s.product.id);
  calls = mockFetch(async (req) => {
    if (req.path === '/v1/auth/email/login') return reply(200, loginBody({ access_token: `T-${who.id}`, refresh_token: `R-${who.id}`, user: who }));
    if (req.path === '/v1/auth/me') return reply(200, who);
    const { tasted = [], wants = [], reviews = [] } = kept[owner(req)] ?? {}, list = (items) => reply(200, { items, results: [], next_cursor: null });
    if (req.path === '/v1/users/me/reviews') return list(reviews.map((id) => ({ id: `r-${id}`, product_id: id, type: 'short', body: null, scores: { sweet: 5 }, analysis: { status: 'not_required' }, updated_at: null })));
    if (slow && req.url.includes('favorite')) await slow.promise;
    if (req.method === 'GET' && req.path === PATH) return list(req.url.includes('favorite') ? wants.map((id) => row(id, { is_favorite: true, tasted_at: null })) : tasted.map((id) => row(id)));
    return list([]);
  });
});
afterEach(async () => { await unmount(); server.record = async () => null; BU.resetTasted([]); setLang('en'); });

async function logIn(get, user) {
  who = user;
  await act(async () => { get().set({ authEmail: user.email, authPassword: 'Password123!' }); });
  await act(async () => { await get().emailLogin(); });
  await settle(40);
}
// n 번째 요청부터 서버의 기록을 바꾸려 한 것 — 누구의 토큰으로 무엇을
const writes = (n = 0) => calls.slice(n).filter((c) => c.method !== 'GET' && c.path.startsWith(PATH)).map((c) => `${owner(c)} ${c.method} ${c.body?.items ? c.body.items.map((x) => x.product_id).join() : c.path.split('/').at(-2)}`);
const have = () => [...BU.drunk].sort();
// 서버에만 있는 술의 이름을 찾는 동안 멈춰 세운다
function hold() { const door = gate(); server.record = async (s) => { await door.promise; return rec(s.product.id); }; return door; }

test('합치는 도중에 다른 계정으로 바꿔도 앞 계정의 기록이 새 계정에 올라가거나, 새 계정의 기록이 지워지지 않는다', async () => {
  await db.setTasted(A.id, [rec(MINE)]); await db.addRemoved(A.id, [GONE]);
  const door = hold(), get = await mount();
  await logIn(get, A);
  await act(async () => { get().logout(); }); await settle(40);
  await logIn(get, B);
  const n = calls.length;
  door.open(); await settle(60);
  assert.deepEqual([writes(n), have()], [[], []]);
  assert.deepEqual([(await db.getTasted(B.id)).map((r) => r.id), (await db.getTasted(A.id)).map((r) => r.id), [...await db.getRemoved(A.id)]], [[], [MINE], [GONE]], '앞 계정의 것은 그 계정에 남아 다음 로그인을 기다린다');
  await act(async () => { get().logout(); }); await settle(40);
  const back = calls.length;
  await logIn(get, A); await settle(40);
  assert.deepEqual([writes(back).sort(), have(), [...await db.getRemoved(A.id)]], [[`${A.id} DELETE ${GONE}`, `${A.id} POST ${MINE}`], [MINE, THERE], []]);
});

test('합치는 사이에 지운 기록은 서버에 다시 올라가지도, 기기에 되살아나지도 않는다', async () => {
  await db.setTasted(A.id, [rec(MINE)]);
  const door = hold(), get = await mount();
  await logIn(get, A);
  await act(async () => { get().registerTasting(rec(THERE)); }); await settle();
  await act(async () => { get().unmarkTasted(MINE); get().unmarkTasted(THERE); }); await settle(40);
  const n = calls.length;
  door.open(); await settle(60);
  assert.deepEqual([writes(n).filter((w) => !w.includes('DELETE')), have(), await db.getTasted(A.id)], [[], [], []]);
});

test('새 폰으로 옮겨 로그인만 풀린 계정 — 이름과 기록은 그대로 보이고 로그인을 권한다. 다시 로그인하면 바로 서버와 합치고 관심과 리뷰를 받는다', async () => {
  kept[A.id] = { tasted: [THERE], wants: ['whisky_0008'], reviews: [THERE] };
  await db.setProfile({ name: A.nickname, sub: A.id, joined: 1 }); await db.setTasted(A.id, [rec(MINE)]);
  const get = await mount(AccountScreen);
  await act(async () => { get().set({ introOn: false, tab: 'acct' }); }); await settle(40);
  assert.ok(text().includes(A.nickname) && text().includes('마신 술 1개') && button('로그인하기'), text());
  assert.ok(button('좋아요 0') && !button('관심') && !button('리뷰'), '계정에 있는 것은 로그인해야 본다');
  for (const shelf of ['wants', 'reviews']) { await act(async () => { get().set({ shelf }); }); await settle(); assert.ok(button('로그인하기') && !button('← 프로필'), shelf); }
  assert.deepEqual([calls.length, wantedCount(), reviewCount()], [0, null, null], '받을 수 없는 것을 묻지 않는다');

  await logIn(get, A);
  await act(async () => { get().set({ page: null, shelf: null }); }); await settle(40);
  assert.deepEqual([writes(), have(), (await db.getTasted(A.id)).length], [[`${A.id} POST ${MINE}`], [MINE, THERE], 2]);
  assert.ok(button('관심 1') && button('리뷰 1') && !button('로그인하기'), text());
});

test('로그인이 풀린 동안 지운 기록은, 다시 로그인하면 서버에서도 지워진다', async () => {
  await db.setProfile({ name: A.nickname, sub: A.id, joined: 1 }); await db.setTasted(A.id, [rec(MINE), rec(THERE)]);
  const get = await mount();
  await act(async () => { get().unmarkTasted(THERE); }); await settle();
  assert.deepEqual([calls.length, [...await db.getRemoved(A.id)]], [0, [THERE]]);
  await logIn(get, A);
  assert.deepEqual([writes().sort(), have(), [...await db.getRemoved(A.id)]], [[`${A.id} DELETE ${THERE}`, `${A.id} POST ${MINE}`], [MINE], []]);
});

test('보던 목록은 로그아웃하면 잊는다 — 다시 로그인해 새로 받는 동안 예전 것이 스치지 않는다', async () => {
  kept[A.id] = { wants: ['whisky_0008'] };
  const get = await mount(AccountScreen);
  await logIn(get, A);
  await act(async () => { get().set({ introOn: false, page: null, tab: 'acct' }); });
  await press('관심 1'); await settle(40);
  assert.ok(text().includes('whisky_0008'), text());
  await press('← 프로필');
  await act(async () => { get().logout(); }); await settle(40);
  kept[A.id] = { wants: ['whisky_0009'] }; slow = gate();
  await logIn(get, A);
  await act(async () => { get().set({ introOn: false, page: null, tab: 'acct' }); });
  await press('관심');
  assert.ok(button('← 프로필') && !text().includes('whisky_0008'), text());
  slow.open(); await settle(40);
  assert.ok(text().includes('whisky_0009'), text());
});
