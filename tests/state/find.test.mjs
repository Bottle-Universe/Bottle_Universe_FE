// 탐색 탭 — 추천의 두 묶음과 입문 목록, 길잡이가 권한 이번 주의 술, 17만 종에서 이름으로 찾기, 상세에서 추천에서 빼기. 길잡이가 오가는 장면은 buddy-list.test.mjs. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { loginBody, mockFetch, reply } from '../auth/helpers.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';
import { names } from '../auth/stubs/name-files.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';

const { button, findProps, mount, press, settle, text, type, unmount } = await import('./mount.mjs');
const { default: FindScreen } = await import('../../src/screens/FindScreen.tsx');
const { default: DetailScreen } = await import('../../src/screens/DetailScreen.tsx?flags=pub0,desc0');
const { default: TabBar } = await import('../../src/components/TabBar.tsx');
const { ListBuddy } = await import('../../src/components/buddy/ListBuddy.tsx');
const { BU } = await import('../../src/data/bottles.ts');
const { basicSections, pickSections, weekRows } = await import('../../src/data/bottleGuide.ts');
const { db, accountId } = await import('../../src/data/db.ts');
const { displayName } = await import('../../src/data/names.ts');
const { sameIn, scoredOf } = await import('../../src/data/scores.ts');
const { weekPicks } = await import('../../src/data/quests.ts');
const { useBU } = await import('../../src/state/store.tsx');
const { backStep } = await import('../../src/state/useHardwareBack.ts');
const { clearSession, setSession } = await import('../../src/auth/session.ts');
const { clearEvents, readEvents } = await import('../../src/analytics/events.ts');
const { josa, setLang } = await import('../../src/i18n/index.ts');

const NEW = { hidden: new Set(), tasted: [] }, PICKS = ['sweet', 'fruity', 'floral_herbal'], FIELD = '17만 종에서 이름으로 찾기';
const product = (i, over = {}) => ({ id: `srv_${i}`, name: `Bottle ${i}`, name_ko: `바틀 ${i}`, name_en: `Bottle ${i}`, brand: '', category: '위스키', country: '영국', region: '', abv: 43, image_url: `https://x/${i}.jpg`, is_active: true, ...over });
function serve(over) {
  return mockFetch(async (req) => {
    const out = over?.(req);
    if (out) return out;
    if (req.path === '/v1/auth/me') return reply(200, loginBody().user);
    if (req.path.startsWith('/v1/users/me/')) return reply(200, { items: [], results: [], next_cursor: null });
    return reply(404, { error: { code: 'not_found' } });
  });
}
// App.tsx 처럼 — 탐색 탭과 그 위의 상세, 탭 바, 머리에 앉은 길잡이
const Find = () => (useBU().st.tab === 'find' ? React.createElement(FindScreen) : null);
const Detail = () => (useBU().st.page === 'detail' ? React.createElement(DetailScreen) : null);
async function open({ signedIn = false, tasted = [], tastes = [] } = {}) {
  if (signedIn) await setSession(loginBody());
  const get = await mount(Find, Detail, TabBar, ListBuddy);
  await settle(40);
  await act(async () => { BU.resetTasted(tasted); if (tastes.length) get().setTastes(tastes); get().set((s) => ({ introOn: false, tab: 'find', dataVersion: s.dataVersion + 1 })); });
  await settle();
  return get;
}
const list = () => findProps((p) => p.data && p.onScroll).data;
const shown = () => list().filter((x) => x.group?.rows.length).map((x) => x.group.rows.map((r) => r.drink.id)); // 추천 — 묶음마다 보이는 술
const ids = () => list().flatMap((x) => x.group?.rows ?? (x.row ? [x.row] : [])).map((r) => r.drink.id);
const titles = () => list().flatMap((x) => (x.group ?? x.head)?.title ?? []);
const back = (get) => act(async () => { assert.equal(backStep(get().st, get().set, () => {}), true); });
const row = (section) => section.rows.map((r) => r.drink.id);
const tracked = async (...kinds) => (await readEvents()).filter((e) => e.t === 'reco' && kinds.includes(e.kind));
const rec = (id, over = {}) => ({ id, iso: '826', cat: 'whisky', cl: 'sherry', abv: 43, n: id, at: 1, ...over });
const lagavulin = rec('whisky_wp_0293', { n: 'Lagavulin 16 year old', cl: 'peat' });

