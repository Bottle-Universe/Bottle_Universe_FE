// 리뷰 API 클라이언트 ↔ 백엔드 계약(Bottle_Universe_BE main 0f06719, docs/reviews-flavor-api.md).
// 실행: npm run test:reviews  (인증 테스트와 같은 resolve 훅·스텁 사용)
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mockFetch, reply, loginBody } from '../auth/helpers.mjs';

const S = await import('../../src/auth/session.ts');
const { reviewApi, ReviewError, reviewErrorMessage, LONG_MIN, LONG_MAX } = await import('../../src/reviews/api.ts');
const { reviewApi: reviewApiPubOff } = await import('../../src/reviews/api.ts?flags=pub0');
const { reviewApi: reviewApiPubOn } = await import('../../src/reviews/api.ts?flags=pub1');
const { FLAVOR_AXES, emptyScores } = await import('../../src/reviews/axes.ts');
const { setAiConsent, setAiConsentScope, __resetAiConsentForTest } = await import('../../src/legal/aiConsent.ts');
const { answers } = await import('../../src/catalog/kept.ts');

const PID = 'whisky_1975';
const BASE = `/v1/products/${PID}/reviews`;
const err = (code) => ({ error: { code, message: 'server message must not reach the UI' } });
const rawReview = (over = {}) => ({
  id: '7d0f8c2e-0000-4000-8000-000000000001', product_id: PID, type: 'short', body: null,
  scores: Object.fromEntries(FLAVOR_AXES.map((a) => [a, null])),
  analysis: { status: 'not_required', attempts: 0, error_code: null, analyzed_at: null },
  author: { nickname: 'BottleFriend' }, created_at: '2026-11-28T00:00:00Z', updated_at: '2026-11-28T00:00:00Z',
  ...over,
});

beforeEach(async () => {
  __resetAiConsentForTest();
  await S.setSession(loginBody());
  await setAiConsentScope('user-uuid-1');
  await setAiConsent('granted');
  S.setForcedLogoutHandler(() => {});
});

test('향미 15개 key 가 백엔드 flavor/axes.py AXES 와 순서까지 같다', () => {
  assert.deepEqual([...FLAVOR_AXES], [
    'sweet', 'acidity', 'umami', 'tannin', 'body', 'carbonation', 'alcohol', 'finish',
    'fruity', 'floral_herbal', 'nutty_roasted', 'oak_vanilla', 'spicy', 'yeast_earthy', 'peat_smoky',
  ]);
});

test('긴 리뷰 길이 제한은 백엔드 REVIEW_BODY_MIN/MAX_LENGTH(10~5000)', () => {
  assert.equal(LONG_MIN, 10);
  assert.equal(LONG_MAX, 5000);
});

// ── 조회 ──

test('getMine: 200 → Review, 백엔드 key 의 점수를 그대로 읽는다', async () => {
  const calls = mockFetch(async () => reply(200, rawReview({ scores: { ...rawReview().scores, sweet: 7, peat_smoky: 0 } })));
  const r = await reviewApi.getMine(PID);
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[0].path, `${BASE}/me`);
  assert.equal(calls[0].headers.Authorization, 'Bearer ACCESS-1');
  assert.equal(r.scores.sweet, 7);
  assert.equal(r.scores.peat_smoky, 0); // 0 은 null 과 다르다
  assert.equal(r.scores.acidity, null);
  assert.equal(r.analysis.status, 'not_required');
});

test('getMine: 404 review_not_found → null(작성 전)', async () => {
  mockFetch(async () => reply(404, err('review_not_found')));
  assert.equal(await reviewApi.getMine(PID), null);
});

test('getMine: 404 product_not_found → product_unavailable(작성 버튼 숨김 근거)', async () => {
  mockFetch(async () => reply(404, err('product_not_found')));
  await assert.rejects(reviewApi.getMine(PID), (e) => e instanceof ReviewError && e.code === 'product_unavailable');
});

// ── 작성 / 수정 ──

test('새 리뷰: POST /reviews, 짧은 리뷰는 15개 key 전부(미입력 null) 전송', async () => {
  const scores = { ...emptyScores(), sweet: 6, oak_vanilla: 8 };
  const calls = mockFetch(async () => reply(201, rawReview({ scores })));
  await reviewApi.save(PID, { type: 'short', scores }, false);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].path, BASE);
  assert.deepEqual(Object.keys(calls[0].body.scores), [...FLAVOR_AXES]);
  assert.equal(calls[0].body.scores.sweet, 6);
  assert.equal(calls[0].body.scores.acidity, null);
});

