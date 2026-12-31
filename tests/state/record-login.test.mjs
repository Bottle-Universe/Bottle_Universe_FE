// 시음 기록은 로그인해야 남길 수 있다 — 기록 버튼은 로그인 화면을 열고, 로그인하면 보던 화면으로 돌아와 기록한다. 예전 버전에서 로그인하지 않고 남긴 기록은 그대로 보인다.
// 실행: npm run test:state
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement } from 'react';
import { gate, loginBody, mockFetch, reply } from '../auth/helpers.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import { server } from '../auth/stubs/collection-records.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';

const { button, mount, press, settle, text, unmount } = await import('./mount.mjs');
const { default: DetailScreen } = await import('../../src/screens/DetailScreen.tsx?flags=pub0,desc0');
const { default: UniverseScreen } = await import('../../src/screens/UniverseScreen.tsx?flags=pub0,desc0');
const { default: SettingsScreen } = await import('../../src/screens/SettingsScreen.tsx'); // 스토어에 올리는 값(features.ts) 그대로
const { default: SettingsWithDemo } = await import('../../src/screens/SettingsScreen.tsx?flags=demo1');
const { default: ScanResult } = await import('../../src/screens/ScanResult.tsx');
const { default: AuthScreen } = await import('../../src/screens/AuthScreen.tsx');
const { SkyBuddy } = await import('../../src/components/buddy/SkyBuddy.tsx');
const { linesFor, shake } = await import('../../src/components/buddy/lines.ts');
const { meet } = await import('../../src/components/buddy/place.ts');
const { useBU } = await import('../../src/state/store.tsx');
const { clearEvents, readEvents } = await import('../../src/analytics/events.ts');
const { clearSession, setSession } = await import('../../src/auth/session.ts');
const { clearKept } = await import('../../src/catalog/kept.ts');
const { forgetGuides } = await import('../../src/data/guides.ts');
const { BU } = await import('../../src/data/bottles.ts');
const { db } = await import('../../src/data/db.ts');
const { bus } = await import('../../src/lib/events.ts');
const { setLang } = await import('../../src/i18n/index.ts');

const user = { id: 'user-1', email: 'a@b.com', nickname: '밤산책' };
const REC = { id: 'whisky_1260', iso: '826', cat: 'whisky', cl: 'light', abv: 40, n: 'Glenfiddich 12 year old', at: 1 };
const LABEL = { brand: '없는 양조장', name: '첫 배치', category: '위스키', country: null, abv: null, confidence: 0.9, box: null };
const LOGIN = '로그인하고 기록하기';
// 기록할 수 없는 사람들. 마지막은 새 폰으로 옮겨 계정 정보만 남고 로그인은 풀린 경우다
const OUTSIDERS = { '첫 화면으로 들어온 게스트': null, '이름이 저장된 게스트': { name: 'Explorer 1234', joined: 1 }, '로그인이 풀린 계정': { name: user.nickname, sub: user.id, joined: 1 } };

let calls;
const serve = (over = {}) => (calls = mockFetch(async (req) => {
  if (over[req.path]) return over[req.path](req);
  if (req.path === '/v1/auth/email/login') return reply(200, loginBody({ user }));
  if (req.path === '/v1/auth/me') return reply(200, user);
  if (req.path.startsWith('/v1/products/')) return reply(404, { error: { code: 'not_found' } });
  return reply(200, { items: [], results: [], next_cursor: null });
}));
async function logIn(get) {
  await act(async () => { get().set({ authEmail: user.email, authPassword: 'Password123!' }); });
  await act(async () => { await get().emailLogin(); });
  await settle();
}
// 앱(App.tsx)처럼 그 화면일 때만 띄운다
const when = (ok, Screen) => () => (ok(useBU().st) ? createElement(Screen) : null);
const AuthPage = when((st) => st.page === 'auth', AuthScreen), DetailPage = when((st) => st.page === 'detail', DetailScreen), Result = when((st) => st.scanResultOn, ScanResult);
const openDetail = (get, over) => act(async () => { get().set({ page: 'detail', detailId: REC.id, detailBottle: REC, detailNamed: REC.id, ...over }); });
const showResult = (get, ...candidates) => act(async () => { get().set({ page: null, tab: 'scan', photo: 'file:///cache/a.jpg', scanResultOn: true, scanResult: { candidates, source: 'vlm', extract: LABEL } }); });
const ids = (list) => list.map((r) => r.id);