beforeEach(async () => { setLang('ko'); await clearSession(); secure.__reset(); asyncStore.__reset(); await clearEvents(); serve(); names.released = 0; });
afterEach(async () => { await unmount(); BU.resetTasted([]); setLang('en'); });

test('추천 — 내 취향 맞춤 추천과 좋아하는 맛으로 찾은 술을 위아래 두 묶음으로. 세 병씩 보여 주고 나머지는 그 자리에서 펼친다', async () => {
  const get = await open({ tasted: [lagavulin], tastes: PICKS }), want = pickSections(PICKS, { hidden: new Set(), tasted: [lagavulin] });
  assert.deepEqual(titles(), ['내 취향 맞춤 추천', '좋아하는 맛으로 찾은 술']);
  assert.deepEqual(shown(), want.map((x) => row(x).slice(0, 3)));
  assert.ok(text().includes('드신 술과 고르신 맛을 보고\n골라 봤어요!') && button('맛 바꾸기') && !button('맛 고르기'));
  assert.ok(text().includes('좋아요를 누르면 그 술을 기반으로 추천해요') && text().includes('고른 맛 · 단맛, 과일향, 꽃·허브'), '무엇으로 골랐는지 제목 아래에');
  assert.ok(!text().includes('과제') && !button('관심'), '이번 주 과제 카드는 없고, 관심은 도감에 있다');
  assert.ok(text().includes('라가불린 16년') && /처럼 .*스모키/.test(text()), '무엇이 닮았는지 적는다');
  await press('좋아하는 맛으로 찾은 술 7개 더 보기');
  assert.deepEqual(shown(), [row(want[0]).slice(0, 3), row(want[1])], '누른 묶음만 펼친다');
  assert.ok(!button('좋아하는 맛으로 찾은 술 7개 더 보기'), '다 펼치면 버튼은 사라진다');
  await press('입문'); await press('추천');
  assert.deepEqual(shown()[1], row(want[1]), '다른 목록을 보고 와도 펼친 그대로');
  await press('맛 바꾸기');
  assert.deepEqual([get().st.welcome, get().st.tab], ['taste', 'find'], '고르고 나면 이 탭으로 돌아온다');
});

test('한쪽만 알면 그 묶음을 다 펼쳐 둔다. 드신 술만 알면 그 아래에서 맛을 묻고, 아무것도 모르면 길잡이가 묻는다', async () => {
  const get = await open({ tastes: PICKS });
  assert.deepEqual([titles(), shown()], [['좋아하는 맛으로 찾은 술'], pickSections(PICKS, NEW).map(row)]);
  assert.ok(text().includes('단맛, 과일향, 꽃·허브에\n어울리는 바틀이에요!') && !text().includes('더 보기'));

  const know = (tasted, tastes) => act(async () => { BU.resetTasted(tasted); get().setTastes(tastes); get().set((s) => ({ dataVersion: s.dataVersion + 1 })); });
  await know([lagavulin], []);
  assert.deepEqual(titles(), ['내 취향 맞춤 추천', '좋아하는 맛도 알려 주세요']);
  assert.ok(text().includes('드신 술과 비슷한 술을\n골라 봤어요!') && button('맛 고르기') && !button('맛 세 가지 고르기') && !button('맛 바꾸기'));
  assert.equal(shown()[0].length, 3);

  for (const tasted of [[], [rec('w0', { n: 'Mystery Spirit' })]]) { // 기록이 있어도 앱이 모르는 술이면 비슷하다고 말하지 않는다
    await know(tasted, []);
    assert.deepEqual([titles(), shown()], [['이런 술은 어때요?'], pickSections([], NEW).map(row)]);
    assert.ok(text().includes('좋아하는 맛을 알려 주면\n바틀을 골라 드릴게요') && button('맛 세 가지 고르기') && !button('맛 고르기') && !text().includes('더 보기'));
  }
  await press('맛 세 가지 고르기');
  assert.equal(get().st.welcome, 'taste');
});