test('새 리뷰인데 이미 있으면(409 review_already_exists) PUT 으로 한 번 다시 보낸다', async () => {
  const calls = mockFetch(async (c) => (c.method === 'POST' ? reply(409, err('review_already_exists')) : reply(200, rawReview())));
  await reviewApi.save(PID, { type: 'short', scores: { ...emptyScores(), body: 5 } }, false);
  assert.deepEqual(calls.map((c) => `${c.method} ${c.path}`), [`POST ${BASE}`, `PUT ${BASE}/me`]);
});

test('기존 리뷰 수정: PUT /reviews/me, 다른 기기에서 지워졌으면(404 review_not_found) POST 로 다시 작성', async () => {
  const calls = mockFetch(async (c) => (c.method === 'PUT' ? reply(404, err('review_not_found')) : reply(201, rawReview())));
  await reviewApi.save(PID, { type: 'short', scores: { ...emptyScores(), body: 5 } }, true);
  assert.deepEqual(calls.map((c) => `${c.method} ${c.path}`), [`PUT ${BASE}/me`, `POST ${BASE}`]);
});

test('긴 리뷰: 본문 앞뒤 공백을 지워 { type: long, body } 로 전송, 분석 대기 상태로 읽는다', async () => {
  const calls = mockFetch(async () => reply(201, rawReview({ type: 'long', body: 'smoky and long finish', analysis: { status: 'pending', attempts: 0 } })));
  const r = await reviewApi.save(PID, { type: 'long', body: '  smoky and long finish  ' }, false);
  assert.deepEqual(calls[0].body, { type: 'long', body: 'smoky and long finish' });
  assert.equal(r.analysis.status, 'pending');
});

test('상품이 없거나 비활성(404 product_not_found)이면 반대 메서드로 재시도하지 않는다', async () => {
  const calls = mockFetch(async () => reply(404, err('product_not_found')));
  await assert.rejects(reviewApi.save(PID, { type: 'short', scores: { ...emptyScores(), body: 5 } }, false), (e) => e.code === 'product_unavailable');
  assert.equal(calls.length, 1);
});

// ── 분석 상태 ──

test('분석 상태 6종을 그대로 읽고, 모르는 값은 긴 리뷰면 pending 으로 본다', async () => {
  for (const st of ['pending', 'processing', 'succeeded', 'no_flavor', 'failed']) {
    mockFetch(async () => reply(200, rawReview({ type: 'long', body: 'x'.repeat(10), analysis: { status: st, attempts: 1 } })));
    assert.equal((await reviewApi.getMine(PID)).analysis.status, st);
  }
  mockFetch(async () => reply(200, rawReview({ type: 'long', body: 'x'.repeat(10), analysis: { status: 'something_new', attempts: 0 } })));
  assert.equal((await reviewApi.getMine(PID)).analysis.status, 'pending');
});

test('재분석: POST /reviews/me/analysis/retry (202), 재시도 불가(409)는 not_retryable', async () => {
  const calls = mockFetch(async () => reply(202, rawReview({ type: 'long', body: 'x'.repeat(10), analysis: { status: 'pending', attempts: 3 } })));
  const r = await reviewApi.retryAnalysis(PID);
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].path, `${BASE}/me/analysis/retry`);
  assert.equal(r.analysis.status, 'pending');
  mockFetch(async () => reply(409, err('analysis_not_retryable')));
  await assert.rejects(reviewApi.retryAnalysis(PID), (e) => e.code === 'not_retryable');
});

// ── 삭제 ──

test('삭제: DELETE 204 성공, 이미 없으면(404 review_not_found)도 성공으로 본다', async () => {
  const calls = mockFetch(async () => new Response(null, { status: 204 }));
  await reviewApi.remove(PID);
  assert.equal(calls[0].method, 'DELETE');
  assert.equal(calls[0].path, `${BASE}/me`);
  mockFetch(async () => reply(404, err('review_not_found')));
  await reviewApi.remove(PID);
});

// ── 오류 ──