beforeEach(async () => {
  setLang('ko');
  await clearSession(); secure.__reset(); asyncStore.__reset(); await clearEvents(); await clearKept();
  BU.resetTasted([]); forgetGuides(); server.record = async () => null; serve();
});
afterEach(async () => { await unmount(); BU.resetTasted([]); });

for (const [who, profile] of Object.entries(OUTSIDERS)) {
  test(`상세: 기록하려 하면 로그인 화면이 열리고, 로그인하면 보던 상세로 돌아와 기록할 수 있다 — ${who}`, async () => {
    if (profile) await db.setProfile(profile);
    const get = await mount(DetailPage, AuthPage);
    await openDetail(get, { backTo: 'scans' });
    assert.equal(button('내 우주에 기록하기'), null);
    await press(LOGIN);
    assert.deepEqual([get().st.page, BU.drunk.size], ['auth', 0]);
    await logIn(get);
    assert.deepEqual([get().st.page, get().st.detailId, get().st.backTo], ['detail', REC.id, 'scans']);
    assert.equal(BU.drunk.size, 0, '로그인했다고 저절로 기록하지 않는다');

    await press('내 우주에 기록하기');
    assert.deepEqual([get().st.page, get().st.tab, get().st.birth], [null, 'universe', { id: REC.id, first: true, guide: undefined }]);
    assert.deepEqual([ids(BU.tastedList()), ids(await db.getTasted(user.id))], [[REC.id], [REC.id]]);
    assert.ok(calls.some((c) => c.method === 'PUT' && c.path === `/v1/users/me/products/${REC.id}/tasted`));
  });

  test(`어떤 길로도 기록이 남지 않는다 — ${who}`, async () => {
    if (profile) await db.setProfile(profile);
    const get = await mount(Result);
    for (const [way, record] of Object.entries({ '바로 기록': () => get().registerTasting(REC), '스캔한 후보': () => get().pickCandidate(REC), '읽은 라벨 그대로': () => get().registerManual() })) {
      await showResult(get, REC);
      await act(async () => { record(); });
      const { page, tab, scanResultOn, birth, hasScan, photo } = get().st;
      assert.deepEqual({ page, tab, scanResultOn, birth, hasScan, photo }, { page: 'auth', tab: 'scan', scanResultOn: false, birth: null, hasScan: false, photo: 'file:///cache/a.jpg' }, way);
    }
    await act(async () => { get().set({ page: null }); });
    await act(async () => { get().markTasted(REC); });
    await settle();
    assert.equal(get().st.page, null);
    assert.equal(BU.drunk.size, 0);
    assert.deepEqual([...asyncStore.store.keys()].filter((k) => k.startsWith('bu:tasted')), []);
    assert.deepEqual((await readEvents()).filter((e) => e.t === 'register'), []);
    assert.ok(!calls.some((c) => c.path.startsWith('/v1/users/me/')));
  });
}

