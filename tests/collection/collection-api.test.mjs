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

// 서버 일괄 업로드 흉내 — 전부 적용 또는 전부 미적용. 서버에 없는 상품이 섞이면 404 product_not_found.
const UNKNOWN = new Set(['rochefort']);
const batchServer = (calls, getItems = []) => async (c) => {
  if (c.method === 'GET') return reply(200, { items: getItems, next_cursor: null });
  calls.push(`${c.method} ${c.path}` + (c.body?.items ? ` [${c.body.items.map((x) => x.product_id).join(',')}]` : ''));
  if (c.path.endsWith('/tasted:batch')) {
    return c.body.items.some((x) => UNKNOWN.has(x.product_id))
      ? reply(404, err('product_not_found'))
      : reply(200, { items: c.body.items.map((x) => ({ product_id: x.product_id, is_favorite: false, tasted: true, tasted_at: x.tasted_at ?? null, updated_at: null })) });
  }
  return [...UNKNOWN].some((u) => c.path.includes(`/${u}/`)) ? reply(404, err('product_not_found')) : reply(200, {});
};

test('syncTasted: 받고(toRecord) 올리고, 일괄이 거절되면 1건씩 다시 보내 서버 상품이 아닌 것만 unavailable', async () => {
  const calls = [];
  mockFetch(batchServer(calls, [item('serveronly'), item('both')]));
  const local = [rec('both'), rec('whisky_wd_0695'), rec('rochefort'), rec('user:mine')];
  const out = await C.syncTasted(local, new Set(), async (s) => ({ ...rec(s.product.id, s.tastedAt), n: s.product.name }));
  assert.deepEqual(out.pulled.map((r) => [r.id, r.n, r.at]), [['serveronly', 'P serveronly', Date.parse('2026-11-01T09:00:00Z')]]);
  assert.deepEqual(calls[0], 'POST /v1/users/me/products/tasted:batch [whisky_wd_0695,rochefort]'); // user: 는 보내지 않음
  assert.deepEqual(calls.slice(1).sort(), ['PUT /v1/users/me/products/rochefort/tasted', 'PUT /v1/users/me/products/whisky_wd_0695/tasted']);
  assert.equal(out.pushed, 1);
  assert.deepEqual(out.unavailable, ['rochefort']);
  assert.equal(out.failed, 0);
});

test('syncTasted: 일괄 업로드가 받아들여지면 요청 1번(시각 포함), 100개씩 나눠 보냄', async () => {
  const calls = [];
  mockFetch(batchServer(calls));
  const local = Array.from({ length: 230 }, (_, i) => rec('p' + i, Date.UTC(2026, 10, 1) + i * 1000));
  const out = await C.syncTasted(local, new Set(), async () => null);
  const posts = calls.filter((c) => c.startsWith('POST'));
  assert.equal(posts.length, 3); // 100 + 100 + 30
  assert.equal(calls.filter((c) => c.startsWith('PUT')).length, 0);
  assert.deepEqual([out.pushed, out.failed, out.unavailable.length], [230, 0, 0]);
});

test('pushTastedBatch: 요청 형식 · 결과 구분(서버 오류는 1건씩 다시 두드리지 않음)', async () => {
  const calls = mockFetch(async () => reply(200, { items: [] }));
  assert.equal(await C.pushTastedBatch([rec('a'), rec('user:x'), rec('b', null)]), 'ok');
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].path, '/v1/users/me/products/tasted:batch');
  assert.equal(calls[0].headers.Authorization, 'Bearer ACCESS-1');
  assert.deepEqual(calls[0].body, { items: [{ product_id: 'a', tasted_at: '2026-11-20T03:00:00.000Z' }, { product_id: 'b' }] });
  mockFetch(async () => reply(503, err('service_unavailable')));
  assert.equal(await C.pushTastedBatch([rec('a')]), 'failed');
  mockFetch(async () => reply(422, err('validation_error')));
  assert.equal(await C.pushTastedBatch([rec('a')]), 'rejected');
  mockFetch(async () => reply(404, err('not_found'))); // 일괄 API 가 없는 서버
  assert.equal(await C.pushTastedBatch([rec('a')]), 'rejected');
  assert.equal(await C.pushTastedBatch([rec('user:only')]), 'skipped');
});