test('리뷰를 저장하거나 지우면 적어 둔 그 술의 향미 평균만 다시 받게 한다. 저장하지 못했으면 그대로 둔다', async () => {
  const old = (id) => answers.get(id).age > 3_600_000, fill = () => { for (const id of [`f:${PID}`, `p:${PID}`, 'f:other']) answers.put(id, 1); }, see = () => [`f:${PID}`, `p:${PID}`, 'f:other'].map(old);
  fill(); mockFetch(async () => reply(500, err('x')));
  await assert.rejects(reviewApi.save(PID, { type: 'short', scores: emptyScores() }, false));
  assert.deepEqual(see(), [false, false, false]);
  mockFetch(async () => reply(201, rawReview()));
  await reviewApi.save(PID, { type: 'short', scores: emptyScores() }, false);
  assert.deepEqual(see(), [true, false, false]);
  fill(); mockFetch(async () => new Response(null, { status: 204 }));
  await reviewApi.remove(PID);
  assert.deepEqual(see(), [true, false, false]);
  await answers.clear();
});

test('입력 검증 오류(422)·서버 오류: 서버 message 는 화면 문구에 섞이지 않는다', async () => {
  mockFetch(async () => reply(422, { error: { code: 'validation_error', message: 'server message must not reach the UI', fields: [] } }));
  const e = await reviewApi.save(PID, { type: 'short', scores: emptyScores() }, false).catch((x) => x);
  assert.equal(e.code, 'validation_error');
  assert.doesNotMatch(reviewErrorMessage(e), /server message/);
  mockFetch(async () => reply(500, err('internal_server_error')));
  const e2 = await reviewApi.getMine(PID).catch((x) => x);
  assert.equal(e2.code, 'server_error');
  assert.doesNotMatch(reviewErrorMessage(e2), /server message/);
});

test('세션이 없으면 요청 없이 login_required', async () => {
  await S.clearSession();
  const calls = mockFetch(async () => reply(200, rawReview()));
  await assert.rejects(reviewApi.getMine(PID), (e) => e.code === 'login_required');
  assert.equal(calls.length, 0);
});

// ── 2차 리뷰 5번: 글 리뷰·재분석 전송 직전 AI 동의 재확인 ──

test('[2차 5번] AI 미동의 시 글 리뷰(long)와 retryAnalysis 는 0건 전송으로 차단되고 간단 리뷰(short)는 통과한다', async () => {
  await setAiConsent('denied');
  const calls = mockFetch(async () => reply(201, rawReview()));

  await assert.rejects(
    reviewApi.save(PID, { type: 'long', body: 'rich sherry and gentle peat smoke' }, false),
    (e) => e instanceof ReviewError && e.code === 'ai_consent_required',
  );
  await assert.rejects(
    reviewApi.retryAnalysis(PID),
    (e) => e instanceof ReviewError && e.code === 'ai_consent_required',
  );
  assert.equal(calls.length, 0);

  // short 리뷰는 AI 를 쓰지 않으므로 정상 통과
  await reviewApi.save(PID, { type: 'short', scores: { ...emptyScores(), sweet: 6 } }, false);
  assert.equal(calls.length, 1);
});

test('[2차 5번] 글 리뷰 POST→409→PUT 재전송 직전 동의가 철회되면 PUT 을 보내지 않고 ai_consent_required 로 차단한다', async () => {
  const calls = mockFetch(async (req) => {
    if (req.method === 'POST') {
      await setAiConsent('denied');
      return reply(409, err('review_already_exists'));
    }
    return reply(200, rawReview({ type: 'long', body: 'updated' }));
  });
  await assert.rejects(
    reviewApi.save(PID, { type: 'long', body: 'rich dried fruit and oak vanilla' }, false),
    (e) => e instanceof ReviewError && e.code === 'ai_consent_required',
  );
  assert.equal(calls.length, 1, 'POST 이후 PUT 재전송이 차단되어야 함');
  assert.equal(calls[0].method, 'POST');
});

test('[2차 5번] 글 리뷰 401→refresh 도중 동의가 철회되면 갱신 후 재전송을 보내지 않는다', async () => {
  const calls = mockFetch(async (req) => {
    if (req.path === BASE && req.headers.Authorization === 'Bearer ACCESS-1') {
      return reply(401, err('invalid_access_token'));
    }
    if (req.path === '/v1/auth/refresh') {
      await setAiConsent('denied');
      return reply(200, loginBody({ access_token: 'ACCESS-2', refresh_token: 'REFRESH-2' }));
    }
    return reply(201, rawReview({ type: 'long', body: 'retried' }));
  });
  await assert.rejects(
    reviewApi.save(PID, { type: 'long', body: 'rich dried fruit and oak vanilla' }, false),
    (e) => e instanceof ReviewError && e.code === 'ai_consent_required',
  );
  assert.equal(calls.filter((c) => c.path === BASE).length, 1, 'refresh 후 재전송이 차단되어야 함');
});

