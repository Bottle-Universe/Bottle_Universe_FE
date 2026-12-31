// 기록 탭 — 도감(마신 술의 사진 격자, 이름순과 검색, 주종으로 골라 보기, 좋아요한 술), 내가 쓴 리뷰, 마셔 보고 싶은 관심 바틀. 달력은 calendar.test.mjs. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { gate, loginBody, mockFetch, reply } from '../auth/helpers.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';
import { BackHandler } from '../auth/stubs/react-native.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';

const { allProps, button, findProps, mount, press, settle, text, type, unmount } = await import('./mount.mjs');
const { default: AtlasScreen } = await import('../../src/screens/AtlasScreen.tsx');
const { BU } = await import('../../src/data/bottles.ts');
const { accountId, db } = await import('../../src/data/db.ts');
const { Leaving } = await import('../../src/components/Motion.tsx');
const { useCollectionState } = await import('../../src/collection/useCollectionState.ts');
const { useBU } = await import('../../src/state/store.tsx');
const { backStep } = await import('../../src/state/useHardwareBack.ts');
const { clearSession, setSession } = await import('../../src/auth/session.ts');
const { setLang } = await import('../../src/i18n/index.ts');

const rec = (id, nk, cat, iso, at) => ({ id, nk, n: id, ne: id, cat, cl: 'light', abv: 40, iso, at });
const TASTED = [
  rec('d1', '나 위스키 12년', 'whisky', '826', 1), rec('d2', '가 위스키', 'whisky', '826', 2), rec('d3', '다 와인', 'wine', '840', 3),
  rec('d4', '나 위스키 2년', 'whisky', '392', 4), rec('d5', '라 사케', 'sake', '392', 5),
];
const review = (i, over = {}) => ({ id: `r${i}`, product_id: `p${i}`, type: 'short', scores: { 단맛: 7, 과일: 5 }, body: null, created_at: '2026-12-20T00:00:00Z', updated_at: '2026-12-20T00:00:00Z', product: { id: `p${i}`, name: `Bottle ${i}`, name_ko: `리뷰 바틀 ${i}`, name_en: `Bottle ${i}`, category: '위스키', is_active: true }, ...over });
const product = (i) => ({ id: `srv_${i}`, name: `Bottle ${i}`, name_ko: `관심 바틀 ${i}`, name_en: `Bottle ${i}`, brand: '', category: i % 2 ? '위스키' : '와인', country: '영국', region: '', abv: 43, image_url: `https://x/${i}.jpg`, is_active: true });
const saved = (...is) => ({ items: is.map((i) => ({ product: product(i), is_favorite: true, tasted_at: null, updated_at: '2026-12-01T00:00:00Z' })), next_cursor: null });
let reviews, favorites, asked;
beforeEach(async () => {
  setLang('ko'); await clearSession(); secure.__reset(); asyncStore.__reset(); reviews = () => ({ items: [], next_cursor: null }); favorites = () => saved();
  asked = mockFetch(async (req) => {
    if (req.path === '/v1/users/me/reviews') { const out = await reviews(new URL(req.url).searchParams.get('cursor')); return out instanceof Error ? out : reply(200, out); }
    if (req.url.includes('/v1/users/me/products?filter=favorite')) { const out = favorites(new URL(req.url).searchParams.get('cursor')); return out ? reply(200, out) : reply(503, {}); }
    if (req.path === '/v1/auth/me') return reply(200, loginBody().user);
    if (req.path.startsWith('/v1/users/me/')) return reply(200, { items: [], results: [], next_cursor: null });
    return reply(404, { error: { code: 'not_found' } });
  });
});
afterEach(async () => { await unmount(); BU.resetTasted([]); setLang('en'); });

