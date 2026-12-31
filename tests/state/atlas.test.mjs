// 탭의 첫 화면과 거기서 여는 전체 목록 — 기록 탭의 마신 술(이름순·검색·주종), 프로필 탭의 목록에서 여는 좋아요한 술·관심·내가 쓴 리뷰, 탐색 탭에서 여는 좋아요 고르기. 달력은 calendar, 프로필의 첫 화면은 me·me-cards.test.mjs. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React, { act } from 'react';
import { gate, loginBody, mockFetch, reply } from '../auth/helpers.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';
import { BackHandler } from '../auth/stubs/react-native.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';

const { allProps, button, findProps, mount, press, settle, text, type, unmount } = await import('./mount.mjs');
const { default: AccountScreen } = await import('../../src/screens/AccountScreen.tsx');
const { default: AtlasScreen } = await import('../../src/screens/AtlasScreen.tsx');
const { default: TabBar } = await import('../../src/components/TabBar.tsx');
const { BU } = await import('../../src/data/bottles.ts');
const { accountId, db } = await import('../../src/data/db.ts');
const { Leaving } = await import('../../src/components/Motion.tsx');
const { useCollectionState } = await import('../../src/collection/useCollectionState.ts');
const { useBU } = await import('../../src/state/store.tsx');
const { backStep } = await import('../../src/state/useHardwareBack.ts');
const { clearSession, setSession } = await import('../../src/auth/session.ts');
const { setLang } = await import('../../src/i18n/index.ts');
globalThis.require = createRequire(new URL('../../src/three/places.ts', import.meta.url)); // 앱에서는 Metro 가 읽어 주는 지도와 지역

const rec = (id, nk, cat, iso, at) => ({ id, nk, n: id, ne: id, cat, cl: 'light', abv: 40, iso, at });
const TASTED = [
  rec('d1', '나 위스키 12년', 'whisky', '826', 1), rec('d2', '가 위스키', 'whisky', '826', 2), rec('d3', '다 와인', 'wine', '840', 3),
  rec('d4', '나 위스키 2년', 'whisky', '392', 4), rec('d5', '라 사케', 'sake', '392', 5),
];
const HIBIKI = rec('jpwhisky_001', '히비키 하모니', 'whisky', '392', 6); // 맛을 아는 술 — 내 취향은 이런 술이 있어야 열린다
const review = (i, over = {}) => ({ id: `r${i}`, product_id: `p${i}`, type: 'short', scores: { 단맛: 7, 과일: 5 }, body: null, created_at: '2026-12-20T00:00:00Z', updated_at: '2026-12-20T00:00:00Z', product: { id: `p${i}`, name: `Bottle ${i}`, name_ko: `리뷰 바틀 ${i}`, name_en: `Bottle ${i}`, category: '위스키', is_active: true }, ...over });
const product = (i) => ({ id: `srv_${i}`, name: `Bottle ${i}`, name_ko: `관심 바틀 ${i}`, name_en: `Bottle ${i}`, brand: '', category: i % 2 ? '위스키' : '와인', country: '영국', region: '', abv: 43, image_url: `https://x/${i}.jpg`, is_active: true });
const saved = (...is) => ({ items: is.map((i) => ({ product: product(i), is_favorite: true, tasted_at: null, updated_at: '2026-12-01T00:00:00Z' })), next_cursor: null });
const wrote = (...is) => ({ items: is.map((i) => review(i)), next_cursor: null });
let reviews, favorites, asked, user, made = 0;
beforeEach(async () => {
  user = { ...loginBody().user, id: 'u' + ++made }; // 받아 둔 목록은 계정마다 화면 밖에 남는다 — 앞 테스트의 것이 보이지 않게
  setLang('ko'); await clearSession(); secure.__reset(); asyncStore.__reset(); reviews = () => wrote(); favorites = () => saved();
  asked = mockFetch(async (req) => {
    if (req.path === '/v1/users/me/reviews') { const out = await reviews(new URL(req.url).searchParams.get('cursor')); return out instanceof Error ? out : reply(200, out); }
    if (req.url.includes('/v1/users/me/products?filter=favorite')) { const out = await favorites(new URL(req.url).searchParams.get('cursor')); return out ? reply(200, out) : reply(503, {}); }
    if (req.path === '/v1/auth/me') return reply(200, user);
    if (req.path.startsWith('/v1/users/me/')) return reply(200, { items: [], results: [], next_cursor: null });
    return reply(404, { error: { code: 'not_found' } });
  });
});
afterEach(async () => { await unmount(); BU.resetTasted([]); setLang('en'); });