test('비슷한 바틀에서 기록하면 나라와 도수까지 적는다 — 상품 정보를 받는 중에 눌렀으면 받은 다음에, 받지 못했으면 아는 만큼만', async () => {
  const PRODUCT = { id: 'w_new', name: 'New Make', category: '위스키', variety: '버번', style: 'Bourbon', abv: 46, origin: { country: '영국', iso: '826', region: 'Islay' }, is_active: true };
  for (const [when, ok] of [['받은 뒤', true], ['받는 중', true], ['받는 중', false]]) {
    const late = gate();
    serve({ '/v1/products/w_new': async () => { await late.promise; return ok ? reply(200, PRODUCT) : reply(500, {}); } });
    await setSession(loginBody({ user }));
    await db.setProfile({ name: user.nickname, sub: user.id, joined: 1 });
    const get = await mount(DetailPage);
    await act(async () => { get().openProduct({ id: 'w_new', name: 'New Make', names: { n: 'New Make', nk: null, ne: null }, category: '위스키', country: '', region: '', abv: null }); });
    if (when === '받은 뒤') { late.open(); await settle(); }
    await press('내 우주에 기록하기');
    if (when === '받는 중') {
      assert.deepEqual([get().st.page, BU.drunk.size], ['detail', 0], '받기를 기다린다');
      late.open(); await settle();
    }
    const { iso, abv, rg, cat, n } = BU.getTasted('w_new');
    assert.deepEqual([get().st.tab, get().st.birth?.id, iso, abv, rg ?? null, cat, n], ['universe', 'w_new', ok ? '826' : '', ok ? 46 : 0, ok ? 'Islay' : null, 'whisky', 'New Make'], `${when} ${ok}`);
    await unmount(); BU.resetTasted([]); asyncStore.__reset(); await clearKept();
  }
});

test('스캔 결과: 후보가 하나든 여럿이든 로그인하고 기록한다고 적는다', async () => {
  const get = await mount(Result), OTHER = { ...REC, id: 'whisky_x', n: 'Glenfarclas 15' };
  await showResult(get, REC, OTHER);
  assert.ok(text().includes('Glenfarclas 15') && text().includes(LOGIN));
  await showResult(get, REC);
  assert.equal(button('내 우주에 기록하기'), null);
  setLang('en');
  await showResult(get, REC);
  assert.ok(button('Log in to add'));
  setLang('ko');
  await showResult(get, REC);
  await press(LOGIN);
  assert.deepEqual([get().st.scanResultOn, get().st.page], [false, 'auth']);

  await logIn(get);
  await showResult(get, REC, OTHER);
  assert.ok(text().includes('기록하기') && !text().includes(LOGIN));
  await showResult(get, REC);
  assert.ok(button('내 우주에 기록하기'));
});

test('우주의 카드: 찾아서 연 바틀을 기록하려 하면 로그인하고 같은 카드로 돌아온다', async () => {
  const id = BU.list[0].id, get = await mount(UniverseScreen, AuthPage);
  await act(async () => { get().set({ introOn: false, sel: id }); });
  await settle();
  assert.equal(button('시음 기록하기'), null);
  await press(LOGIN);
  assert.deepEqual([get().st.page, BU.drunk.size], ['auth', 0]);
  await logIn(get);
  assert.deepEqual([get().st.page, get().st.tab, get().st.sel], [null, 'universe', id]);
  await press('시음 기록하기');
  assert.deepEqual(ids(BU.tastedList()), [id]);
});

test('추천 카드: 로그인 화면만 열고, 그냥 돌아와도 버튼을 다시 누를 수 있다', async () => {
  serve({ [`/v1/products/${REC.id}/recommendations`]: () => reply(200, { status: 'ok', base: {}, items: [{
    product: { id: 'w_1', name: 'Beta', brand: '', category: '위스키', country: '', region: '', abv: 43, image_url: 'https://x/1.jpg' }, similarity: 0.93, common_axes: 12, cross_category: false, reasons: [] }] }) });
  let asked = 0;
  server.record = async () => { asked++; return { ...REC, id: 'w_1', n: 'Beta' }; };
  await db.setTasted('ghost', [REC]);
  const get = await mount(UniverseScreen, AuthPage);
  await act(async () => { get().set({ introOn: false, sel: REC.id }); });
  await settle(60);
  await act(async () => { bus.emit('guide-select', { id: 'w_1' }); });
  await settle(40);
  assert.ok(text().includes('Beta') && !button('마셔봤어요'));
  for (let i = 0; i < 2; i++) {
    await press(LOGIN);
    assert.equal(get().st.page, 'auth');
    await press('게스트로 둘러보기');
    assert.equal(get().st.page, null);
  }
  assert.deepEqual([asked, ids(BU.tastedList())], [0, [REC.id]]);
  assert.deepEqual((await readEvents()).filter((e) => e.kind === 'guide_tasted'), []);
});