const Atlas = () => (useBU().st.tab === 'atlas' ? React.createElement(AtlasScreen) : null);
async function open({ signedIn = false, tasted = TASTED } = {}) {
  if (signedIn) await setSession(loginBody({ user: { ...loginBody().user, id: 'u' + Math.random() } }));
  const get = await mount(Atlas);
  await settle(40);
  await act(async () => { BU.resetTasted(tasted); get().set((s) => ({ introOn: false, tab: 'atlas', dataVersion: s.dataVersion + 1 })); });
  await settle(30);
  return get;
}
const rows = () => findProps((p) => p.data && p.keyExtractor).data;
const cells = () => rows().map((r) => r.cells.map((c) => c.id).join(' '));
const picked = (label) => findProps((p) => p.accessibilityLabel === label && p.accessibilityState && 'selected' in p.accessibilityState)?.accessibilityState.selected;
const parts = () => allProps((p) => p.accessibilityRole === 'tab').map((p) => p.accessibilityLabel); // 위의 글자 탭

test('도감부터 열린다 — 마신 술을 최근 것부터 한 줄에 셋씩 놓는다. 사진을 누르면 상세', async () => {
  const get = await open();
  assert.deepEqual([parts(), picked('도감')], [['도감', '달력'], true], '리뷰와 관심은 로그인해야 있다');
  assert.deepEqual(cells(), ['d5 d4 d3', 'd2 d1']);
  assert.ok(findProps((p) => p.accessibilityRole === 'header').children === '기록' && text().includes('시음 5개 · 3개국'), text());
  const { meta } = rows()[0].cells[0];
  assert.ok(meta.startsWith('사케 · Japan · 40'), meta);
  await press('라 사케, ' + meta);
  assert.deepEqual([get().st.page, get().st.detailId, get().st.backTo], ['detail', 'd5', null]);
});

test('이름순은 가나다와 숫자 크기 순서로 — 다시 누르면 최신순으로', async () => {
  await open();
  await press('이름순으로 보기');
  assert.deepEqual(cells(), ['d2 d4 d1', 'd3 d5'], '2년이 12년보다 앞');
  assert.ok(text().includes('시음 5개 · 3개국 · 이름순'));
  await press('최신순으로 보기');
  assert.deepEqual([cells(), text().includes('이름순')], [['d5 d4 d3', 'd2 d1'], false]);
});

test('주종을 고르면 그 주종만, 다시 누르면 전체. 주종이 하나뿐이면 주종 칸은 없다', async () => {
  const get = await open();
  await press('위스키 3');
  assert.deepEqual([cells(), picked('위스키 3'), picked('전체')], [['d4 d2 d1'], true, false]);
  await press('위스키 3');
  assert.deepEqual([cells().length, picked('전체')], [2, true]);
  await press('사케 1');
  await act(async () => { BU.resetTasted(TASTED.filter((r) => r.cat !== 'sake')); get().set((s) => ({ dataVersion: s.dataVersion + 1 })); });
  assert.deepEqual([cells(), picked('전체')], [['d4 d3 d2', 'd1'], true], '고른 주종의 술이 다 지워지면 전체로');
  await act(async () => { BU.resetTasted(TASTED.slice(0, 2)); get().set((s) => ({ dataVersion: s.dataVersion + 1 })); });
  assert.ok(!button('위스키 2') && button('전체') && button('좋아요'), text());
  await act(async () => { BU.resetTasted(TASTED.slice(0, 1)); get().set((s) => ({ dataVersion: s.dataVersion + 1 })); });
  assert.ok(!button('이름순으로 보기') && button('기록 검색'), '한 병뿐이면 정렬할 것도 없다');
});