test('syncTasted: 일괄이 서버 오류면 1건씩 보내지 않고 실패로 세어 다음 동기화로', async () => {
  const calls = [];
  mockFetch(async (c) => {
    if (c.method === 'GET') return reply(200, { items: [], next_cursor: null });
    calls.push(c.method + ' ' + c.path);
    return reply(503, err('service_unavailable'));
  });
  const out = await C.syncTasted([rec('a'), rec('b'), rec('c')], new Set(), async () => null);
  assert.deepEqual(calls, ['POST /v1/users/me/products/tasted:batch']);
  assert.deepEqual([out.pushed, out.failed], [0, 3]);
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
  assert.deepEqual(out, { pulled: [], renamed: [], pushed: 0, unavailable: [], removed: [], failed: 0 });
  assert.equal(calls.length, 0);
});

// ── 시음 취소 · 동기화 시 삭제 재시도 ──

test('removeTasted: DELETE …/tasted, 서버 상품이 아니면(이미 로컬 전용) 성공으로 본다', async () => {
  const calls = mockFetch(async (c) => (c.path.includes('/rochefort/') ? reply(404, err('product_not_found')) : reply(200, { product_id: 'a', is_favorite: false, tasted: false, tasted_at: null, updated_at: null })));
  assert.equal(await C.removeTasted('whisky_wd_0695'), 'ok');
  assert.equal(calls[0].method, 'DELETE');
  assert.equal(calls[0].path, '/v1/users/me/products/whisky_wd_0695/tasted');
  assert.equal(await C.removeTasted('rochefort'), 'ok');
  assert.equal(await C.removeTasted('user:mine'), 'skipped');
  assert.equal(calls.length, 2);
});

test('planSync: 이 기기에서 취소한 기록은 서버에서 다시 받지 않고 삭제 대상으로', () => {
  const server = [{ product: prod('gone'), tastedAt: 1 }, { product: prod('keep'), tastedAt: 2 }];
  const { pull, remove } = C.planSync([], server, new Set(), new Set(['gone', 'retasted']));
  assert.deepEqual(pull.map((s) => s.product.id), ['keep']);
  assert.deepEqual(remove.sort(), ['gone', 'retasted']);
  // 취소 후 다시 등록해 로컬에 있으면 삭제하지 않는다
  assert.deepEqual(C.planSync([rec('retasted')], [], new Set(), new Set(['retasted'])).remove, []);
});

test('syncTasted: 삭제 대기 기록은 DELETE 를 재시도하고 끝난 것만 removed 로 돌려준다', async () => {
  const dels = [];
  mockFetch(async (c) => {
    if (c.method === 'GET') return reply(200, { items: [item('gone'), item('fail')], next_cursor: null });
    dels.push(c.path);
    return c.path.includes('/fail/') ? reply(503, err('service_unavailable')) : reply(200, {});
  });
  const out = await C.syncTasted([], new Set(), async (s) => rec(s.product.id), new Set(['gone', 'fail']));
  assert.deepEqual(out.pulled, []); // 취소한 기록을 되살리지 않는다
  assert.deepEqual(dels.sort(), ['/v1/users/me/products/fail/tasted', '/v1/users/me/products/gone/tasted']);
  assert.deepEqual(out.removed, ['gone']);
  assert.equal(out.failed, 1);
});

// 합치는 사이에 달라지는 것 — on 은 아직 같은 계정인지, has 는 지금 기기에 있는 기록인지
const live = (ids) => { const now = { signedIn: true, kept: new Set(ids) }; return Object.assign(now, { on: () => now.signedIn, has: (id) => now.kept.has(id) }); };

test('syncTasted: 합치는 사이에 계정이 바뀌면 그 뒤로는 아무 요청도 보내지 않는다 — 새 계정의 기록을 바꾸게 된다', async () => {
  const local = [rec('mine'), rec('rochefort')], removed = new Set(['gone']);
  // leave 는 계정이 바뀌는 때. 그때까지 보낸 것만 남아야 한다
  const run = async (leave, pages = 1) => {
    const sent = [], now = live(['mine', 'rochefort']);
    const step = (name) => { sent.push(name); if (name === leave) now.signedIn = false; };
    mockFetch(async (c) => {
      const page = Number(new URL(c.url).searchParams.get('cursor') ?? 1);
      step(c.method === 'GET' ? `받기 ${page}` : c.path.endsWith(':batch') ? '올리기' : `${c.method} ${c.path.split('/').at(-2)}`);
      if (c.method === 'GET') return reply(200, { items: [item(`new${page}`)], next_cursor: page < pages ? String(page + 1) : null });
      return c.path.endsWith(':batch') || c.path.includes('/rochefort/') ? reply(404, err('product_not_found')) : reply(200, {});
    });
    const out = await C.syncTasted(local, new Set(), async (s) => { step(`이름 ${s.product.id}`); return rec(s.product.id); }, removed, now);
    return { sent, out };
  };
  const all = (await run(null, 2)).sent;
  assert.deepEqual([all.slice(0, 5), all.slice(5).sort()], [['받기 1', '받기 2', '이름 new1', '이름 new2', '올리기'], ['DELETE gone', 'PUT mine', 'PUT rochefort']], '그대로면 끝까지');
  for (const [leave, pages, sent] of [['받기 1', 2, ['받기 1']], ['이름 new1', 2, ['받기 1', '받기 2', '이름 new1']], ['올리기', 1, ['받기 1', '이름 new1', '올리기']]]) {
    const got = await run(leave, pages);
    assert.deepEqual([got.sent, got.out.pushed, got.out.unavailable, got.out.removed], [sent, 0, [], []], leave);
  }
});