const TABS = { atlas: AtlasScreen, acct: AccountScreen };
const Tabs = () => { const Tab = TABS[useBU().st.tab]; return Tab ? React.createElement(Tab) : null; };
const taste = (get, list) => act(async () => { BU.resetTasted(list); get().set((s) => ({ dataVersion: s.dataVersion + 1 })); });
const go = (get, to) => act(async () => { get().set(to); });
async function open({ tab = 'atlas', signedIn = false, tasted = TASTED, likes = [], shelf = null, also = [] } = {}) {
  if (signedIn) await setSession(loginBody({ user }));
  const get = await mount(Tabs, ...also);
  await settle(40);
  await taste(get, tasted);
  await act(async () => { likes.forEach((id) => get().setLike(id, true, 'detail')); get().set({ introOn: false, tab }); });
  await settle(40);
  if (shelf) { await go(get, { shelf }); await settle(); }
  return get;
}
// 첫 화면 — 프로필 탭의 목록과 개수, 기록 탭의 최근 마신 술과 그 이름
const doors = () => allProps((p) => p.at && p.Icon).map((p) => `${p.at} ${p.n}`);
const latest = () => allProps((p) => p.r && p.small).map((p) => p.r), recent = () => latest().map((r) => r.nk).join(', ');
// 전체 목록
const list = () => findProps((p) => p.data && p.keyExtractor)?.data ?? null;
const cells = () => list().map((r) => r.cells.map((c) => c.id).join(' '));
const ids = () => list().map((r) => r.id);
const at = (get) => [get().st.tab, get().st.shelf];
const picked = (label) => findProps((p) => p.accessibilityLabel === label && p.accessibilityState && 'selected' in p.accessibilityState)?.accessibilityState.selected;
const wants = () => asked.filter((r) => r.url.includes('filter=favorite&limit=30')).length, wrotes = () => asked.filter((r) => r.url.includes('/v1/users/me/reviews?limit=20')).length; // 이 탭이 물은 횟수

// ── 첫 화면 ──
test('기록 탭의 첫 화면에는 달력, 최근 마신 술 셋, 숫자로 본 기록이 차례로 놓인다. 좋아요·관심·리뷰로 가는 줄은 프로필 탭에 있다', async () => {
  await open({ signedIn: true, likes: ['d1'] });
  const said = text(), order = ['기록', '1970년 1월', '최근 마신 술', '전체 보기', '라 사케', '나 위스키 2년', '다 와인', '숫자로 본 기록', '서울까지 건너온 거리', '가장 자주 만난 술'].map((w) => said.indexOf(w));
  assert.ok(order.every((x, i) => x >= 0 && (!i || x > order[i - 1])), said);
  assert.deepEqual([recent(), doors()], ['라 사케, 나 위스키 2년, 다 와인', []]);
  assert.ok(!button('전체') && !button('이름순으로 보기') && list() === null, '고르고 늘어놓는 것은 전체 목록에서 한다');
});

test('프로필 탭에는 좋아요·관심·리뷰·배지가 개수와 함께 한 줄씩 놓인다. 개수만 있으면 되니 목록은 아직 묻지 않는다', async () => {
  favorites = () => saved(1, 2); reviews = () => wrote(1, 2, 3);
  await open({ tab: 'acct', signedIn: true, likes: ['d1', 'd3'] });
  assert.deepEqual([doors(), wants(), wrotes()], [['likes 2', 'wants 2', 'reviews 3', 'badges 1'], 0, 0]);
  assert.ok(button('좋아요 2') && button('관심 2') && button('리뷰 3') && button('배지 1'), text());
});

test('게스트에게는 관심과 리뷰가 없고, 서버에 묻지도 않는다. 개수는 바로 바뀐다', async () => {
  favorites = () => saved(1); reviews = () => wrote(1);
  const get = await open({ tab: 'acct' });
  assert.deepEqual([doors(), wants(), wrotes()], [['likes 0', 'badges 1'], 0, 0]);
  await act(async () => { get().setLike('d2', true, 'detail'); });
  assert.deepEqual(doors(), ['likes 1', 'badges 1']);
  await unmount();
  await open({ tab: 'acct', tasted: [] });
  assert.deepEqual(doors(), [], '기록이 없으면 목록도 없다');
});

test('"전체 보기"를 누르면 마신 술이 모두 열리고, "← 기록"이나 Android 뒤로가기로 첫 화면에 돌아온다. 최근 마신 술을 누르면 그 술의 상세가 열린다', async () => {
  const get = await open();
  await press('전체 보기');
  assert.deepEqual([at(get), cells(), text().includes('마신 술 5개 · 3개국')], [['atlas', 'book'], ['d5 d4 d3', 'd2 d1'], true], text());
  assert.ok(!button('전체 보기'), '첫 화면은 밑에 있어도 누를 수 없다');
  await press('← 기록');
  assert.deepEqual([at(get), list()], [['atlas', null], null]);
  await press('전체 보기');
  await act(async () => { assert.equal(backStep(get().st, get().set, () => {}), true); });
  assert.deepEqual([at(get), list(), !!button('전체 보기')], [['atlas', null], null, true]);
  for (const [i, name] of ['라 사케', '나 위스키 2년', '다 와인'].entries()) {
    await press(`${name}, ${latest()[i].meta}`);
    assert.deepEqual([get().st.page, get().st.detailId, at(get)], ['detail', latest()[i].id, ['atlas', null]]);
    await go(get, { page: null });
  }
});

