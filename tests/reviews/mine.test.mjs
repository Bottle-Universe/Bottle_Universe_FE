// 내가 쓴 리뷰 모아 두기(src/reviews/mine.ts) — 추천과 내 취향이 점수표보다 먼저 보는 점수, 프로필 탭과 기록 탭에 적는 개수. 계정이 바뀔 때 받고 비우기, 리뷰를 쓰거나 지웠을 때 바로 바꾸기.
// 이 점수로 추천이 어떻게 달라지는지는 tests/state/alike.test.mjs. 실행: npm run test:reviews
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loginBody, mockFetch, reply, sleep } from '../auth/helpers.mjs';

const S = await import('../../src/auth/session.ts');
const { clearRatings, keepRating, loadRatings, ratings, retryRatings, reviewCount, wroteReview } = await import('../../src/reviews/mine.ts');
const { emptyScores } = await import('../../src/reviews/axes.ts');
const { bus } = await import('../../src/lib/events.ts');

const raw = (id, scores = {}, over = {}) => ({ id: `r-${id}`, product_id: id, type: 'short', body: null, scores, analysis: { status: 'not_required' }, updated_at: '2026-12-20T00:00:00Z', ...over });
const review = (scores) => ({ scores: { ...emptyScores(), ...scores } });
const got = () => Object.fromEntries([...ratings()].map(([id, s]) => [id, Object.fromEntries(Object.entries(s).filter(([, v]) => v !== null))]));
let told = 0;
bus.on('bu-ratings-updated', () => { told++; });

beforeEach(async () => { await S.setSession(loginBody()); clearRatings(); told = 0; });
afterEach(() => clearRatings());

test('내 리뷰를 끝까지 받아 바틀마다 점수를 모은다. 분석을 기다리는 글 리뷰는 아직 없는 것으로', async () => {
  const calls = mockFetch(async (req) => (new URL(req.url).searchParams.get('cursor') ? reply(200, { items: [raw('c', { peat_smoky: 0 })], next_cursor: null })
    : reply(200, { items: [raw('a', { sweet: 7, body: 3 }), raw('b', {}, { type: 'long', analysis: { status: 'pending' } })], next_cursor: 'n2' })));
  await loadRatings();
  assert.deepEqual(calls.map((c) => c.url.replace(/^.*\/v1/, '/v1')), ['/v1/users/me/reviews?limit=50', '/v1/users/me/reviews?limit=50&cursor=n2']);
  assert.deepEqual([got(), told], [{ a: { sweet: 7, body: 3 }, c: { peat_smoky: 0 } }, 1], '0점은 매긴 점수다');
});

test('리뷰를 쓰거나 고치거나 지우면 바로 바뀐다. 달라진 것이 없으면 다시 그리게 하지 않는다', () => {
  keepRating('a', review({ sweet: 7 }));
  const before = ratings();
  keepRating('a', review({ sweet: 7 }));
  assert.deepEqual([got(), told, ratings() === before], [{ a: { sweet: 7 } }, 1, true]);
  keepRating('a', review({ sweet: 2, fruity: 9 }));
  assert.ok(ratings() !== before, '새로 만들어 화면이 알아챈다');
  assert.deepEqual([got(), told], [{ a: { sweet: 2, fruity: 9 } }, 2]);
  keepRating('a', null);
  keepRating('b', null);
  assert.deepEqual([got(), told], [{}, 3]);
});

test('목록을 받는 동안 쓰거나 지운 리뷰를 먼저 보낸 요청의 답이 덮어쓰지 않는다', async () => {
  let open; const gate = new Promise((r) => { open = r; });
  mockFetch(async () => { await gate; return reply(200, { items: [raw('a', { sweet: 1 }), raw('b', { sweet: 1 }), raw('c', { sweet: 1 })], next_cursor: null }); });
  const loading = loadRatings();
  keepRating('a', review({ sweet: 9 }));
  keepRating('b', null);
  open(); await loading;
  assert.deepEqual(got(), { a: { sweet: 9 }, c: { sweet: 1 } });
});