test('보여 준 추천은 한 번만, 어느 묶음인지와 함께 적는다. 접혀 있던 술은 펼쳤을 때', async () => {
  const get = await open({ tasted: [lagavulin], tastes: PICKS });
  const told = async () => (await tracked('impression')).map((e) => [e.by, e.id]), seen = () => shown().flatMap((list, i) => list.map((id) => [['drunk', 'taste'][i], id]));
  await settle();
  assert.deepEqual([(await told()).length, await told()], [6, seen()]);
  await act(async () => { get().set((s) => ({ dataVersion: s.dataVersion + 1 })); });
  assert.equal((await told()).length, 6, '다시 그려도 한 번만');
  await press('좋아하는 맛으로 찾은 술 7개 더 보기');
  await settle();
  assert.equal((await told()).length, 13);
  assert.deepEqual(new Set((await told()).map(String)), new Set(seen().map(String)));

  const [[near], [taste]] = shown(), tap = (id) => act(async () => { const p = findProps((x) => x.onOpen && x.row?.drink.id === id); p.onOpen(p.row.drink); });
  await tap(near);
  assert.deepEqual([get().st.page, get().st.detailId, get().st.detailNamed, get().st.backTo], ['detail', near, near, null]);
  await back(get);
  await tap(taste);
  await back(get);
  await press('입문');
  const first = ids()[0];
  await tap(first);
  await back(get);
  const { key, cl, cat } = weekPicks()[0], [suggested] = weekRows({ cl, cat }, PICKS, { hidden: new Set(), tasted: [lagavulin] });
  await press('추천');
  await act(async () => { get().set({ finding: key }); });
  await tap(suggested.drink.id);
  await settle();
  assert.deepEqual((await tracked('tap', 'list_tap', 'list_tab', 'list_more')).map((e) => [e.kind, e.id ?? null, e.by ?? e.view]), [
    ['list_more', null, 'taste'], ['tap', near, 'drunk'], ['tap', taste, 'taste'], ['list_tab', null, 'basic'], ['list_tap', first, 'basic'], ['list_tab', null, 'pick'], ['tap', suggested.drink.id, 'week'],
  ]);
});

test('하늘의 길잡이가 권한 이번 주의 술 — 그 향미나 주종의 바틀만 보여 주고, 뒤로 가거나 전체 추천을 누르면 추천으로', async () => {
  const get = await open();
  for (const pick of weekPicks()) {
    const suggest = () => act(async () => { get().set({ finding: pick.key }); });
    await suggest();
    assert.deepEqual([titles(), shown()], [[`${pick.name} 추천`], [weekRows(pick, [], NEW).map((r) => r.drink.id)]], pick.name);
    assert.ok(text().includes(`${pick.name}${josa(pick.name, '이라면', '라면')}\n이런 바틀이 있어요!`), pick.name);
    await press('전체 추천');
    assert.deepEqual([get().st.finding, titles()], [null, ['이런 술은 어때요?']]);
    await suggest();
    await back(get);
    assert.deepEqual([get().st.finding, get().st.tab], [null, 'find']);
    await suggest();
    await press('입문');
    assert.deepEqual([get().st.finding, titles()], [null, ['맥주', '와인', '사케', '위스키']], '다른 목록으로 가면 접는다');
    await press('추천');
  }
});