test('프로필의 줄을 누르면 그 전체 목록이 그 자리에서 열리고, "← 프로필"이나 Android 뒤로가기로 돌아온다. 비어 있으면 어떻게 모으는지 말한다', async () => {
  favorites = () => saved(1); reviews = () => wrote(1);
  const get = await open({ tab: 'acct', signedIn: true });
  for (const [name, shelf, title] of [['좋아요 0', 'likes', '아직 좋아요한 술이 없어요'], ['관심 1', 'wants', '마셔 보고 싶은 술 1개'], ['리뷰 1', 'reviews', '내가 쓴 리뷰 1개'], ['배지 1', 'badges', '7개 중 1개를 받았어요']]) {
    await press(name); await settle();
    assert.deepEqual([at(get), text().includes(title), !!button(name)], [['acct', shelf], true, false], name + text());
    await press('← 프로필');
    assert.deepEqual([at(get), text().includes(title), !!button(name)], [['acct', null], false, true]);
    await press(name);
    await act(async () => { assert.equal(backStep(get().st, get().set, () => {}), true); });
    assert.deepEqual(at(get), ['acct', null], 'Android 뒤로가기');
  }
});

test('좋아요한 술이 없으면 기록 탭의 마신 술로 이어 준다. 물러나는 프로필 탭이 그 목록을 닫지 않는다', async () => {
  const get = await mount(AtlasScreen, AccountScreen); // 탭을 옮기는 동안에는 두 탭이 함께 있다
  await taste(get, TASTED);
  await go(get, { tab: 'acct', shelf: 'likes' });
  await press('마신 술 보기'); await settle();
  assert.deepEqual([at(get), cells()], [['atlas', 'book'], ['d5 d4 d3', 'd2 d1']]);
  await go(get, { tab: 'acct', shelf: 'badges' }); await settle();
  assert.deepEqual([at(get), text().includes('받은 배지')], [['acct', 'badges'], true], '거꾸로도');
});

test('목록은 저마다 제 탭의 것이다 — 그 탭을 벗어나면 닫힌다', async () => {
  const get = await open({ signedIn: true, tasted: [...TASTED, HIBIKI] }), then = async (...steps) => { for (const to of steps) await go(get, to); return at(get); };
  assert.deepEqual(await then({ shelf: 'book' }, { tab: 'acct' }), ['acct', null]);
  for (const shelf of ['taste', 'likes', 'wants', 'reviews', 'badges']) assert.deepEqual([await then({ tab: 'acct', shelf }), await then({ page: 'settings' }), await then({ page: null, tab: 'universe' }, { tab: 'acct' })], [['acct', shelf], ['acct', shelf], ['acct', null]], shelf);
});

test('관심과 리뷰는 열 때 묻는다. 한 번 받은 것은 다시 열면 새로 받는 동안에도 바로 보인다', async (t) => {
  const late = gate(); let wait = null;
  t.after(() => late.open());
  favorites = async () => { await wait; return saved(1); }; reviews = () => wrote(1);
  const get = await open({ tab: 'acct', signedIn: true });
  await press('관심 1'); await settle(40);
  assert.deepEqual([cells(), wants(), wrotes()], [['srv_1'], 1, 0]);
  await press('← 프로필');
  wait = late.promise;
  await press('관심 1');
  assert.deepEqual([cells(), wants(), text().includes('불러오는 중')], [['srv_1'], 2, false]);
  late.open(); await settle(40);
  await press('← 프로필'); await go(get, { tab: 'find' }); await go(get, { tab: 'acct' }); await settle(40);
  assert.deepEqual([wants(), wrotes()], [2, 0], '첫 화면으로 돌아와도 묻지 않는다');
});

test('개수를 받지 못했으면 0이라 하지 않고 줄표로 둔다. 다시 연결되면 탭을 옮길 때 센다', async () => {
  favorites = () => null; reviews = () => new Error('offline');
  const get = await open({ tab: 'acct', signedIn: true });
  assert.deepEqual([doors(), !!button('관심'), !!button('리뷰'), text().includes('–')], [['likes 0', 'wants null', 'reviews null', 'badges 1'], true, true, true], text());
  favorites = () => saved(1); reviews = () => wrote(1);
  await go(get, { tab: 'find' }); await settle(40); await go(get, { tab: 'acct' }); await settle(40);
  assert.deepEqual([doors(), text().includes('–')], [['likes 0', 'wants 1', 'reviews 1', 'badges 1'], false]);
});