// ── 1.0 App Store 가이드라인 1.2 대응: 타인 공개 리뷰 비노출 및 API 차단 (플래그 모듈 대체로 true/false 독립 검증) ──

test('PUBLIC_REVIEWS_ENABLED=false 모듈에서는 listForProduct 가 네트워크 요청 없이 빈 목록을 반환하고 listMine 은 정상 동작한다', async () => {
  const calls = mockFetch(async () => reply(200, { items: [rawReview({ author: { nickname: 'OtherUser' }, body: 'other text' })], next_cursor: 'c2' }));

  // 로그인 상태
  const pageSignedIn = await reviewApiPubOff.listForProduct(PID, null, 5);
  assert.deepEqual(pageSignedIn, { items: [], nextCursor: null });

  // 비로그인 상태
  await S.clearSession();
  const pageAnon = await reviewApiPubOff.listForProduct(PID, 'c1', 5);
  assert.deepEqual(pageAnon, { items: [], nextCursor: null });

  assert.equal(calls.length, 0, 'PUBLIC_REVIEWS_ENABLED=false 일 때 GET /v1/products/{id}/reviews 요청 금지');

  // 플래그 비활성 상태에서도 내 리뷰 목록(GET /v1/users/me/reviews)은 그대로 동작
  await S.setSession(loginBody());
  const mineCalls = mockFetch(async () => reply(200, {
    items: [rawReview({ id: 'my-1', type: 'long', body: 'my own tasting note', product: { id: PID, name: 'Test Malt', category: '위스키', is_active: true } })],
    next_cursor: 'next-mine',
  }));
  const mine = await reviewApiPubOff.listMine(null, 20);
  assert.equal(mineCalls.length, 1);
  assert.equal(mineCalls[0].method, 'GET');
  assert.equal(mineCalls[0].path, '/v1/users/me/reviews');
  assert.equal(mine.items.length, 1);
  assert.equal(mine.items[0].body, 'my own tasting note');
  assert.equal(mine.nextCursor, 'next-mine');
});

test('PUBLIC_REVIEWS_ENABLED=true 모듈에서는 listForProduct 가 GET /v1/products/{id}/reviews 를 정상 조회한다', async () => {
  const pubCalls = mockFetch(async () => reply(200, {
    items: [rawReview({ id: 'pub-1', author: { nickname: 'OtherUser' } })],
    next_cursor: 'next-pub',
  }));
  const pub = await reviewApiPubOn.listForProduct(PID, 'cur-1', 5);
  assert.equal(pubCalls.length, 1);
  assert.equal(pubCalls[0].method, 'GET');
  assert.equal(pubCalls[0].path, BASE);
  assert.equal(pub.items.length, 1);
  assert.equal(pub.items[0].author, 'OtherUser');
  assert.equal(pub.nextCursor, 'next-pub');
});

test('로컬 전용(user:web_*, user:*) 바틀은 getMine·save·remove·retryAnalysis·listForProduct 모두 네트워크 요청 0건으로 차단한다', async () => {
  const calls = mockFetch(async () => reply(200, rawReview()));
  for (const localId of ['user:web_9f86d081884c7d659a2feaa0c55ad015', 'user:manual-bottle']) {
    await assert.rejects(reviewApi.getMine(localId), (e) => e instanceof ReviewError && e.code === 'product_unavailable');
    await assert.rejects(reviewApi.save(localId, { type: 'short', scores: { ...emptyScores(), sweet: 5 } }, false), (e) => e instanceof ReviewError && e.code === 'product_unavailable');
    await assert.rejects(reviewApi.save(localId, { type: 'long', body: 'rich honey and light smoke' }, true), (e) => e instanceof ReviewError && e.code === 'product_unavailable');
    await assert.rejects(reviewApi.remove(localId), (e) => e instanceof ReviewError && e.code === 'product_unavailable');
    await assert.rejects(reviewApi.retryAnalysis(localId), (e) => e instanceof ReviewError && e.code === 'product_unavailable');
    await assert.rejects(reviewApiPubOn.listForProduct(localId), (e) => e.code === 'product_unavailable');
    assert.deepEqual(await reviewApiPubOff.listForProduct(localId), { items: [], nextCursor: null });
  }
  assert.equal(calls.length, 0, 'user:* id 는 어떤 리뷰 API 요청 URL 에도 들어가면 안 됨');
});