test('검색 — 이름·주종·나라로 찾고, 취소하거나 뒤로 가면 처음으로', async () => {
  const add = BackHandler.addEventListener, on = [];
  BackHandler.addEventListener = (_e, fn) => { on.push(fn); return { remove() { on.splice(on.indexOf(fn), 1); } }; };
  try {
    await open();
    await press('기록 검색');
    for (const [q, found] of [['나위스키', ['d4 d1']], ['와인', ['d3']], ['Japan', ['d5 d4']], ['  ', ['d5 d4 d3', 'd2 d1']]]) {
      await type('기록 검색', q);
      assert.deepEqual(cells(), found, q);
    }
    await type('기록 검색', '없는 술');
    assert.ok(text().includes('검색 결과가 없어요'));
    await press('모든 바틀 보기');
    assert.deepEqual([cells().length, !!button('취소')], [2, false]);
    await press('기록 검색');
    await type('기록 검색', '와인');
    await act(async () => { assert.equal(on.at(-1)(), true); });
    await settle();
    assert.deepEqual([cells().length, !!button('취소'), on.length], [2, false, 0], '기기의 뒤로가기는 검색부터 닫는다');
  } finally { BackHandler.addEventListener = add; }
});

test('기록이 없으면 스캔과 탐색으로 이어 준다', async () => {
  const get = await open({ tasted: [] });
  assert.ok(text().includes('시음한 바틀이 여기에 모여요') && text().includes('아직 시음한 바틀이 없어요') && !button('기록 검색') && !button('전체'));
  await press('라벨 스캔하기');
  assert.equal(get().st.tab, 'scan');
  await act(async () => { get().set({ tab: 'atlas' }); });
  await press('바틀 둘러보기');
  assert.equal(get().st.tab, 'find');
});

test('관심 — 마셔 보고 싶은 술을 개수와 함께 본다. 하트와 고르는 칸은 없고, 더 받고, 이름으로 찾고, 누르면 상세가 열린다', async () => {
  favorites = (cursor) => (cursor ? saved(4) : { ...saved(1, 2, 3), next_cursor: 'n2' });
  const get = await open({ signedIn: true });
  await settle(60);
  assert.deepEqual(parts(), ['도감', '달력', '리뷰', '관심']);
  await press('관심'); await settle();
  assert.deepEqual([cells(), picked('관심'), picked('도감')], [['srv_1 srv_2 srv_3'], true, false]);
  assert.ok(text().includes('마셔 보고 싶은 술 4개') && text().includes('관심 바틀 1') && !button('관심 바틀 1 좋아요') && !button('이름순으로 보기') && !button('전체'), text());
  assert.ok(findProps((p) => p.source === 'https://x/1.jpg') && !asked.some((c) => c.path === '/v1/products/srv_1'), '사진 주소는 목록과 함께 받아 따로 묻지 않는다');
  await press('더 보기');
  assert.deepEqual([cells(), !!button('더 보기')], [['srv_1 srv_2 srv_3', 'srv_4'], false]);
  await press('기록 검색'); await type('기록 검색', '바틀 4');
  assert.deepEqual(cells(), ['srv_4']);
  await type('기록 검색', '없는 술');
  assert.ok(text().includes('검색 결과가 없어요') && !button('모든 바틀 보기'), text());
  await press('검색 지우기');
  assert.deepEqual([cells().length, !!button('취소')], [2, false]);
  const { meta } = rows()[0].cells[0];
  await press('관심 바틀 1, ' + meta);
  assert.deepEqual([get().st.page, get().st.detailId, get().st.detailNamed, get().st.tab], ['detail', 'srv_1', 'srv_1', 'atlas']);
  await act(async () => { get().set({ page: null }); });
  await start(get);
  assert.deepEqual([parts(), cells()], [[], ['d5 d4 d3', 'd2 d1']], '좋아요는 마신 술에서만 고른다');
});

test('관심은 안 마신 술에만 — 마시면 관심과 개수에서 빠지고 마신 술로 들어온다', async () => {
  favorites = (cursor) => (cursor ? saved(2, 3) : { ...saved(1), next_cursor: 'n2' });
  const one = { ...rec('srv_1', '관심 바틀 1', 'whisky', '826', 9) }, get = await open({ signedIn: true, tasted: [one] });
  await settle(60);
  await act(async () => { BU.resetTasted([one]); get().set((s) => ({ dataVersion: s.dataVersion + 1 })); });
  assert.deepEqual(cells(), ['srv_1']);
  await press('관심'); await settle(40);
  assert.deepEqual([cells(), text().includes('마셔 보고 싶은 술 2개')], [['srv_2 srv_3'], true], '첫 쪽이 모두 마신 술이면 다음 쪽을 이어 받는다');
});