test('기록이 없으면 스캔과 탐색으로 이어 준다. 담아 둔 관심은 그래도 볼 수 있다', async () => {
  favorites = () => saved(1);
  const get = await open({ signedIn: true, tasted: [] });
  assert.ok(text().includes('아직 시음한 바틀이 없어요') && !button('기록 검색') && !button('전체 보기') && !recent());
  await press('라벨 스캔하기');
  assert.equal(get().st.tab, 'scan');
  await go(get, { tab: 'atlas' });
  await press('바틀 둘러보기');
  assert.equal(get().st.tab, 'find');
  await go(get, { tab: 'acct' });
  assert.deepEqual(doors(), ['likes 0', 'wants 1', 'reviews 0', 'badges 0']);
});

test('보고 있는 탭을 다시 누르면 전체 목록을 닫고 첫 화면으로', async () => {
  const get = await open({ also: [TabBar] });
  await press('전체 보기');
  await press('기록');
  assert.deepEqual([at(get), list()], [['atlas', null], null]);
  await press('프로필'); await press('배지 1');
  assert.deepEqual(at(get), ['acct', 'badges']);
  await press('프로필');
  assert.deepEqual([at(get), !!button('배지 1')], [['acct', null], true]);
});

test('화면 맨 위를 두드리면 지금 보는 것만 올라간다 — 세로로 미는 것이 둘 이상 켜져 있으면 iOS 는 아무것도 올리지 않는다', async () => {
  const get = await open(), on = () => allProps((p) => p.contentContainerStyle && !p.horizontal && (p.data || p.children)).map((p) => p.scrollsToTop !== false);
  assert.deepEqual(on(), [true]);
  await go(get, { page: 'detail', detailId: 'd1' }); // 달력에서 고른 날의 술
  assert.deepEqual(on(), [false]);
  await go(get, { page: null });
  assert.deepEqual(on(), [true]);
  await press('전체 보기');
  assert.deepEqual(on(), [false, true]);
  await go(get, { page: 'detail', detailId: 'd1' });
  assert.deepEqual(on(), [false, false]);
  await go(get, { page: null, tab: 'acct' });
  assert.deepEqual(on(), [true]);
  for (const name of ['좋아요 0', '배지 1']) { await press(name); assert.deepEqual(on(), [false, true], name); await press('← 프로필'); }
  await taste(get, [...TASTED, HIBIKI]);
  await go(get, { shelf: 'taste' });
  assert.deepEqual(on(), [false, true], '내 취향');
  await go(get, { page: 'detail', detailId: 'd1' });
  assert.deepEqual(on(), [false, false], '거기서 연 상세');
});

test('옆으로 미는 것은 맨 위로 올리는 자리에서 모두 빠져 있다 — 하나라도 남으면 그것까지 세어 아무것도 올리지 않는다', async () => {
  const get = await open(), across = () => allProps((p) => p.horizontal && p.contentContainerStyle).map((p) => p.scrollsToTop);
  assert.deepEqual(across(), [false, false], '최근 마신 술과 숫자로 본 기록');
  await go(get, { shelf: 'book' });
  assert.deepEqual(across(), [false, false, false], '주종 칸까지');
});

test('상세에서 기록을 지우는 동안 밑의 첫 화면은 그대로 멈춰 있고, 돌아오면 바뀌어 있다', async () => {
  const get = await open();
  await go(get, { page: 'detail', detailId: 'd5' });
  await act(async () => { get().unmarkTasted('d5'); }); await settle();
  assert.equal(recent(), '라 사케, 나 위스키 2년, 다 와인');
  await go(get, { page: null });
  assert.equal(recent(), '나 위스키 2년, 다 와인, 가 위스키');
});

test('다른 탭으로 물러나는 동안에는 보던 목록이 그대로 있다', async () => {
  const get = await mount(AtlasScreen);
  await taste(get, TASTED);
  await go(get, { tab: 'atlas', shelf: 'book' });
  await go(get, { tab: 'universe' });
  assert.deepEqual([at(get), cells()], [['universe', null], ['d5 d4 d3', 'd2 d1']]);
});