test('syncTasted: 합치는 사이에 지운 기록은 올리지 않고, 올리는 도중에 지웠으면 다시 지운다. 그새 다시 기록한 술은 지우지 않는다', async () => {
  const run = async (kept, onSend = () => {}, removed = new Set()) => {
    const calls = [], now = live(kept), serve = batchServer(calls);
    mockFetch(async (c) => { onSend(c, now.kept); return serve(c); });
    const out = await C.syncTasted([rec('a'), rec('b'), rec('c')], new Set(), async () => null, removed, now);
    return { calls, out };
  };
  const BATCH = 'POST /v1/users/me/products/tasted:batch', DEL_B = 'DELETE /v1/users/me/products/b/tasted';
  let got = await run(['a', 'c']);
  assert.deepEqual([got.calls, got.out.pushed], [[`${BATCH} [a,c]`], 2], '올리기 전에 지웠다');
  got = await run([]);
  assert.deepEqual(got.calls, [], '모두 지웠으면 빈 요청도 보내지 않는다');
  got = await run(['a', 'b', 'c'], (c, kept) => { if (c.path.endsWith(':batch')) kept.delete('b'); });
  assert.deepEqual([got.calls, got.out.removed], [[`${BATCH} [a,b,c]`, DEL_B], ['b']], '묶어 올리는 도중에 지웠다');
  got = await run(['a', 'b', 'c', 'back'], undefined, new Set(['back', 'gone']));
  assert.deepEqual([got.calls, got.out.removed], [[`${BATCH} [a,b,c]`, 'DELETE /v1/users/me/products/gone/tasted'], ['gone']], '삭제를 기다리던 술을 그새 다시 기록했다');
  // 묶음이 거절되어 하나씩 올릴 때도 같다
  UNKNOWN.add('a');
  got = await run(['a', 'b', 'c'], (c, kept) => { if (c.method === 'PUT' && c.path.includes('/b/')) kept.delete('b'); if (c.path.endsWith(':batch')) kept.delete('c'); });
  UNKNOWN.delete('a');
  assert.deepEqual([got.calls.filter((c) => !c.startsWith('POST')).sort(), got.out.unavailable, got.out.removed], [[DEL_B, 'PUT /v1/users/me/products/a/tasted', 'PUT /v1/users/me/products/b/tasted'], ['a'], ['b']]);
});

// ── 관심 · 상태 · 요약 ──

test('setFavorite: PUT/DELETE …/favorite → 상태, 오류는 화면용 CollectionError', async () => {
  const calls = mockFetch(async (c) => reply(200, { product_id: 'p1', is_favorite: c.method === 'PUT', tasted: true, tasted_at: '2026-11-01T09:00:00Z', updated_at: '2026-11-28T00:00:00Z' }));
  const on = await C.setFavorite('p1', true);
  assert.deepEqual([calls[0].method, calls[0].path], ['PUT', '/v1/users/me/products/p1/favorite']);
  assert.deepEqual(on, { productId: 'p1', isFavorite: true, tasted: true, tastedAt: Date.parse('2026-11-01T09:00:00Z') });
  assert.equal((await C.setFavorite('p1', false)).isFavorite, false);
  assert.equal(calls[1].method, 'DELETE');
  mockFetch(async () => reply(404, err('product_not_found')));
  await assert.rejects(C.setFavorite('x', true), (e) => e instanceof C.CollectionError && e.kind === 'product_unavailable');
  mockFetch(async () => new Error('offline'));
  await assert.rejects(C.setFavorite('x', true), (e) => e.kind === 'network_error');
  assert.match(C.collectionErrorMessage(new C.CollectionError('network_error', 0, null)), /connection/);
});

