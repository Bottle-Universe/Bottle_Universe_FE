// 우주에서 별을 눌렀을 때의 카드 — 사진·주종·이름·마신 날과 버튼 둘. 상태마다 놓이는 버튼과, 거기서 이어지는 상세의 내 리뷰. 실행: npm run test:state
// 속 빈 별(추천)의 카드는 welcome.test.mjs, 이 기기에만 있는 바틀은 local-bottle-guard.test.mjs 가 본다.
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement } from 'react';
import { gate, loginBody, mockFetch, reply } from '../auth/helpers.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';

const { allProps, button, findProps, mount, press, settle, text, unmount } = await import('./mount.mjs');
const { default: UniverseScreen } = await import('../../src/screens/UniverseScreen.tsx?flags=pub0,desc0');
const { default: DetailScreen } = await import('../../src/screens/DetailScreen.tsx?flags=pub0,desc0');
const { useBU } = await import('../../src/state/store.tsx');
const { clearSession, setSession } = await import('../../src/auth/session.ts');
const { clearRatings } = await import('../../src/reviews/mine.ts');
const { useMyReview } = await import('../../src/reviews/useMyReview.ts');
const { clearKept } = await import('../../src/catalog/kept.ts');
const { forgetGuides } = await import('../../src/data/guides.ts');
const { BU } = await import('../../src/data/bottles.ts');
const { db } = await import('../../src/data/db.ts');
const { setLang } = await import('../../src/i18n/index.ts');

const user = { id: 'user-1', email: 'a@b.com', nickname: '밤산책' };
const rec = (id, n, over) => ({ id, iso: '826', cat: 'whisky', cl: 'light', abv: 40, n, at: new Date(2026, 11, 13, 12).getTime(), ...over });
const PLAIN = rec('srv_1', 'Alpha'), RATED = rec('srv_2', 'Beta'), LONG = 'Penfolds 2006 Bin 389 Cabernet Sauvignon-Shiraz (Barossa)';
const review = (id) => ({ id: `r-${id}`, product_id: id, type: 'short', body: null, scores: { sweet: 7, body: 3, fruity: 5 }, analysis: { status: 'not_required' }, created_at: '2026-12-20T00:00:00Z', updated_at: '2026-12-20T00:00:00Z' });

let calls;
const serve = (over = () => null) => (calls = mockFetch(async (req) => {
  const special = await over(req);
  if (special) return special;
  if (req.path === '/v1/auth/me') return reply(200, user);
  if (req.path === '/v1/users/me/reviews') return reply(200, { items: [review(RATED.id)], next_cursor: null });
  if (req.path.endsWith('/reviews/me')) return req.path.includes(RATED.id) ? reply(200, review(RATED.id)) : reply(404, { error: { code: 'review_not_found' } });
  if (req.path.startsWith('/v1/users/me/')) return reply(200, { items: [], next_cursor: null });
  return reply(404, { error: { code: 'not_found' } });
}));
const mine = (id) => calls.filter((c) => c.path === `/v1/products/${id}/reviews/me`).length;
// 앱(App.tsx)처럼 상세는 열렸을 때만 띄운다
const DetailPage = () => (useBU().st.page === 'detail' ? createElement(DetailScreen) : null);
async function open({ member = true, tasted = [PLAIN, RATED], screens = [UniverseScreen, DetailPage] } = {}) {
  if (member) { await setSession(loginBody({ user })); await db.setProfile({ name: user.nickname, sub: user.id, joined: 1 }); }
  await db.setTasted(member ? user.id : 'ghost', tasted);
  const get = await mount(...screens);
  await settle(60);
  await act(async () => { get().set({ introOn: false }); });
  return get;
}
const tap = async (get, id) => { await act(async () => { get().set({ sel: id, focus: id }); }); await settle(); };
const buttons = () => allProps((p) => p.onPress && p.label && !p.children).map((p) => p.label);
const SHEET = '어떤 맛을 느꼈나요?', WAIT = '내 리뷰 불러오는 중…';

beforeEach(async () => {
  setLang('ko');
  await clearSession(); secure.__reset(); asyncStore.__reset(); await clearKept(); clearRatings(); forgetGuides();
  BU.resetTasted([]); serve();
});
afterEach(async () => { await unmount(); BU.resetTasted([]); clearRatings(); });

test('마신 별의 카드: 왼쪽에 사진, 이어서 주종과 이름과 마신 날. 버튼은 자세히와 리뷰 쓰기뿐이고 리뷰 쓰기는 연하다', async () => {
  const get = await open({ tasted: [PLAIN, rec('srv_5', 'Gamma', { nk: '감마' })] });
  await tap(get, PLAIN.id);
  const [photo, ...words] = allProps((p) => (p.uri !== undefined && p.height) || ['위스키 · 라이트 · 프루티', 'Alpha', '✦ 2026년 12월 13일 시음'].includes(p.children));
  assert.deepEqual([photo.name, words.map((p) => p.children)], ['Alpha', ['위스키 · 라이트 · 프루티', 'Alpha', '✦ 2026년 12월 13일 시음']]);
  assert.deepEqual(buttons(), ['자세히', '리뷰 쓰기']);
  assert.equal(findProps((p) => p.label === '리뷰 쓰기').kind, 'soft');
  assert.ok(!button('좋아요') && !/비슷한 술|속 빈 별/.test(text()), text());
  await press('자세히');
  assert.deepEqual([get().st.page, get().st.detailId, text().includes(SHEET)], ['detail', PLAIN.id, false]);
  assert.ok(button('좋아요'), '좋아요는 상세에서');
  await act(async () => { get().set({ page: null }); });
  await tap(get, 'srv_5');
  assert.ok(text().includes('감마') && !text().includes('Gamma'), '라벨의 원래 이름은 상세에서');
});