test('이름으로 찾기 — 목록은 자리를 지킨 채 물러나고, 치면 17만 종에서 찾는다. 닫으면 보던 목록으로', async () => {
  const get = await open();
  await press('입문');
  await press(FIELD);
  assert.equal(get().st.finding, 'name');
  assert.ok(text().includes('한글 이름이나 라벨에 적힌 이름을 입력하세요.'));
  const found = () => findProps((p) => p.data && p.keyboardDismissMode === 'on-drag').data;
  await settle(150);
  await type('이름으로 찾기', '글렌피딕 12');
  assert.equal(found().length, 0, '치는 동안에는 기다린다');
  await settle(200);
  assert.ok(found().length && displayName(found()[0].names).startsWith('글렌피딕 12'), `${found().slice(0, 3).map((d) => displayName(d.names))}`);
  const [first] = found();
  await act(async () => { findProps((p) => p.d?.id === first.id && p.onOpen).onOpen(first); });
  assert.deepEqual([get().st.page, get().st.detailId, get().st.detailNamed], ['detail', first.id, first.id]);
  assert.equal(get().st.detailBottle.nk, first.names.nk, '서버에 없어도 이름을 보여 준다');
  await back(get);
  assert.deepEqual([get().st.finding, found()[0].id], ['name', first.id], '상세에서 돌아오면 찾던 그대로');

  await type('이름으로 찾기', '참이슬');
  await settle(200);
  assert.ok(text().includes('그 이름의 바틀이 없어요.\n라벨에 적힌 이름으로 찾거나 스캔해 보세요.'));
  await back(get);
  assert.deepEqual([get().st.finding, get().st.tab, titles()[0]], [null, 'find', '맥주']);
  assert.ok(!text().includes('취소') && names.released === 1, '닫으면 이름 파일을 놓아준다');
  assert.deepEqual((await tracked('list_tap')).map((e) => [e.id, e.view]), [[first.id, 'name']]);
});

test('마셔 본 술은 앞에 두고 표시한다. 이름 파일을 읽지 못하면 다시 시도할 수 있다', async () => {
  const load = names.load;
  names.load = async () => { throw new Error('x'); };
  try {
    const get = await open({ tasted: [rec('whisky_wp_0219', { nk: '글렌피딕 18년' })] });
    await press(FIELD);
    await settle(150);
    assert.ok(text().includes('이름 목록을 열지 못했어요.'));
    const row = (key, id, n, nk) => [key, id, '826', 'whisky/light', '40', n, nk, n].join('\t') + '\n';
    names.load = async () => [row('글렌a', 'x1', 'Glen A', '글렌 A') + row('글렌bb', 'whisky_wp_0219', 'Glen BB', '글렌 BB'), ''];
    await press('다시 시도');
    await type('이름으로 찾기', '글렌');
    await settle(200);
    const at = (s) => text().indexOf(s);
    assert.ok(at('글렌 BB') > 0 && at('글렌 BB') < at('글렌 A') && text().includes('✦ 마셔 봤어요'), text().slice(-200));
    await press('취소');
    assert.equal(get().st.finding, null);
  } finally { names.load = load; }
});

test('탭을 다시 누르면 열어 둔 이름 찾기나 이번 주의 술을 닫고 처음 모습으로', async () => {
  const get = await open();
  for (const finding of ['name', 'category']) {
    await act(async () => { get().set({ finding }); });
    await press('탐색');
    assert.deepEqual([get().st.tab, get().st.finding], ['find', null], finding);
  }
  await act(async () => { get().set({ tab: 'atlas', finding: null }); });
  await act(async () => { get().set({ tab: 'find', finding: 'name' }); }); // 스캔 화면의 '이름 검색'
  assert.ok(findProps((p) => p.onChangeText && p.accessibilityLabel === '이름으로 찾기'), '다른 탭에서 바로 연다');
});

test('상세의 ⋯ 메뉴에서 추천에서 빼면 바로 닫히고 목록에서 사라진다. 이름으로 찾아가 다시 추천받을 수 있다', async () => {
  const get = await open({ tastes: PICKS }), [first] = ids(), many = ids().length;
  const { drink } = findProps((p) => p.row?.drink.id === first && p.onOpen).row;
  const go = () => act(async () => { get().set({ page: 'detail', detailId: drink.id, detailNamed: drink.id, detailBottle: { id: drink.id, ...drink.names, cat: drink.cat, cl: drink.cl, abv: drink.abv, rg: null, iso: drink.iso ?? '' }, backTo: null }); });
  await go(); await settle();
  await press('더 보기'); // ⋯
  await press('추천에서 빼기');
  await settle();
  assert.deepEqual([get().st.page, ids().includes(first), ids().length], [null, false, many], '빈자리는 다른 술로 채운다');
  assert.deepEqual(await db.getRecoFeedback(accountId(get().st.profile)), { [first]: 'dislike' });
  assert.deepEqual((await tracked('dislike')).map((e) => e.id), [first]);

  await go(); await settle();
  await press('더 보기');
  await press('다시 추천받기');
  await settle();
  assert.equal(get().st.page, 'detail');
  await back(get); await settle();
  assert.equal(ids()[0], first);
});