test('볼 것이 없어진 목록은 닫힌다 — 관심을 보다가 로그아웃했을 때, 마신 술이나 배지, 내 취향을 보다가 기록을 모두 지웠을 때', async () => {
  favorites = () => saved(1);
  const get = await open({ tab: 'acct', signedIn: true, shelf: 'wants' });
  assert.deepEqual(cells(), ['srv_1']);
  await go(get, { profile: null }); await settle();
  assert.deepEqual([at(get), list(), text().includes('게스트')], [['acct', null], null, true], text());
  await taste(get, TASTED);
  for (const shelf of ['wants', 'reviews']) { await go(get, { tab: 'acct', shelf }); assert.deepEqual(at(get), ['acct', null], `게스트의 ${shelf}`); }
  for (const [tab, shelf] of [['acct', 'badges'], ['acct', 'likes'], ['acct', 'taste'], ['atlas', 'book']]) {
    await taste(get, [...TASTED, HIBIKI]);
    await go(get, { tab, shelf });
    assert.deepEqual(at(get), [tab, shelf]);
    await taste(get, []);
    assert.deepEqual([at(get), list()], [[tab, null], null], shelf);
  }
});

// ── 마신 술 ──
test('마신 술 — 최근 것부터 한 줄에 셋씩 놓는다. 사진을 누르면 상세가 열리고, 닫으면 보던 목록이다', async () => {
  const get = await open({ shelf: 'book' }), { meta } = list()[0].cells[0];
  assert.deepEqual(cells(), ['d5 d4 d3', 'd2 d1']);
  await press('라 사케, ' + meta);
  assert.deepEqual([get().st.page, get().st.detailId, get().st.backTo], ['detail', 'd5', null]);
  await go(get, { page: null });
  assert.deepEqual([at(get), cells().length], [['atlas', 'book'], 2]);
});

test('이름순은 가나다와 숫자 크기 순서로 — 다시 누르면 최신순으로', async () => {
  await open({ shelf: 'book' });
  await press('이름순으로 보기');
  assert.deepEqual(cells(), ['d2 d4 d1', 'd3 d5'], '2년이 12년보다 앞');
  assert.ok(text().includes('5개 · 3개국 · 이름순'));
  await press('최신순으로 보기');
  assert.deepEqual([cells(), text().includes('이름순')], [['d5 d4 d3', 'd2 d1'], false]);
});

test('주종을 고르면 그 주종만, 다시 누르면 전체. 주종이 하나뿐이면 주종 칸은 없다', async () => {
  const get = await open({ shelf: 'book' });
  await press('위스키 3');
  assert.deepEqual([cells(), picked('위스키 3'), picked('전체')], [['d4 d2 d1'], true, false]);
  await press('위스키 3');
  assert.deepEqual([cells().length, picked('전체')], [2, true]);
  await press('사케 1');
  await taste(get, TASTED.filter((r) => r.cat !== 'sake'));
  assert.deepEqual([cells(), picked('전체')], [['d4 d3 d2', 'd1'], true], '고른 주종의 술이 다 지워지면 전체로');
  await taste(get, TASTED.slice(0, 2));
  assert.ok(!button('위스키 2') && !button('전체') && button('이름순으로 보기'), text());
  await taste(get, TASTED.slice(0, 1));
  assert.ok(!button('이름순으로 보기') && button('기록 검색'), '한 병뿐이면 정렬할 것도 없다');
});

test('검색 — 이름·주종·나라로 찾고, 취소하거나 뒤로 가면 보던 목록으로', async () => {
  const add = BackHandler.addEventListener, on = [];
  BackHandler.addEventListener = (_e, fn) => { on.push(fn); return { remove() { on.splice(on.indexOf(fn), 1); } }; };
  try {
    const get = await open({ shelf: 'book' });
    await press('위스키 3'); await press('기록 검색');
    await type('기록 검색', '와인');
    assert.ok(text().includes('검색 결과가 없어요'), '고른 주종 안에서 찾는다');
    await press('모든 바틀 보기');
    assert.deepEqual([cells().length, picked('전체')], [2, true]);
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
    await go(get, { page: 'detail', detailId: 'd3' });
    assert.equal(on.length, 0, '위에 다른 화면이 있으면 그 화면이 먼저다');
    await go(get, { page: null });
    await act(async () => { assert.equal(on.at(-1)(), true); });
    await settle();
    assert.deepEqual([at(get), cells().length, !!button('취소'), on.length], [['atlas', 'book'], 2, false, 0], '기기의 뒤로가기는 검색부터 닫는다');
  } finally { BackHandler.addEventListener = add; }
});

test('첫 화면의 검색 버튼은 마신 술을 검색부터 연다. 취소하거나 뒤로 가면 첫 화면으로, 모두 보면 목록에 남는다', async () => {
  const add = BackHandler.addEventListener, on = [];
  BackHandler.addEventListener = (_e, fn) => { on.push(fn); return { remove() { on.splice(on.indexOf(fn), 1); } }; };
  try {
    const get = await open();
    await press('기록 검색');
    assert.deepEqual([at(get), !!button('취소')], [['atlas', 'book'], true]);
    await type('기록 검색', '와인');
    assert.deepEqual(cells(), ['d3']);
    await press('취소');
    assert.deepEqual([at(get), list(), on.length], [['atlas', null], null, 0]);
    await press('기록 검색');
    await act(async () => { assert.equal(on.at(-1)(), true); }); await settle();
    assert.deepEqual([at(get), list()], [['atlas', null], null]);
    await press('기록 검색'); await type('기록 검색', '없는 술');
    await press('모든 바틀 보기');
    assert.deepEqual([at(get), cells().length, !!button('취소')], [['atlas', 'book'], 2, false]);
    await press('← 기록'); await press('전체 보기');
    assert.ok(!button('취소') && button('기록 검색'), '검색 버튼으로 열 때만 검색부터');
  } finally { BackHandler.addEventListener = add; }
});