test('설정: 스토어에 올리는 앱에는 데모·관리 도구가 없다. 로그인해도 마찬가지다', async () => {
  const get = await mount(SettingsScreen);
  for (const member of [false, true]) {
    if (member) await logIn(get);
    assert.ok(text().includes('개인정보처리방침') && text().includes(member ? '로그아웃' : '로그인'), text());
    for (const hidden of ['데모', '관리 도구', '인사이트 콘솔', 'PPT']) assert.ok(!text().includes(hidden), hidden);
  }
});

test('설정: 발표하려고 데모 도구를 켜도 시연용 시음 기록은 로그인한 사람에게만 보인다', async () => {
  const DEMO = '데모 시음 기록 불러오기', get = await mount(SettingsWithDemo);
  assert.ok(text().includes('인사이트 콘솔') && !text().includes(DEMO));
  await logIn(get);
  assert.ok(text().includes('인사이트 콘솔') && text().includes(DEMO));
});

test('예전에 로그인하지 않고 남긴 기록은 그대로 보고 지울 수 있다. 지우면 다시 남기려면 로그인해야 한다', async () => {
  await db.setTasted('ghost', [REC]);
  const get = await mount(DetailPage, Result, AuthPage);
  await openDetail(get);
  assert.ok(text().includes('시음') && !button(LOGIN));
  await showResult(get, REC);
  await press('내 우주에서 보기');
  assert.deepEqual([get().st.page, get().st.tab, get().st.sel, get().st.birth], [null, 'universe', REC.id, null]);

  await act(async () => { get().unmarkTasted(REC.id); });
  await settle();
  assert.deepEqual([BU.drunk.size, await db.getTasted('ghost')], [0, []]);
  await openDetail(get);
  assert.ok(button(LOGIN));
});

test('예전 버전에서 로그아웃한 직후와 앱을 다시 켠 뒤에 따로 적힌 게스트 기록이 함께 보인다. 하나를 지우면 나머지는 한 자리로 모인다', async () => {
  const at = (id) => ({ ...REC, id }), put = (who, ...list) => asyncStore.store.set(`bu:tasted:${who}`, JSON.stringify(list));
  put('ghost', at('a'), at('both')); put('anon', at('both'), at('b')); put(user.id, at('mine'));
  const get = await mount();
  assert.deepEqual(ids(BU.tastedList()), ['a', 'both', 'b']);
  await act(async () => { get().unmarkTasted('b'); }); await settle();
  assert.deepEqual([ids(await db.getTasted('anon')), ids(await db.getTasted('ghost')), asyncStore.store.has('bu:tasted:anon')], [['a', 'both'], ['a', 'both'], false]);
  await db.setLike('anon', 'a', true);
  assert.deepEqual([Object.keys(await db.getLikes('ghost')), ids(await db.getTasted(user.id)), await db.getLikes(user.id)], [['a'], ['mine'], {}], '좋아요도 한 자리다. 회원의 기록과는 섞이지 않는다');
});

test('바틀 길잡이: 로그인하지 않은 사람에게는 로그인하면 별로 띄워 준다고 말한다', async () => {
  const Sky = () => createElement(SkyBuddy, { show: true, sky: true, empty: true, onOpen() {} });
  try {
    for (const [member, said] of [[false, '로그인하면 마셔 본 바틀을\n별로 띄워 드려요'], [true, '마셔 본 바틀이 있으면\n별로 띄워 드릴게요']]) {
      if (member) await setSession(loginBody({ user }));
      shake(() => 0.999); // 섞지 않고 적힌 차례로 — 앞의 두 마디를 미리 꺼내 둔다
      const { next } = linesFor('back', () => ({ empty: true, picks: [], fresh: false, met: true, hour: 12, guest: !member }));
      next(); next(); meet(true);
      await mount(Sky);
      await settle(700);
      assert.ok(text().includes(said), text());
      await unmount();
    }
  } finally { shake(); }
});