test('관심이 비었으면 어떻게 모으는지 말하고 탐색 탭으로 잇는다. 받지 못했으면 다시 시도할 수 있다', async () => {
  let get = await open({ signedIn: true });
  await press('관심'); await settle();
  assert.ok(text().includes('아직 관심에 담은 술이 없어요') && text().includes('마셔 보고 싶은 술을 열고 ☆을 눌러 보세요') && !button('더 보기') && !button('다시 시도'));
  await press('바틀 둘러보기');
  assert.equal(get().st.tab, 'find');
  await unmount();

  favorites = () => null;
  get = await open({ signedIn: true });
  await press('관심'); await settle();
  assert.ok(button('다시 시도') && !text().includes('불러오는 중') && !text().includes('아직 관심에'));
  favorites = () => saved(7);
  await press('다시 시도'); await settle();
  assert.deepEqual([cells(), !!button('다시 시도')], [['srv_7'], false]);
});

test('받지 못했으면 비었다고 하지 않는다 — 다시 시도할 수 있고, 다시 연결되면 탭을 옮길 때 관심의 개수도 받는다', async () => {
  favorites = () => null; reviews = () => new Error('offline');
  const get = await open({ signedIn: true, tasted: [] }), tab = async (tab) => { await act(async () => { get().set({ tab }); }); await settle(60); };
  await press('리뷰');
  assert.ok(!text().includes('아직 쓴 리뷰가 없어요'), text());
  reviews = () => ({ items: [], next_cursor: null });
  await press('다시 시도'); await settle(40);
  assert.ok(text().includes('아직 쓴 리뷰가 없어요'), text());
  const count = () => asked.filter((r) => r.url.includes('filter=favorite')).length, before = count();
  await tab('find');
  assert.equal(count(), before + 1, '탭을 옮길 때마다 한 번');
  favorites = () => saved(1, 2);
  await tab('atlas');
  await press('관심'); await settle();
  assert.ok(text().includes('마셔 보고 싶은 술 2개'), text());
  const done = count();
  await tab('find');
  assert.equal(count(), done, '받았으면 다시 묻지 않는다');
});

test('관심 상태를 받는 사이에 로그아웃하거나 마신 술로 기록하면, 늦게 온 답과 오류를 버린다', async () => {
  await setSession(loginBody());
  for (const answer of [() => reply(503, {}), () => reply(200, saved(1).items[0])]) {
    const late = gate(); let col, turn;
    mockFetch(async () => { await late.promise; return answer(); });
    await mount(() => { const [on, set] = React.useState(true); turn = set; col = useCollectionState('srv_1', on); return null; });
    assert.equal(col.loading, true);
    await act(async () => { turn(false); });
    late.open(); await settle();
    assert.deepEqual([col.state, col.available, col.loading, col.error], [null, false, false, null]);
    await unmount();
  }
});

test('다른 탭으로 물러나는 기록 탭은 Android 뒤로가기를 받지 않는다', async (t) => {
  const on = new Set(), real = BackHandler.addEventListener;
  BackHandler.addEventListener = (_name, fn) => { on.add(fn); return { remove: () => on.delete(fn) }; };
  t.after(() => { BackHandler.addEventListener = real; });
  let turn;
  const get = await mount(() => { const [leaving, set] = React.useState(false); turn = set; return React.createElement(Leaving.Provider, { value: leaving }, React.createElement(AtlasScreen)); });
  await act(async () => { BU.resetTasted(TASTED); get().set((s) => ({ dataVersion: s.dataVersion + 1 })); });
  await press('기록 검색');
  assert.equal(on.size, 1);
  await act(async () => { turn(true); });
  assert.equal(on.size, 0);
});