test('다른 탭으로 물러나는 기록 탭은 Android 뒤로가기를 받지 않는다', async (t) => {
  const on = new Set(), real = BackHandler.addEventListener;
  BackHandler.addEventListener = (_name, fn) => { on.add(fn); return { remove: () => on.delete(fn) }; };
  t.after(() => { BackHandler.addEventListener = real; });
  let turn;
  const get = await mount(() => { const [leaving, set] = React.useState(false); turn = set; return React.createElement(Leaving.Provider, { value: leaving }, React.createElement(AtlasScreen)); });
  await taste(get, TASTED); await go(get, { tab: 'atlas' });
  await press('기록 검색');
  assert.equal(on.size, 1);
  await act(async () => { turn(true); });
  assert.equal(on.size, 0);
});

// ── 관심 ──
test('관심 — 마셔 보고 싶은 술을 개수와 함께 본다. 하트와 고르는 칸은 없고, 더 받고, 이름으로 찾고, 누르면 상세가 열린다', async () => {
  favorites = (cursor) => (cursor ? saved(4) : { ...saved(1, 2, 3), next_cursor: 'n2' });
  const get = await open({ tab: 'acct', signedIn: true });
  await press('관심 4'); await settle(40);
  assert.deepEqual(cells(), ['srv_1 srv_2 srv_3']);
  assert.ok(text().includes('마셔 보고 싶은 술 4개') && !button('관심 바틀 1 좋아요') && !button('이름순으로 보기') && !button('전체'), text());
  assert.ok(findProps((p) => p.source === 'https://x/1.jpg') && !asked.some((c) => c.path === '/v1/products/srv_1'), '사진 주소는 목록과 함께 받아 따로 묻지 않는다');
  await press('더 보기');
  assert.deepEqual([cells(), !!button('더 보기')], [['srv_1 srv_2 srv_3', 'srv_4'], false]);
  await press('기록 검색'); await type('기록 검색', '바틀 4');
  assert.deepEqual(cells(), ['srv_4']);
  await type('기록 검색', '없는 술');
  assert.ok(text().includes('검색 결과가 없어요') && !button('모든 바틀 보기'), text());
  await press('검색 지우기');
  assert.deepEqual([cells().length, !!button('취소')], [2, false]);
  await press('관심 바틀 1, ' + list()[0].cells[0].meta);
  assert.deepEqual([get().st.page, get().st.detailId, get().st.detailNamed, get().st.tab], ['detail', 'srv_1', 'srv_1', 'acct']);
});

test('관심은 안 마신 술에만 — 마시면 관심과 개수에서 빠지고 마신 술로 들어온다', async () => {
  favorites = (cursor) => (cursor ? saved(2, 3) : { ...saved(1), next_cursor: 'n2' });
  const one = rec('srv_1', '관심 바틀 1', 'whisky', '826', 9), get = await open({ tab: 'acct', signedIn: true, tasted: [one] });
  await settle(60);
  await taste(get, [one]);
  assert.deepEqual([doors(), text().includes('마신 술 1개')], [['likes 0', 'wants 2', 'reviews 0', 'badges 1'], true], text());
  await press('관심 2'); await settle(40);
  assert.deepEqual([cells(), text().includes('마셔 보고 싶은 술 2개')], [['srv_2 srv_3'], true], '첫 쪽이 모두 마신 술이면 다음 쪽을 이어 받는다');
});

test('관심이 비었으면 어떻게 모으는지 말하고 탐색 탭으로 잇는다. 받지 못했으면 다시 시도할 수 있다', async () => {
  let get = await open({ tab: 'acct', signedIn: true, shelf: 'wants' });
  assert.ok(text().includes('아직 관심에 담은 술이 없어요') && text().includes('마셔 보고 싶은 술을 열고 ☆을 눌러 보세요') && !button('더 보기') && !button('다시 시도'));
  await press('바틀 둘러보기');
  assert.equal(get().st.tab, 'find');
  await unmount();

  favorites = () => null;
  get = await open({ tab: 'acct', signedIn: true, shelf: 'wants' });
  assert.ok(button('다시 시도') && !text().includes('불러오는 중') && !text().includes('아직 관심에'));
  favorites = () => saved(7);
  await press('다시 시도'); await settle();
  assert.deepEqual([cells(), !!button('다시 시도')], [['srv_7'], false]);
});