test('받지 못하면 지금 값을 지키고, 로그아웃하면 비운다. 받는 도중에 계정이 바뀌면 늦은 답은 버린다', async () => {
  keepRating('a', review({ sweet: 7 }));
  mockFetch(async () => reply(503, {}));
  await loadRatings();
  assert.deepEqual(got(), { a: { sweet: 7 } });

  let open; const gate = new Promise((r) => { open = r; });
  mockFetch(async () => { await gate; return reply(200, { items: [raw('old', { sweet: 1 })], next_cursor: null }); });
  const late = loadRatings();
  clearRatings();
  open(); await late;
  assert.deepEqual(got(), {});

  keepRating('a', review({ sweet: 7 }));
  await S.clearSession();
  const calls = mockFetch(async () => reply(200, { items: [], next_cursor: null }));
  await loadRatings();
  assert.deepEqual([got(), calls.length], [{}, 0], '로그인하지 않았으면 묻지 않는다');
});

test('몇 개를 썼는지 센다 — 분석을 기다리는 글 리뷰도 한 개다. 목록을 받기 전에는 모른다고 하고, 받는 동안 쓰거나 지운 것까지 센다', async () => {
  assert.equal(reviewCount(), null);
  keepRating('z', review({ sweet: 5 }));
  assert.equal(reviewCount(), null, '한 개를 썼다고 모두 한 개인 것은 아니다');
  let open; const gate = new Promise((r) => { open = r; });
  mockFetch(async () => { await gate; return reply(200, { items: [raw('a', { sweet: 7 }), raw('b', {}, { type: 'long', analysis: { status: 'pending' } }), raw('c', { sweet: 1 })], next_cursor: null }); });
  const loading = loadRatings();
  keepRating('c', null);
  keepRating('d', review({ body: 4 }));
  open(); await loading;
  assert.equal(reviewCount(), 3);
  told = 0;
  keepRating('e', { scores: emptyScores() });
  assert.deepEqual([reviewCount(), told, ratings().has('e')], [4, 1, false], '점수가 아직 없는 글 리뷰도 바로 센다');
  keepRating('e', { scores: emptyScores() });
  keepRating('b', null);
  assert.deepEqual([reviewCount(), told], [3, 2]);
  clearRatings();
  assert.equal(reviewCount(), null);
});

test('이 바틀에 리뷰를 썼는지 — 목록을 끝까지 받았을 때만 없다고 한다. 너무 많아 잘린 목록에 없는 것은 모르는 것이다', async () => {
  assert.equal(wroteReview('a'), null);
  let pages = 2;
  const calls = mockFetch(async (req) => { const n = Number(new URL(req.url).searchParams.get('cursor') ?? 1); return reply(200, { items: [raw(`p${n}`, { sweet: 5 })], next_cursor: n < pages ? String(n + 1) : null }); });
  await loadRatings();
  assert.deepEqual([calls.length, wroteReview('p2'), wroteReview('a')], [2, true, false]);
  pages = 99;
  await loadRatings();
  assert.deepEqual([calls.length, wroteReview('p10'), wroteReview('p11')], [12, true, null]);
  keepRating('p11', review({ sweet: 3 }));
  assert.equal(wroteReview('p11'), true);
});

test('쓴 리뷰가 없는 것도 아는 것이다 — 처음 받았을 때만 알린다', async () => {
  mockFetch(async () => reply(200, { items: [], next_cursor: null }));
  await loadRatings(); await loadRatings();
  assert.deepEqual([reviewCount(), told], [0, 1]);
});

test('받지 못했으면 다음 기회에 다시 받는다. 받았거나 로그아웃했으면 다시 묻지 않는다', async () => {
  let ok = false;
  const calls = mockFetch(async () => (ok ? reply(200, { items: [raw('a', { sweet: 7 })], next_cursor: null }) : reply(503, {})));
  retryRatings();
  assert.equal(calls.length, 0, '아직 받은 적이 없으면 다시 받을 것도 없다');
  await loadRatings();
  ok = true;
  retryRatings(); await sleep(10);
  assert.deepEqual([got(), calls.length], [{ a: { sweet: 7 } }, 2]);
  retryRatings(); await sleep(10);
  assert.equal(calls.length, 2);
  ok = false;
  await loadRatings();
  clearRatings();
  retryRatings(); await sleep(10);
  assert.equal(calls.length, 3);
});