test('아직 마신 술이 없어도 담아 둔 관심은 볼 수 있다', async () => {
  favorites = () => saved(1);
  await open({ signedIn: true, tasted: [] });
  await settle(60);
  assert.ok(text().includes('아직 시음한 바틀이 없어요'));
  await press('관심'); await settle();
  assert.deepEqual(cells(), ['srv_1']);
});

test('내 리뷰 — 개수와 함께 보고, 더 받고, 이름으로 찾는다. 누르면 그 바틀이 열린다', async () => {
  reviews = (c) => (c ? { items: [review(3, { type: 'long', body: '난로 앞에서 마신 술', analysis: { status: 'processing' } })], next_cursor: null } : { items: [review(1), review(2, { product: { ...review(2).product, is_active: false } })], next_cursor: 'n' });
  const get = await open({ signedIn: true });
  await press('리뷰');
  assert.deepEqual([rows().map((r) => r.id), picked('리뷰'), text().includes('내가 쓴 리뷰 3개')], [['r1', 'r2'], true, true], '개수는 처음부터 모두 센 것이다');
  assert.ok(text().includes('리뷰 바틀 1') && text().includes('간단 리뷰') && text().includes('지금은 볼 수 없는 바틀') && !button('이름순으로 보기'));
  await press('더 보기');
  assert.ok(text().includes('난로 앞에서 마신 술') && text().includes('향미 분석 중…') && !button('더 보기'));
  await press('기록 검색');
  await type('기록 검색', '바틀3');
  assert.deepEqual(rows().map((r) => r.id), ['r3']);
  await press('취소');
  const mine = findProps((p) => p.r?.id === 'r1' && p.onOpen);
  await act(async () => { mine.onOpen(mine.r); });
  assert.deepEqual([get().st.page, get().st.detailId], ['detail', 'p1']);

  // 상세에서 리뷰를 지우고 돌아오면 목록도 바뀐다
  const before = asked.filter((c) => c.path === '/v1/users/me/reviews').length;
  reviews = () => ({ items: [review(2)], next_cursor: null });
  await act(async () => { get().set({ page: null }); });
  await settle(900);
  assert.deepEqual([rows().map((r) => r.id), asked.filter((c) => c.path === '/v1/users/me/reviews').length - before], [['r2'], 1]);
  await press('도감');
  assert.equal(cells().length, 2);
});

test('리뷰와 관심은 열 때 받는다. 한 번 받은 것은 갈래를 오가도 바로 보인다', async () => {
  reviews = () => ({ items: [review(1)], next_cursor: null }); favorites = () => saved(1);
  const get = await open({ signedIn: true }), lists = () => ['/v1/users/me/reviews?limit=20', 'filter=favorite&limit=30'].map((u) => asked.filter((r) => r.url.includes(u)).length);
  assert.deepEqual(lists(), [0, 0], '도감만 보는 동안에는 묻지 않는다');
  await press('리뷰');
  assert.deepEqual([lists(), rows().map((r) => r.id)], [[1, 0], ['r1']]);
  await press('관심');
  assert.deepEqual([lists(), cells()], [[1, 1], ['srv_1']]);
  const late = gate(); reviews = () => late.promise.then(() => ({ items: [review(1)], next_cursor: null }));
  await press('리뷰');
  assert.deepEqual([rows().map((r) => r.id), text().includes('불러오는 중')], [['r1'], false], '새로 받는 동안에도 비지 않는다');
  late.open(); await settle();
  assert.equal(get().st.page, null);
});

test('찾던 말은 리뷰와 관심으로 옮겨도 남고, 찾을 것이 없는 달력으로 가면 검색을 닫는다', async () => {
  reviews = () => ({ items: [review(1), review(2)], next_cursor: null }); favorites = () => saved(1, 2);
  await open({ signedIn: true }); await settle(40);
  await press('기록 검색'); await type('기록 검색', '바틀 2');
  assert.ok(text().includes('검색 결과가 없어요'));
  await press('리뷰');
  assert.deepEqual(rows().map((r) => r.id), ['r2']);
  await press('관심'); await settle();
  assert.deepEqual(cells(), ['srv_2']);
  await press('달력');
  assert.deepEqual([!!button('취소'), !!button('기록 검색')], [false, false]);
  await press('도감');
  assert.deepEqual([cells(), !!button('기록 검색')], [['d5 d4 d3', 'd2 d1'], true]);
});