test('받지 못했으면 비었다고 하지 않는다 — 다시 시도할 수 있고, 다시 연결되면 탭을 옮길 때 관심의 개수도 받는다', async () => {
  favorites = () => null; reviews = () => new Error('offline');
  const get = await open({ tab: 'acct', signedIn: true, tasted: [], shelf: 'reviews' }), tab = async (tab) => { await go(get, { tab }); await settle(60); };
  assert.ok(!text().includes('아직 쓴 리뷰가 없어요'), text());
  reviews = () => wrote();
  await press('다시 시도'); await settle(40);
  assert.ok(text().includes('아직 쓴 리뷰가 없어요'), text());
  const count = () => asked.filter((r) => r.url.includes('filter=favorite') && !r.url.includes('limit=30')).length, before = count();
  await tab('find');
  assert.equal(count(), before + 1, '탭을 옮길 때마다 한 번');
  favorites = () => saved(1, 2);
  await tab('acct'); await settle(40);
  await press('관심 2'); await settle(40);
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

// ── 리뷰 ──
test('내 리뷰 — 개수와 함께 보고, 더 받고, 이름으로 찾는다. 누르면 그 바틀이 열린다', async () => {
  reviews = (c) => (c ? { items: [review(3, { type: 'long', body: '난로 앞에서 마신 술', analysis: { status: 'processing' } })], next_cursor: null } : { items: [review(1), review(2, { product: { ...review(2).product, is_active: false } })], next_cursor: 'n' });
  const get = await open({ tab: 'acct', signedIn: true });
  await press('리뷰 3'); await settle(40);
  assert.deepEqual([ids(), text().includes('내가 쓴 리뷰 3개')], [['r1', 'r2'], true], '개수는 처음부터 모두 센 것이다');
  assert.ok(text().includes('간단 리뷰') && text().includes('지금은 볼 수 없는 바틀') && !button('이름순으로 보기') && !text().includes('난로'));
  await press('더 보기');
  assert.ok(text().includes('난로 앞에서 마신 술') && text().includes('향미 분석 중…') && !button('더 보기'));
  await press('기록 검색');
  await type('기록 검색', '바틀3');
  assert.deepEqual(ids(), ['r3']);
  await press('취소');
  const mine = allProps((p) => p.r?.id === 'r1' && p.onOpen).at(-1);
  await act(async () => { mine.onOpen(mine.r); });
  assert.deepEqual([get().st.page, get().st.detailId], ['detail', 'p1']);

  // 상세에서 리뷰를 지우고 돌아오면 목록도 바뀐다
  const before = wrotes();
  reviews = () => wrote(2);
  await go(get, { page: null });
  await settle(900);
  assert.deepEqual([ids(), wrotes() - before], [['r2'], 1]);
});

test('리뷰가 없으면 쓰는 법을, 받지 못했으면 다시 시도를 보여 준다', async () => {
  await open({ tab: 'acct', signedIn: true, shelf: 'reviews' });
  assert.ok(text().includes('아직 쓴 리뷰가 없어요'));
  await unmount();
  reviews = () => new Error('offline');
  await open({ tab: 'acct', signedIn: true, shelf: 'reviews' });
  assert.ok(button('다시 시도') && !text().includes('아직 쓴 리뷰가 없어요'));
  reviews = () => wrote(1);
  await press('다시 시도'); await settle();
  assert.deepEqual(ids(), ['r1']);
});

// ── 좋아요 ──
const mark = (id) => { const { meta, nk } = list().flatMap((r) => r.cells).find((c) => c.id === id); return `${nk}, ${meta}`; };
const checked = () => list().flatMap((r) => r.cells).filter((c) => findProps((p) => p.accessibilityRole === 'checkbox' && p.accessibilityLabel === mark(c.id))?.accessibilityState.checked).map((c) => c.id);
const stored = (get) => db.getLikes(accountId(get().st.profile));
const hearts = () => list().flatMap((r) => r.cells).filter((c) => findProps((p) => p.accessibilityLabel === `${c.nk} 좋아요` && p.accessibilityState)?.accessibilityState.selected).map((c) => c.id);
const start = async (get) => { await go(get, { tab: 'find' }); await go(get, { tab: 'atlas', liking: true }); };

test('사진의 하트를 누르면 그 자리에서 좋아요, 다시 누르면 취소. 사진을 누르면 전처럼 상세', async () => {
  const get = await open({ shelf: 'book' });
  for (const name of ['라 사케', '다 와인', '나 위스키 12년', '다 와인']) await press(`${name} 좋아요`);
  assert.deepEqual([hearts(), get().st.page], [['d5', 'd1'], null]);
  assert.deepEqual(await stored(get), { d5: 'like', d1: 'like' });
  await press(mark('d1'));
  assert.deepEqual([get().st.page, get().st.detailId], ['detail', 'd1']);
});

test('좋아요 고르기에서는 사진 어디를 눌러도 하트다. 몇 개인지 알려 주고, 주종을 골라 보며 고른다', async () => {
  favorites = () => saved(1);
  const get = await open({ signedIn: true });
  await taste(get, TASTED); await go(get, { tab: 'find' }); asked.length = 0; await start(get); await settle(40);
  assert.ok(text().includes('마음에 든 술을 모두 눌러 주세요') && !button('기록 검색') && !button('이름순으로 보기') && !recent(), text());
  assert.deepEqual([cells(), wants(), wrotes()], [['d5 d4 d3', 'd2 d1'], 0, 0], '마신 술에서만 고르니 서버에 묻지 않는다');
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
  await start(get); await go(get, { tab: 'universe' });
  assert.equal(get().st.liking, false);
});

test('좋아요한 술만 모아 본다. 하트를 꺼도 다시 열기 전에는 그 자리에 있어, 잘못 눌렀으면 바로 되돌릴 수 있다', async () => {
  const get = await open({ tab: 'acct', likes: ['d5', 'd1', 'd2'] });
  await press('좋아요 3');
  assert.deepEqual([cells(), text().includes('좋아요한 술 3개'), !!button('위스키 2'), !!button('전체')], [['d5 d2 d1'], true, false, false]);
  await press('이름순으로 보기');
  assert.deepEqual([cells(), text().includes('좋아요한 술 3개 · 이름순')], [['d2 d1 d5'], true]);
  await press('가 위스키 좋아요');
  assert.deepEqual([cells(), hearts(), text().includes('좋아요한 술 2개')], [['d2 d1 d5'], ['d1', 'd5'], true]);
  await press('가 위스키 좋아요');
  assert.deepEqual(hearts(), ['d2', 'd1', 'd5']);
  await press('가 위스키 좋아요');
  await press('← 프로필');
  assert.deepEqual(doors(), ['likes 2', 'badges 1']);
  await press('좋아요 2');
  assert.deepEqual(cells(), ['d5 d1'], '다시 열면 빠진다');
  await press(mark('d1'));
  assert.deepEqual([get().st.page, get().st.detailId], ['detail', 'd1']);
});

test('좋아요한 술을 모두 끄고 돌아가면 0개다. 보던 술의 기록을 지우면 어떻게 모으는지 말한다', async () => {
  const get = await open({ tab: 'acct', likes: ['d3'] });
  await press('좋아요 1'); await press('다 와인 좋아요');
  assert.deepEqual([cells(), !!button('기록 검색'), doors()], [['d3'], false, ['likes 1', 'badges 1']], '밑에 깔린 첫 화면은 다시 그리지 않는다');
  await press('← 프로필');
  assert.deepEqual(doors(), ['likes 0', 'badges 1']);
  await act(async () => { get().setLike('d3', true, 'detail'); });
  await press('좋아요 1');
  await act(async () => { get().unmarkTasted('d3'); }); await settle();
  assert.ok(text().includes('아직 좋아요한 술이 없어요') && text().includes('마신 술 사진의 하트를 눌러 보세요'), text());
});

test('시음 기록을 지우면 좋아요도 지운다. 계정을 바꾸면 그 계정의 것만 보인다', async () => {
  const get = await open({ likes: ['d1', 'd2'] }), acct = accountId(get().st.profile);
  await act(async () => { get().unmarkTasted('d1'); });
  await settle();
  assert.deepEqual([get().st.likes, await db.getLikes(acct)], [{ d2: 'like' }, { d2: 'like' }]);
  await db.setLike('other', 'd3', true);
  await act(async () => { get().set({ profile: { name: 'other', joined: 1 } }); });
  await settle(40);
  assert.deepEqual(get().st.likes, { d3: 'like' });
  assert.deepEqual(await db.getLikes(acct), { d2: 'like' });
});

test('영어로도 같은 것을 읽는다', async () => {
  setLang('en');
  const get = await open({ likes: ['d1'] });
  assert.ok(text().includes('Recently tasted') && text().includes('By the numbers') && button(`d5, ${latest()[0].meta}`), text());
  await press('See all');
  assert.ok(button('← Log') && text().includes('Tasted 5 bottles · 3 countries') && button('All'), text());
  await press('← Log');
  await go(get, { tab: 'acct' });
  assert.ok(button('Liked 1') && button('Badges 1') && text().includes('5 bottles · 3 countries'), text());
  await press('Badges 1');
  assert.ok(button('← Profile') && text().includes('1 of 7 earned'), text());
});
