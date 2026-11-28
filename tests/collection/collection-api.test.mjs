// 시음 기록 ↔ 서버 보관함 동기화 (api.bottleuniverse.app v0.2.0: PUT/GET /v1/users/me/products…).
// 실행: npm run test:collection  (인증 테스트와 같은 resolve 훅·스텁 사용)
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mockFetch, reply, loginBody } from '../auth/helpers.mjs';

const S = await import('../../src/auth/session.ts');
const C = await import('../../src/collection/api.ts');

const err = (code) => ({ error: { code, message: 'x' } });
const rec = (id, at = Date.UTC(2026, 10, 20, 3, 0, 0)) => ({ id, iso: '826', cat: 'whisky', cl: 'sherry', abv: 43, n: id, at });
const prod = (id) => ({ id, name: 'P ' + id, brand: '', category: '위스키', country: '스코틀랜드', region: '', abv: 43, image_url: null, is_active: true });
const item = (id, tasted_at = '2026-11-01T09:00:00Z') => ({ product: prod(id), is_favorite: false, tasted_at, created_at: tasted_at, updated_at: tasted_at });

beforeEach(async () => {
  await S.setSession(loginBody());
  S.setForcedLogoutHandler(() => {});
});

test('pushTasted: PUT /v1/users/me/products/{id}/tasted, 토큰·시간대 포함 시각을 보낸다', async () => {
  const calls = mockFetch(async () => reply(200, { product_id: 'whisky_wd_0695', is_favorite: false, tasted: true, tasted_at: '2026-11-20T03:00:00Z', updated_at: '2026-11-20T03:00:00Z' }));
  assert.equal(await C.pushTasted(rec('whisky_wd_0695')), 'ok');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'PUT');
  assert.equal(calls[0].path, '/v1/users/me/products/whisky_wd_0695/tasted');
  assert.equal(calls[0].headers.Authorization, 'Bearer ACCESS-1');
  assert.deepEqual(calls[0].body, { tasted_at: '2026-11-20T03:00:00.000Z' });
});

test('pushTasted: 404 product_not_found → unavailable, 5xx·네트워크 → failed', async () => {
  mockFetch(async () => reply(404, err('product_not_found')));
  assert.equal(await C.pushTasted(rec('rochefort')), 'unavailable');
  mockFetch(async () => reply(503, err('service_unavailable')));
  assert.equal(await C.pushTasted(rec('a')), 'failed');
  mockFetch(async () => new Error('offline'));
  assert.equal(await C.pushTasted(rec('a')), 'failed');
});

test('pushTasted: 직접 추가한 바틀(user:…)·비로그인은 보내지 않는다', async () => {
  const calls = mockFetch(async () => reply(200, {}));
  assert.equal(await C.pushTasted(rec('user:my-bottle')), 'skipped');
  await S.clearSession();
  assert.equal(await C.pushTasted(rec('whisky_wd_0695')), 'skipped');
  assert.equal(calls.length, 0);
});

test('fetchTasted: filter=tasted 로 커서 페이지를 끝까지 읽는다', async () => {
  const calls = mockFetch(async (c) => {
    const u = new URL(c.url);
    return u.searchParams.get('cursor') === 'p2'
      ? reply(200, { items: [item('b', null)], next_cursor: null })
      : reply(200, { items: [item('a')], next_cursor: 'p2' });
  });
  const out = await C.fetchTasted();
  assert.equal(calls.length, 2);
  const q = new URL(calls[0].url).searchParams;
  assert.equal(q.get('filter'), 'tasted');
  assert.equal(q.get('limit'), '50');
  assert.deepEqual(out.map((s) => s.product.id), ['a', 'b']);
  assert.equal(out[0].tastedAt, Date.parse('2026-11-01T09:00:00Z'));
  assert.equal(out[1].tastedAt, null);
});

test('fetchTasted: 실패하면 CollectionSyncError (로컬은 손대지 않게)', async () => {
  mockFetch(async () => reply(500, err('internal_error')));
  await assert.rejects(C.fetchTasted(), (e) => e instanceof C.CollectionSyncError && e.status === 500);
});

test('planSync: 서버에만 → pull, 로컬에만(서버 상품 후보) → push, user:·로컬 전용은 제외', () => {
  const local = [rec('both'), rec('localonly'), rec('user:x'), rec('known-missing')];
  const server = [{ product: prod('both'), tastedAt: 1 }, { product: prod('serveronly'), tastedAt: 2 }];
  const { pull, push } = C.planSync(local, server, new Set(['known-missing']));
  assert.deepEqual(pull.map((s) => s.product.id), ['serveronly']);
  assert.deepEqual(push.map((r) => r.id), ['localonly']);
});

test('syncTasted: 받고(toRecord) 올리고, 서버 상품이 아닌 건 unavailable 로 돌려준다', async () => {
  const puts = [];
  mockFetch(async (c) => {
    if (c.method === 'GET') return reply(200, { items: [item('serveronly'), item('both')], next_cursor: null });
    puts.push(c.path);
    return c.path.includes('/rochefort/') ? reply(404, err('product_not_found')) : reply(200, {});
  });
  const local = [rec('both'), rec('whisky_wd_0695'), rec('rochefort'), rec('user:mine')];
  const out = await C.syncTasted(local, new Set(), async (s) => ({ ...rec(s.product.id, s.tastedAt), n: s.product.name }));
  assert.deepEqual(out.pulled.map((r) => [r.id, r.n, r.at]), [['serveronly', 'P serveronly', Date.parse('2026-11-01T09:00:00Z')]]);
  assert.deepEqual(puts.sort(), ['/v1/users/me/products/rochefort/tasted', '/v1/users/me/products/whisky_wd_0695/tasted']);
  assert.equal(out.pushed, 1);
  assert.deepEqual(out.unavailable, ['rochefort']);
  assert.equal(out.failed, 0);
});

test('syncTasted: 세션이 끊기면(refresh 실패) 남은 업로드를 멈추고 실패로 센다', async () => {
  let puts = 0;
  mockFetch(async (c) => {
    if (c.method === 'GET') return reply(200, { items: [], next_cursor: null });
    if (c.path === '/v1/auth/refresh') return reply(401, err('invalid_refresh_token'));
    puts++;
    return reply(401, err('invalid_access_token'));
  });
  const local = Array.from({ length: 10 }, (_, i) => rec('p' + i));
  const out = await C.syncTasted(local, new Set(), async () => null);
  assert.equal(out.pushed, 0);
  assert.equal(out.failed, 10);
  assert.ok(puts < 10, `업로드가 멈춰야 함 (보낸 수 ${puts})`);
});

test('syncTasted: 비로그인이면 아무 요청도 보내지 않는다', async () => {
  await S.clearSession();
  const calls = mockFetch(async () => reply(200, {}));
  const out = await C.syncTasted([rec('a')], new Set(), async () => null);
  assert.deepEqual(out, { pulled: [], pushed: 0, unavailable: [], failed: 0 });
  assert.equal(calls.length, 0);
});