test('리뷰가 없으면 쓰는 법을, 받지 못했으면 다시 시도를 보여 준다', async () => {
  await open({ signedIn: true });
  await press('리뷰');
  assert.ok(text().includes('아직 쓴 리뷰가 없어요'));
  await unmount();
  reviews = () => new Error('offline');
  await open({ signedIn: true });
  await press('리뷰');
  assert.ok(button('다시 시도') && !text().includes('아직 쓴 리뷰가 없어요'));
  reviews = () => ({ items: [review(1)], next_cursor: null });
  await press('다시 시도');
  assert.deepEqual(rows().map((r) => r.id), ['r1']);
});

// ── 좋아요 고르기 ──
const mark = (id) => { const { meta, nk } = rows().flatMap((r) => r.cells).find((c) => c.id === id); return `${nk}, ${meta}`; };
const checked = () => rows().flatMap((r) => r.cells).filter((c) => findProps((p) => p.accessibilityRole === 'checkbox' && p.accessibilityLabel === mark(c.id))?.accessibilityState.checked).map((c) => c.id);
const stored = (get) => db.getLikes(accountId(get().st.profile));

const hearts = () => rows().flatMap((r) => r.cells).filter((c) => findProps((p) => p.accessibilityLabel === `${c.nk} 좋아요` && p.accessibilityState)?.accessibilityState.selected).map((c) => c.id);
const start = (get) => act(async () => { get().set({ tab: 'atlas', liking: true }); });

test('사진의 하트를 누르면 그 자리에서 좋아요, 다시 누르면 취소. 사진을 누르면 전처럼 상세', async () => {
  const get = await open();
  for (const name of ['라 사케', '다 와인', '나 위스키 12년', '다 와인']) await press(`${name} 좋아요`);
  assert.deepEqual([hearts(), get().st.page], [['d5', 'd1'], null]);
  assert.deepEqual(await stored(get), { d5: 'like', d1: 'like' });
  await press(mark('d1'));
  assert.deepEqual([get().st.page, get().st.detailId], ['detail', 'd1']);
});

test('좋아요 고르기에서는 사진 어디를 눌러도 하트다. 몇 개인지 알려 주고, 주종을 골라 보며 고른다', async () => {
  const get = await open(); await start(get);
  assert.ok(text().includes('마음에 든 술을 모두 눌러 주세요') && !button('기록 검색') && !button('이름순으로 보기') && !parts().length, text());
  for (const id of ['d5', 'd3', 'd1', 'd3']) await press(mark(id));
  assert.deepEqual([checked(), get().st.page, text().includes('눌러 주세요 · 2개')], [['d5', 'd1'], null, true]);
  await press('위스키 3');
  assert.deepEqual(checked(), ['d1']);
});

test('좋아요 고르기는 위의 뒤로나 Android 뒤로가기로 탐색 탭에 돌아간다. 다른 탭으로 가면 끝난다', async () => {
  const get = await open(), at = () => [get().st.tab, get().st.liking];
  await start(get); await press('← 뒤로');
  assert.deepEqual(at(), ['find', false]);
  await start(get); await act(async () => { assert.equal(backStep(get().st, get().set, () => {}), true); });
  assert.deepEqual(at(), ['find', false]);
  await start(get); await act(async () => { get().set({ tab: 'universe' }); });
  assert.equal(get().st.liking, false);
});

