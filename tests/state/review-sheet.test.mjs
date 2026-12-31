// 리뷰 작성 창과 다른 기기에서 쓴 리뷰 — 창을 연 다음에 그 리뷰가 도착하거나, 있는지 없는지 모르는 채로 저장할 때 말없이 덮어쓰지 않는지. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement } from 'react';
import { gate, loginBody, mockFetch, reply } from '../auth/helpers.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';

const { button, findProps, mount, press, settle, text, unmount } = await import('./mount.mjs');
const { default: DetailScreen } = await import('../../src/screens/DetailScreen.tsx?flags=pub0,desc0');
const { clearSession, setSession } = await import('../../src/auth/session.ts');
const { clearKept } = await import('../../src/catalog/kept.ts');
const { BU } = await import('../../src/data/bottles.ts');
const { db } = await import('../../src/data/db.ts');
const { setLang } = await import('../../src/i18n/index.ts');
const { useBU } = await import('../../src/state/store.tsx');

const REC = { id: 'whisky_1260', iso: '826', cat: 'whisky', cl: 'light', abv: 40, n: 'Glenfiddich 12', at: 1 }, user = loginBody().user;
const ME = `/v1/products/${REC.id}/reviews/me`, NEW = `/v1/products/${REC.id}/reviews`;
const review = (over) => ({ id: 'r1', product_id: REC.id, type: 'short', scores: { sweet: 8, fruity: 7, body: 2 }, body: null, analysis: { status: 'not_required' }, updated_at: '2026-12-31T00:00:00Z', ...over });
const LONG = '마른 과일과 토피 향이 먼저 오고, 여운에 은은한 스모크가 길게 남는다. 물을 조금 넣으면 꽃향기가 열린다.';
const none = () => reply(404, { error: { code: 'review_not_found' } });

let calls, mine; // mine = 이 술에 쓴 내 리뷰를 물었을 때의 답
beforeEach(async () => {
  setLang('ko'); await clearSession(); secure.__reset(); asyncStore.__reset(); await clearKept(); BU.resetTasted([]);
  mine = none;
  calls = mockFetch(async (req) => {
    if (req.path === '/v1/auth/me') return reply(200, user);
    if (req.path === ME && req.method === 'GET') return mine();
    if (req.path === ME || req.path === NEW) return reply(200, review(req.body));
    if (req.path.startsWith('/v1/products/')) return reply(404, { error: { code: 'not_found' } });
    return reply(200, { items: [], results: [], next_cursor: null }); // 처음에 받은 내 리뷰 목록에는 없다
  });
  await setSession(loginBody()); await db.setProfile({ name: user.nickname, sub: user.id, joined: 1 }); await db.setTasted(user.id, [REC]);
});
afterEach(async () => { await unmount(); BU.resetTasted([]); setLang('en'); });

// 별 카드의 '리뷰 쓰기'처럼 상세와 작성 창을 함께 연다
async function open() {
  const get = await mount(() => (useBU().st.page === 'detail' ? createElement(DetailScreen) : null));
  await settle(40);
  await act(async () => { get().set({ introOn: false, page: 'detail', detailId: REC.id, detailBottle: null, detailNamed: REC.id, reviewIntent: 'add' }); });
  await settle(40);
  return get;
}
const writing = () => !!findProps((p) => p.accessibilityLabel === '리뷰 닫기');
async function rate(name, score) { // 버블을 열어 점수를 매긴다
  await press(findProps((p) => p.onPress && p.accessibilityLabel?.startsWith(`${name}, `)).accessibilityLabel);
  await act(async () => { findProps((p) => p.onSlidingChange && p.label === `${name} 세기`).onChange(score); });
}
const sent = () => calls.filter((c) => (c.path === ME || c.path === NEW) && c.method !== 'GET').map((c) => `${c.method} ${c.path === ME ? '내 리뷰' : '새 리뷰'} ${Object.values(c.body.scores).filter((v) => v !== null).join()}`);
const asked = () => calls.filter((c) => c.path === ME && c.method === 'GET').length;
const REPLACES = '저장하면 이전 리뷰를 대신해요.', ELSEWHERE = '다른 기기에서 쓴 리뷰가 있어요. 저장하면 그 리뷰를 대신해요.';