test('이름이 길면 글자를 줄인다', async () => {
  const get = await open({ tasted: [PLAIN, rec('srv_3', LONG)] }), size = (name) => findProps((p) => p.children === name && p.sb)?.style.find((s) => s?.fontSize).fontSize;
  await tap(get, PLAIN.id);
  const usual = size('Alpha');
  await tap(get, 'srv_3');
  assert.ok(size(LONG) < usual, `${size(LONG)} < ${usual}`);
});

test('리뷰를 쓴 별은 내 리뷰로 바뀐다. 미리 받아 둔 목록으로 알아서, 별을 누를 때마다 서버에 묻지 않는다', async () => {
  const get = await open();
  await tap(get, RATED.id);
  assert.deepEqual(buttons(), ['자세히', '내 리뷰']);
  await tap(get, PLAIN.id);
  assert.deepEqual(buttons(), ['자세히', '리뷰 쓰기']);
  assert.deepEqual([mine(RATED.id), mine(PLAIN.id)], [0, 0]);
  await tap(get, RATED.id);
  await press('내 리뷰');
  await settle(40);
  assert.ok(text().includes('향미 3개를 평가했어요') && !text().includes(SHEET), '작성 창을 열지 않고 상세의 내 리뷰를 보여 준다');
});

test('안 마신 술은 기록하기가 먼저. 로그인하지 않았으면 리뷰 대신 로그인 화면을 연다', async () => {
  const fresh = BU.list.find((b) => b.id !== PLAIN.id).id;
  let get = await open();
  await tap(get, fresh);
  assert.deepEqual(buttons(), ['시음 기록하기', '자세히']);
  await unmount(); await clearSession(); asyncStore.__reset(); BU.resetTasted([]);
  get = await open({ member: false });
  await tap(get, PLAIN.id);
  assert.deepEqual(buttons(), ['자세히', '로그인하고 리뷰 쓰기']);
  await press('로그인하고 리뷰 쓰기');
  assert.equal(get().st.page, 'auth');
});

// ── 상세의 내 리뷰 ──
test('쓴 적이 없는 술이면 답을 기다리지 않고 버튼부터 놓는다 — 제목도 불러오는 중이라는 말도 없이', async () => {
  const late = gate();
  serve((req) => (req.path === `/v1/products/${PLAIN.id}/reviews/me` ? late.promise : null));
  const get = await open();
  await tap(get, PLAIN.id); await press('자세히');
  assert.ok(findProps((p) => p.label === '리뷰 쓰기' && p.block)?.kind === 'soft' && !text().includes('내 리뷰'), text());
  assert.equal(mine(PLAIN.id), 1, '그래도 묻기는 한다');
  late.open(reply(200, review(PLAIN.id))); await settle(40);
  assert.ok(text().includes('내 리뷰') && text().includes('향미 3개를 평가했어요') && !findProps((p) => p.label === '리뷰 쓰기' && p.block), '다른 기기에서 쓴 리뷰');
});

test('썼는지 아직 모르면 답을 기다렸다가, 리뷰가 없으면 버튼만 있으면 그 리뷰를 고치는 창을 연다', async () => {
  for (const had of [false, true]) {
    const late = gate();
    serve((req) => (req.path === '/v1/users/me/reviews' ? reply(500, {}) : req.path === `/v1/products/${PLAIN.id}/reviews/me` ? late.promise : null));
    const get = await open();
    await tap(get, PLAIN.id); await press('리뷰 쓰기');
    assert.deepEqual([get().st.page, get().st.reviewIntent, text().includes(WAIT), text().includes(SHEET)], ['detail', null, true, false], '이미 쓴 리뷰를 모르고 덮어쓰지 않게');
    late.open(had ? reply(200, review(PLAIN.id)) : reply(404, { error: { code: 'review_not_found' } })); await settle(40);
    assert.deepEqual([text().includes(WAIT), text().includes(SHEET), !!findProps((p) => p.onSaved)?.existing], [false, true, had]);
    await unmount(); asyncStore.__reset(); BU.resetTasted([]); clearRatings(); await clearKept();
  }
});

test('답을 기다리는 동안은 맨 처음 그리는 순간부터 기다리는 중이다 — 리뷰가 없을 때의 버튼이 스치지 않게', async () => {
  serve((req) => (req.path === '/v1/users/me/reviews' ? reply(500, {}) : null));
  const seen = [];
  await open({ screens: [() => { seen.push(useMyReview(PLAIN.id, true).loading); return null; }] });
  assert.deepEqual([seen[0], seen.at(-1)], [true, false]);
});

test('답이 오기 전에 상세를 닫으면 리뷰를 열라던 말도 잊는다. 다음에 연 술에서 작성 창이 뜨지 않는다', async () => {
  const late = gate();
  serve((req) => (req.path === '/v1/users/me/reviews' ? reply(500, {}) : req.path === `/v1/products/${PLAIN.id}/reviews/me` ? late.promise : null));
  const get = await open();
  await tap(get, PLAIN.id); await press('리뷰 쓰기');
  await act(async () => { get().set({ page: null }); });
  late.open(reply(404, { error: { code: 'review_not_found' } })); await settle(40);
  await act(async () => { get().set({ page: 'detail', detailId: 'srv_4', detailNamed: 'srv_4', detailBottle: { ...rec('srv_4', 'Delta'), rg: null } }); });
  await settle(40);
  assert.ok(text().includes('Delta') && !text().includes(SHEET));
});