// ── 좋아요한 술 ──
test('좋아요한 술만 모아 본다. 하트를 꺼도 다시 고르기 전에는 그 자리에 있어, 잘못 눌렀으면 바로 되돌릴 수 있다', async () => {
  const get = await open();
  for (const name of ['라 사케', '나 위스키 12년', '가 위스키']) await press(`${name} 좋아요`);
  await press('좋아요 3');
  assert.deepEqual([cells(), picked('좋아요 3'), picked('전체'), text().includes('좋아요한 술 3개')], [['d5 d2 d1'], true, false, true]);
  await press('이름순으로 보기');
  assert.deepEqual([cells(), text().includes('좋아요한 술 3개 · 이름순')], [['d2 d1 d5'], true]);
  await press('가 위스키 좋아요');
  assert.deepEqual([cells(), hearts(), text().includes('좋아요한 술 2개')], [['d2 d1 d5'], ['d1', 'd5'], true]);
  await press('가 위스키 좋아요');
  assert.deepEqual(hearts(), ['d2', 'd1', 'd5']);
  await press('가 위스키 좋아요');
  await press('전체');
  assert.equal(cells().length, 2);
  await press('좋아요 2');
  assert.deepEqual(cells(), ['d1 d5'], '다시 고르면 빠진다');
  await press(mark('d1'));
  assert.deepEqual([get().st.page, get().st.detailId], ['detail', 'd1']);
});

test('좋아요가 없으면 어떻게 모으는지 말하고, 모든 바틀에서 고르게 한다. 기록이 없으면 좋아요 칸도 없다', async () => {
  await open();
  await press('좋아요');
  assert.ok(text().includes('아직 좋아요한 술이 없어요') && text().includes('마신 술 사진의 하트를 눌러 보세요'), text());
  await press('모든 바틀 보기');
  assert.deepEqual([cells().length, picked('전체')], [2, true]);
  await unmount();
  await open({ tasted: [] });
  assert.ok(!button('좋아요') && !button('전체'));
});

test('프로필 탭의 숫자에서 열면 그 갈래가 골라져 있다. 다른 탭으로 옮기면 다음에는 도감부터', async () => {
  reviews = () => ({ items: [review(1)], next_cursor: null }); favorites = () => saved(1);
  const get = await open({ signedIn: true }), from = async (shelf) => { await act(async () => { get().set({ tab: 'acct' }); }); await act(async () => { get().set({ tab: 'atlas', shelf }); }); await settle(40); };
  await from('wants');
  assert.deepEqual([picked('관심'), cells()], [true, ['srv_1']]);
  await from('reviews');
  assert.deepEqual([picked('리뷰'), rows().map((r) => r.id)], [true, ['r1']]);
  await act(async () => { get().set({ tab: 'find' }); });
  assert.equal(get().st.shelf, null);
  await act(async () => { get().set({ tab: 'atlas' }); });
  assert.deepEqual([picked('도감'), cells().length], [true, 2]);
});

test('보던 갈래가 없어지면 도감으로 돌아간다 — 관심을 보다가 로그아웃했을 때', async () => {
  favorites = () => saved(1);
  const get = await open({ signedIn: true });
  await press('관심'); await settle();
  assert.deepEqual(cells(), ['srv_1']);
  await act(async () => { get().set({ profile: null }); }); await settle();
  assert.deepEqual([parts(), picked('도감'), text().includes('아직 시음한 바틀이 없어요')], [['도감', '달력'], true, true], text());
});

test('시음 기록을 지우면 좋아요도 지운다. 계정을 바꾸면 그 계정의 것만 보인다', async () => {
  const get = await open(), acct = accountId(get().st.profile);
  await act(async () => { get().setLike('d1', true, 'detail'); get().setLike('d2', true, 'detail'); });
  await act(async () => { get().unmarkTasted('d1'); });
  await settle();
  assert.deepEqual([get().st.likes, await db.getLikes(acct)], [{ d2: 'like' }, { d2: 'like' }]);
  await db.setLike('other', 'd3', true);
  await act(async () => { get().set({ profile: { name: 'other', joined: 1 } }); });
  await settle(40);
  assert.deepEqual(get().st.likes, { d3: 'like' });
  assert.deepEqual(await db.getLikes(acct), { d2: 'like' });
});