test('창을 연 다음에 다른 기기에서 쓴 리뷰가 도착하면, 아직 손대지 않았을 때는 그 내용을 이어서 고친다', async () => {
  const late = gate();
  mine = async () => { await late.promise; return reply(200, review()); };
  await open();
  assert.ok(writing() && button('단맛, 평가 안 함'), '쓴 적이 없다고 알고 있어 바로 열린다');
  late.open(); await settle(40);
  assert.ok(button('단맛, 꽤 달콤 (8)') && !text().includes(REPLACES), text());
  await rate('단맛', 3); await press('변경 저장');
  assert.deepEqual(sent(), ['PUT 내 리뷰 3,2,7'], '고친 것 말고는 그대로다');
  assert.ok(!writing());
});

test('글 리뷰가 도착하면 글 쓰는 칸으로 옮겨 그 글을 보여 준다', async () => {
  const late = gate();
  mine = async () => { await late.promise; return reply(200, review({ type: 'long', scores: {}, body: LONG, analysis: { status: 'done' } })); };
  await open();
  late.open(); await settle(40);
  assert.ok(findProps((p) => p.onChangeText && p.value === LONG) && button('변경 저장') && !text().includes(REPLACES), text());
});

test('적던 중에 도착하면 적던 것을 그대로 두고, 저장하면 이전 리뷰를 대신한다고 알린다', async () => {
  const late = gate();
  mine = async () => { await late.promise; return reply(200, review()); };
  await open();
  for (const [name, score] of [['단맛', 1], ['산미', 2], ['바디감', 3]]) await rate(name, score);
  assert.ok(button('등록') && !text().includes(REPLACES));
  late.open(); await settle(40);
  assert.ok(button('단맛, 살짝 달콤 (1)') && text().includes(REPLACES), text());
  await press('변경 저장');
  assert.deepEqual(sent(), ['PUT 내 리뷰 1,2,3']);
});

test('쓴 리뷰가 있는지 아직 모르면 저장하기 전에 묻는다. 있으면 한 번 알리고, 다시 누르면 저장한다', async () => {
  const late = gate(); let n = 0;
  mine = async () => { if (++n === 1) await late.promise; return reply(200, review()); };
  await open();
  for (const [name, score] of [['단맛', 1], ['산미', 2], ['바디감', 3]]) await rate(name, score);
  await press('등록');
  assert.deepEqual([asked(), sent(), writing(), text().includes(ELSEWHERE)], [2, [], true, true], text());
  await press('변경 저장');
  assert.deepEqual([asked(), sent(), writing()], [2, ['PUT 내 리뷰 1,2,3'], false]);
  late.open();
});

test('물어도 답을 받지 못하면 저장하지 않고, 적던 것을 그대로 둔다', async () => {
  const late = gate(); let n = 0;
  mine = async () => { if (++n === 1) await late.promise; return n === 2 ? new Error('offline') : none(); };
  await open();
  for (const [name, score] of [['단맛', 1], ['산미', 2], ['바디감', 3]]) await rate(name, score);
  await press('등록');
  assert.ok(!sent().length && writing() && button('등록') && button('단맛, 살짝 달콤 (1)') && findProps((p) => p.tone === 'error'), text());
  await press('등록');
  assert.deepEqual([asked(), sent(), writing()], [3, ['POST 새 리뷰 1,2,3'], false], '다시 누르면 다시 묻고, 없으면 새로 쓴다');
  late.open();
});

test('없다는 답을 이미 들었으면 다시 묻지 않고 바로 저장한다', async () => {
  await open();
  await press('글로 쓰기');
  await press('점수로 평가');
  for (const [name, score] of [['단맛', 1], ['산미', 2], ['바디감', 3]]) await rate(name, score);
  await press('등록');
  assert.deepEqual([asked(), sent(), writing()], [1, ['POST 새 리뷰 1,2,3'], false]);
});