test('탭을 다시 열면 뺀 술을 읽기 전부터 빠져 있다. 다른 계정으로 바꾸면 앞 계정이 뺀 술은 그대로 나온다', async () => {
  const get = await open({ tastes: PICKS }), first = ids()[0], read = db.getRecoFeedback, go = (tab) => act(async () => { get().set({ tab }); });
  await db.setRecoFeedback(accountId(get().st.profile), { [first]: 'dislike' });
  await go('atlas'); await go('find'); await settle();
  assert.ok(!ids().includes(first));
  db.getRecoFeedback = () => new Promise(() => {}); // 아직 읽는 중
  try {
    await go('atlas'); await go('find');
    assert.ok(!ids().includes(first));
    await unmount(); await open({ signedIn: true, tastes: PICKS });
    assert.equal(ids()[0], first);
  } finally { db.getRecoFeedback = read; }
});

test('추천에서 빼면 점수표에 다른 id 로 든 같은 술도 함께 빠지고, 되돌리면 함께 돌아온다. 그 술만 고쳐 적어 다른 답은 그대로다', async () => {
  const seen = { id: 'wine_031782', cat: 'wine', cl: 'white', abv: 13, n: 'Cloudy Bay 2016 Sauvignon Blanc (Marlborough)', nk: '클라우디 베이 소비뇽 블랑 2016', ne: 'Cloudy Bay Sauvignon Blanc 2016', iso: '554' }, twin = sameIn(seen);
  assert.ok(!scoredOf(seen.id) && twin && twin.id !== seen.id, '빈티지만 다른 술이 표에 있다');
  const get = await open(), acct = accountId(get().st.profile), saved = () => db.getRecoFeedback(acct);
  const menu = async (item) => {
    await act(async () => { get().set({ page: 'detail', detailId: seen.id, detailNamed: seen.id, detailBottle: { ...seen, rg: null }, backTo: null }); }); await settle();
    await press('더 보기'); await press(item); await settle();
  };
  await db.setRecoFeedback(acct, { other: 'dislike' });
  await menu('추천에서 빼기');
  assert.deepEqual(await saved(), { other: 'dislike', [seen.id]: 'dislike', [twin.id]: 'dislike' });
  await db.setHidden(acct, ['later'], true); // 그새 다른 곳에서 뺀 술
  await menu('다시 추천받기');
  assert.deepEqual(await saved(), { other: 'dislike', later: 'dislike' });
});

test('좋아요를 누르면 추천이 바로 바뀐다 — 좋아요한 술과 비슷한 술로. 여러 개는 도감에서 고른다', async () => {
  const heineken = rec('beer_1185', { n: 'Heineken Lager Beer', nk: '하이네켄', cat: 'beer', cl: 'lager', abv: 5, at: 9 }), get = await open({ tasted: [lagavulin, heineken] });
  const why = () => findProps((p) => p.data && p.onScroll).data[0].group.rows.map((r) => r.why.find((w) => w.drank).drank);
  assert.deepEqual(why().slice(0, 2), ['하이네켄', '라가불린 16년']);
  await act(async () => { get().setLike(lagavulin.id, true, 'atlas'); });
  assert.ok(why().every((x) => x === '라가불린 16년') && text().includes('좋아요를 누른 술을 기반으로 추천해요'));
  await press('좋아요 고르기');
  assert.deepEqual([get().st.tab, get().st.liking, !!button('탐색')], ['atlas', true, false], '고르는 동안에는 탭 바가 없다');
});