test('getState: 내 상태, 서버 상품이 아니면 null', async () => {
  mockFetch(async () => reply(200, { product_id: 'p1', is_favorite: false, tasted: false, tasted_at: null, updated_at: null }));
  assert.deepEqual(await C.getState('p1'), { productId: 'p1', isFavorite: false, tasted: false, tastedAt: null });
  mockFetch(async () => reply(404, err('product_not_found')));
  assert.equal(await C.getState('user:x'), null);
  mockFetch(async () => reply(401, err('missing_access_token')));
  await assert.rejects(C.getState('p1'), (e) => e.kind === 'login_required');
});

test('listProducts(favorite): 응답을 화면 형태로', async () => {
  const calls = mockFetch(async () => reply(200, { items: [{ ...item('a'), is_favorite: true }], next_cursor: 'n2' }));
  const p = await C.listProducts('favorite', null, 20);
  assert.equal(new URL(calls[0].url).searchParams.get('filter'), 'favorite');
  assert.equal(new URL(calls[0].url).searchParams.get('limit'), '20');
  assert.deepEqual([p.items[0].product.id, p.items[0].isFavorite, p.nextCursor], ['a', true, 'n2']);
});

// ── 스캔 기록 ──

test('listScans·deleteScan: 매칭 상품·라벨 판독 정리, 이미 지운 스캔(404)은 성공', async () => {
  const calls = mockFetch(async (c) => {
    if (c.method === 'DELETE') return c.path.endsWith('/gone') ? reply(404, err('scan_not_found')) : new Response(null, { status: 204 });
    return reply(200, { items: [
      { id: 's1', result_status: 'HIT', matched_product: prod('whisky_wd_0695'), extraction: { producer: 'Macallan', expression: '12' }, candidates: [], match_score: 0.94, extraction_confidence: 0.9, created_at: '2026-11-28T01:00:00Z' },
      { id: 's2', result_status: 'MISS', matched_product: null, extraction: { brand: 'Unknown', expression: 'Craft Lager' }, candidates: [{ product_id: 'x', score: 0.2 }], match_score: null, extraction_confidence: 0.3, created_at: '2026-11-27T01:00:00Z' },
    ], next_cursor: null });
  });
  const p = await C.listScans(null, 20);
  assert.equal(calls[0].path, '/v1/users/me/scans');
  assert.deepEqual(p.items.map((s) => [s.id, s.status, s.product?.id ?? null, s.label, s.candidates]), [
    ['s1', 'HIT', 'whisky_wd_0695', 'Macallan 12', 0],
    ['s2', 'MISS', null, 'Unknown Craft Lager', 1],
  ]);
  await C.deleteScan('s1');
  await C.deleteScan('gone');
  assert.deepEqual(calls.slice(1).map((c) => [c.method, c.path]), [['DELETE', '/v1/users/me/scans/s1'], ['DELETE', '/v1/users/me/scans/gone']]);
  mockFetch(async () => reply(500, err('internal_error')));
  await assert.rejects(C.deleteScan('s1'), (e) => e.kind === 'server_error');
});

test('로컬 전용(user:web_*, user:*) 바틀은 getState·setFavorite·pushTasted·removeTasted·planSync 모두 요청 0건으로 건너뛴다', async () => {
  const calls = mockFetch(async () => reply(200, {}));
  for (const localId of ['user:web_9f86d081884c7d659a2feaa0c55ad015', 'user:manual-1']) {
    assert.equal(C.isSyncableId(localId), false);
    assert.equal(await C.getState(localId), null);
    await assert.rejects(C.setFavorite(localId, true), (e) => e instanceof C.CollectionError && e.kind === 'product_unavailable');
    assert.equal(await C.pushTasted({ id: localId, iso: '392', cat: 'whisky', cl: 'light', abv: 43, n: 'Web Bottle' }), 'skipped');
    assert.equal(await C.removeTasted(localId), 'skipped');
  }
  const plan = C.planSync(
    [{ id: 'user:web_9f86d081884c7d659a2feaa0c55ad015', iso: '392', cat: 'whisky', cl: 'light', abv: 43, n: 'Web Bottle' }],
    [],
    new Set(),
    new Set(['user:web_9f86d081884c7d659a2feaa0c55ad015', 'whisky_1975']),
  );
  assert.deepEqual(plan.push, []);
  assert.deepEqual(plan.remove, ['whisky_1975']);
  assert.equal(calls.length, 0);
});