test('로그인하면 내 리뷰를 받아, 좋아요한 술을 내가 매긴 점수로 본다', async () => {
  serve((req) => (req.path === '/v1/users/me/reviews' ? reply(200, { items: [{ id: 'r1', product_id: lagavulin.id, type: 'short', scores: { peat_smoky: 0, fruity: 9, floral_herbal: 8, sweet: 8 } }], next_cursor: null }) : null));
  const smoky = () => shown()[0].filter((id) => scoredOf(id).v[14] >= 3.5).length;
  const see = async (signedIn) => { const get = await open({ signedIn, tasted: [lagavulin] }); await settle(60); await act(async () => { BU.resetTasted([lagavulin]); get().set((s) => ({ dataVersion: s.dataVersion + 1 })); }); };
  await see(false);
  assert.equal(smoky(), 3);
  await unmount();
  await see(true);
  assert.equal(smoky(), 0, '스모키하지 않고 과일향이 난다고 적었다');
});

test('상세의 같은 자리에 안 마신 술은 ☆ 관심, 마신 술은 ♡ 좋아요. 마신 술은 관심을 묻지도 않는다', async () => {
  const one = rec('srv_1', { n: 'Bottle 1' }), get = await open({ signedIn: true, tasted: [one] }), asked = [];
  await settle(60);
  await act(async () => { BU.resetTasted([one]); get().set((s) => ({ dataVersion: s.dataVersion + 1 })); });
  serve((req) => {
    const id = /^\/v1\/users\/me\/products\/(srv_\d)$/.exec(req.path)?.[1];
    if (id) { asked.push(id); return reply(200, { product_id: id, is_favorite: true, tasted: false, tasted_at: null }); }
    const p = /^\/v1\/products\/srv_(\d)$/.exec(req.path)?.[1];
    return p ? reply(200, product(Number(p))) : null;
  });
  const look = async (id) => { await act(async () => { get().set({ page: 'detail', detailId: id, detailNamed: id, detailBottle: { id, n: id, cat: 'whisky', cl: 'sherry', abv: 43, rg: null, iso: '826' }, backTo: null }); }); await settle(60); };
  await look('srv_2');
  assert.ok(button('저장됨 — 누르면 해제') && !button('좋아요'), '안 마신 술은 관심');
  await look('srv_1');
  assert.ok(!button('저장됨 — 누르면 해제') && !button('저장') && button('좋아요'), '마신 술은 좋아요');
  assert.deepEqual(asked, ['srv_2']);
});

test('마신 술의 상세에서 하트를 누르면 좋아요, 다시 누르면 취소. 마시지 않은 술에는 없다', async () => {
  const get = await open({ tasted: [lagavulin] }), on = () => findProps((p) => p.accessibilityLabel === '좋아요' && p.accessibilityState)?.accessibilityState.selected;
  const go = (id) => act(async () => { get().set({ page: 'detail', detailId: id, detailNamed: id }); });
  await go(lagavulin.id); await settle();
  assert.equal(on(), false);
  await press('좋아요');
  assert.deepEqual([on(), get().st.likes], [true, { [lagavulin.id]: 'like' }]);
  await press('좋아요');
  assert.deepEqual([on(), get().st.likes], [false, {}]);
  assert.deepEqual((await readEvents()).filter((e) => e.t === 'like').map((e) => [e.on, e.from]), [[true, 'detail'], [false, 'detail']]);
  await go('whisky_wp_0329'); await settle();
  assert.ok(!button('좋아요') && button('로그인하고 기록하기'), text().slice(0, 200));
});

test('영어 화면에서도 같은 목록과 말이 나온다', async () => {
  const get = await open({ tasted: [lagavulin], tastes: PICKS });
  await act(async () => { setLang('en'); });
  await settle();
  assert.ok(text().includes('Picked from your bottles\nand the flavors you like!') && button('Change flavors') && button('Search 170,000 bottles'));
  assert.deepEqual([titles(), shown().map((x) => x.length)], [['Picked for your taste', 'Found by flavor'], [3, 3]]);
  await press('7 more, Found by flavor');
  assert.deepEqual(shown().map((x) => x.length), [3, 10]);
  for (const name of ['For you', 'Beginner']) assert.ok(button(name), name);
  await press('Beginner');
  assert.deepEqual([titles(), ids()], [['Beer', 'Wine', 'Sake', 'Whisky'], basicSections({ hidden: new Set(), tasted: [lagavulin] }).flatMap(row)]);
  assert.equal(get().st.tab, 'find');
});
