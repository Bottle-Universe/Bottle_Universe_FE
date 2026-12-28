// 가입 직후 온보딩과 바틀 길잡이 — 닉네임 → 첫 질문 → 떠오르는 잔이면 첫 별과 길잡이 별, 아니면 맛 셋을 골라 내 우주로, 길잡이를 누르면 추천 바틀 리스트.
// 움직임이 켜진 기기에서 세 별이 모이고 길잡이가 오가는 장면은 buddy-list.test.mjs. 실행: npm run test:state
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { gate, loginBody, mockFetch, reply } from '../auth/helpers.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import * as browser from '../auth/stubs/expo-auth-session.mjs';
import { server } from '../auth/stubs/collection-records.mjs';
import { lists } from '../auth/stubs/atlas.mjs';
import { AccessibilityInfo, BackHandler, Platform } from '../auth/stubs/react-native.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_LINK_HOST = 'auth.example.com';
process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID = 'google-web-client';
process.env.EXPO_PUBLIC_KAKAO_CLIENT_ID = 'kakao-rest-key';

const { button, findProps, mount, press, settle, text, type, unmount } = await import('./mount.mjs');
const { default: WelcomeScreen } = await import('../../src/screens/WelcomeScreen.tsx');
const { default: UniverseScreen } = await import('../../src/screens/UniverseScreen.tsx?flags=pub0,desc0');
const { default: BottleGuideScreen } = await import('../../src/screens/BottleGuideScreen.tsx');
const { ListBuddy } = await import('../../src/components/buddy/ListBuddy.tsx');
const { whereIs } = await import('../../src/components/buddy/spots.ts');
const { useBU } = await import('../../src/state/store.tsx');
const { backStep } = await import('../../src/state/useHardwareBack.ts');
const { BU } = await import('../../src/data/bottles.ts');
const { db, accountId } = await import('../../src/data/db.ts');
const { forgetGuides } = await import('../../src/data/guides.ts');
const { bus } = await import('../../src/lib/events.ts');
const { basicSections, tasteSections } = await import('../../src/data/bottleGuide.ts');
const { catLine, plain } = await import('../../src/data/tastes.ts');
const { displayName } = await import('../../src/data/names.ts');
const { clearEvents, readEvents } = await import('../../src/analytics/events.ts');
const { clearSession, setSession } = await import('../../src/auth/session.ts');
const { setLang } = await import('../../src/i18n/index.ts');
const { seaFrame } = await import('../../src/theme/seaFrame.ts');
const { NAME_NOTE, welcomeLayout } = await import('../../src/components/welcome/layout.ts');
const { hasMet } = await import('../../src/components/buddy/place.ts');
const { GATHER_MS, SCATTER_MS, makeMotes } = await import('../../src/components/welcome/dustPath.ts');

const RECS = ['Alpha', 'Beta', 'Gamma'].map((name, i) => ({
  product: { id: `w_${i}`, name, brand: '', category: '위스키', country: '', region: '', abv: 43, image_url: `https://x/${i}.jpg` },
  similarity: 0.93 - i * 0.02, common_axes: 12, cross_category: false, reasons: [],
}));
// 새 카카오 계정: 닉네임이 필요하다고 답한 뒤, 정한 이름으로 가입된다
const user = (nickname) => ({ ...loginBody().user, id: 'user-' + nickname, nickname });
function serve(over = {}) {
  let me = user('BottleFriend');
  return mockFetch(async (req) => {
    if (over[req.path]) return over[req.path](req);
    if (req.path === '/v1/auth/oauth/kakao') return reply(422, { error: { code: 'nickname_required', message: 'x', signup_token: 'STOK' } });
    if (req.path === '/v1/auth/oauth/complete') { me = user(req.body.nickname); return reply(200, loginBody({ user: me })); }
    if (req.path === '/v1/auth/me') return reply(200, me);
    if (req.path.endsWith('/recommendations')) return reply(200, { status: 'ok', base: {}, items: RECS });
    if (req.path.endsWith('/flavor')) return reply(200, { axes: [] });
    if (req.path.startsWith('/v1/users/me/')) return reply(200, { items: [], results: [], next_cursor: null });
    return reply(404, { error: { code: 'not_found' } });
  });
}
// 로그인해 둔 계정으로 우주를 연다 — 시음 기록은 로그인해야 남길 수 있다
const signedIn = async (...Screens) => { await setSession(loginBody({ user: user('BottleFriend') })); return mount(...Screens); };
const steps = async () => { await settle(); return (await readEvents()).filter((e) => e.t === 'onboarding').map((e) => e.step); };
const OPEN_MS = 280; // 우주 탭에서 열면 바다가 덮은 다음에 글이 뜬다
// 카카오로 시작해 이름을 정하는 데까지
async function signUp(get, name = '밤산책') {
  await act(async () => { await get().socialLogin('kakao'); });
  assert.ok(text().includes('이 우주의 주인은'));
  await act(async () => { get().set({ authName: name }); });
  await press('이 이름으로 할게요');
}

beforeEach(async () => {
  Platform.OS = 'ios'; setLang('ko');
  await clearSession(); secure.__reset(); asyncStore.__reset(); browser.__reset(); await clearEvents();
  browser.control.next = (req) => ({ type: 'success', params: { code: 'CODE', state: req.state }, url: 'https://auth.example.com/x' });
  BU.resetTasted([]); forgetGuides(); serve(); server.record = async () => null; lists.rows = [];
});
afterEach(async () => { await unmount(); BU.resetTasted([]); setLang('ko'); });

test('새 계정: 이름 → 첫 잔 → 첫 별 → 하늘. 고른 술이 바로 첫 기록이 되고, 한꺼번에 여러 번 눌러도 하나만 생긴다', async () => {
  const get = await mount(WelcomeScreen);
  assert.equal(text(), '', '가입 전에는 아무것도 띄우지 않는다');
  await signUp(get);
  assert.equal(get().st.profile.name, '밤산책');
  assert.equal(get().st.welcome, 'sea');
  assert.ok(text().includes('기억에 남는'));

  await press('떠오르는 잔이 있어요');
  for (const name of ['글렌피딕 12년', '발베니 12년 더블우드', '조니워커 블랙 라벨 12년', '맥캘란 12년 셰리 오크']) assert.ok(text().includes(name), name);
  const card = button('글렌피딕 12년, Glenfiddich 12 Year Old'), other = button('발베니 12년 더블우드, Balvenie 12 Year Old DoubleWood');
  await act(async () => { card.onPress(); card.onPress(); other.onPress(); });
  await settle();
  assert.deepEqual(BU.tastedList().map((r) => [r.id, r.n, r.nk, r.cl]), [['whisky_1260', 'Glenfiddich 12 year old', '글렌피딕 12년', 'light']]);
  assert.ok(text().includes('첫 번째 별이 탄생했어요'));
  assert.ok(text().includes('글렌피딕 12년') && text().includes('Glenfiddich 12 Year Old'), '한국어 이름 아래에 영어 이름');

  await press('하늘 올려다보기');
  assert.equal(get().st.welcome, 'sky');
  assert.equal(text(), '', '바다는 물러난다');
  assert.deepEqual(await steps(), ['ask', 'pick', 'birth', 'near']);
});

test('예전에 게스트로 기록한 술을 새 계정의 첫 잔으로 골라도 그 계정의 첫 별이 된다 — 새 계정의 기록을 아직 읽는 중이어도', async () => {
  await db.setTasted('ghost', [{ id: 'whisky_1260', iso: '826', cat: 'whisky', cl: 'light', abv: 40, n: 'Glenfiddich 12 year old', at: 1 }]);
  const get = await mount(WelcomeScreen), reading = gate();
  assert.equal(BU.drunk.size, 1);
  asyncStore.hooks.onGet = (k) => (k === 'bu:tasted:user-밤산책' ? reading.promise : null);
  await signUp(get);
  assert.equal(BU.drunk.size, 0, '앞 계정의 기록은 바로 비운다');
  await press('떠오르는 잔이 있어요');
  await press('글렌피딕 12년, Glenfiddich 12 Year Old');
  assert.ok(text().includes('첫 번째 별이 탄생했어요'));
  reading.open();
  await settle(40);
  assert.deepEqual(BU.tastedList().map((r) => r.id), ['whisky_1260'], '다 읽은 뒤에도 별이 남는다');
  assert.deepEqual((await db.getTasted('user-밤산책')).map((r) => r.id), ['whisky_1260']);
});

// ── 맛 셋 → 내 우주 → 길잡이 → 추천 바틀 리스트 ──
const PICKS = ['honey', 'nuts', 'caramel'], NEW = { hidden: new Set(), tasted: [] };
const ENTER = '내 우주로 들어가기', OFFER = '어울리는 바틀을 골라 뒀어요\n저를 눌러 보세요!';
const TALK_MS = 700; // 앞 화면이 걷히고 길잡이가 말을 걸 때까지
// App.tsx 처럼 리스트를 띄운다 — 리스트에서 연 상세의 뒤에도 남아 있다
function Guide() {
  const { st } = useBU();
  return st.page === 'bottleguide' || (st.page === 'detail' && st.backTo === 'bottleguide') ? React.createElement(BottleGuideScreen) : null;
}
// 리스트 한 줄의 접근성 이름
const rowName = ({ drink: d, why, had }) => [displayName(d.names), catLine(d), plain(why), had && '마셔 봤어요'].filter(Boolean).join(', ');
const rowsOf = (sections) => sections.flatMap((s) => s.rows);
const stored = (get) => db.getTastes(accountId(get().st.profile)).then(JSON.parse);
const goBack = (get) => act(async () => { assert.equal(backStep(get().st, get().set, () => {}), true); });
const ALL = [WelcomeScreen, UniverseScreen, Guide, ListBuddy];
// 가입해서 꿀·견과·캐러멜을 고르고 내 우주에 들어가는 데까지, 거기서 길잡이를 눌러 리스트를 여는 데까지
async function toSky(get, name) {
  await signUp(get, name);
  await act(async () => { get().set({ introOn: false }); });
  await press('아직 잘 모르겠어요');
  for (const taste of ['꿀', '견과', '캐러멜']) await press(taste);
  await press(ENTER);
}
const toList = async (get, name) => { await toSky(get, name); await press('바틀 길잡이'); };

test('떠오르는 잔이 없으면 맛 셋으로: 다시 누르면 취소되고, 셋이 이어지면 바로 내 우주. 길잡이가 말을 걸고, 누르면 그 맛에 어울리는 바틀 리스트가 나온다', async () => {
  const get = await mount(...ALL);
  await signUp(get);
  await act(async () => { get().set({ introOn: false }); });
  await press('아직 잘 모르겠어요');
  assert.ok(text().includes('어떤 맛을 좋아하세요?') && text().includes('하늘에서 세 가지를 골라 주세요'));
  await press('꿀');
  await press('견과');
  assert.ok(text().includes('하나만 더 골라 주세요') && !button(ENTER));
  await press('견과');
  assert.ok(text().includes('두 가지 더 골라 주세요'));
  await press('견과');
  await press('캐러멜');
  assert.ok(text().includes('셋이 이어졌어요'));
  assert.equal(button('모닥불'), null, '넷째는 고를 수 없다');

  const go = button(ENTER);
  await act(async () => { go.onPress(); go.onPress(); });
  await settle();
  assert.deepEqual([get().st.page, get().st.tab, get().st.welcome, get().st.newcomer], [null, 'universe', null, true], '리스트를 거치지 않는다');
  assert.ok(text().includes('밤산책의 우주') && !text().includes('셋이 이어졌어요'));
  assert.deepEqual(await stored(get), PICKS);
  assert.equal(BU.tastedList().length, 0, '골랐다고 기록하지 않는다');
  assert.deepEqual(await steps(), ['ask', 'taste', 'done']);

  assert.equal(hasMet(), false, '새 계정에서는 아직 만나지 않았다');
  assert.ok(!text().includes('별 0개') && !button('라벨 스캔하기') && !button('이름으로 검색하기'), '빈 하늘에는 길잡이만 있다');
  await settle(TALK_MS);
  assert.ok(text().includes(OFFER) && hasMet(), '골라 둔 바틀이 있다고 말을 건다');
  await press('바틀 길잡이');
  assert.deepEqual([get().st.page, get().st.newcomer], ['bottleguide', false]);
  assert.ok(text().includes('꿀, 견과, 캐러멜에\n어울리는 바틀이에요!') && text().includes('세 가지 맛이 모두 만나요'));
  for (const row of rowsOf(tasteSections(PICKS, NEW))) assert.ok(button(rowName(row)), rowName(row));
});

test('리스트는 [뒤로]로 나온다 — 하늘의 길잡이에게 돌아온다. 기기의 뒤로가기나 바로 기록하기도 같다', async () => {
  const [first] = rowsOf(tasteSections(PICKS, NEW)).map((r) => r.drink);
  const record = (get) => act(async () => { get().registerTasting({ id: first.id, iso: first.iso, cat: first.cat, cl: first.cl, abv: first.abv, ...first.names, at: 1 }); });
  for (const [name, leave, tasted] of [['버튼', () => press('← 뒤로'), 0], ['뒤로가기', (get) => goBack(get), 0], ['기록', record, 1]]) {
    const get = await mount(...ALL);
    await toList(get, '밤산책' + tasted);
    assert.ok(button('← 뒤로') && button('맛 바꾸기') && !button(ENTER) && !button('← 닫기'), name);
    await press('입문 바틀');
    await press(rowName(rowsOf(basicSections(NEW))[0]));
    assert.equal(get().st.page, 'detail', name);
    await goBack(get);
    assert.equal(get().st.page, 'bottleguide', name);
    await leave(get);
    await settle();
    assert.deepEqual([get().st.page, get().st.tab, get().st.welcome, get().st.newcomer, BU.tastedList().length], [null, 'universe', null, false, tasted], name);
    assert.deepEqual((await steps()).filter((x) => x === 'done').length, 1, name);
    if (!tasted) { await settle(60); assert.ok(button('바틀 길잡이') && !text().includes(OFFER), `${name}: 추천을 봤으니 다시 권하지 않는다`); }
    await unmount(); await clearEvents(); await clearSession(); asyncStore.__reset(); BU.resetTasted([]);
  }
});

// ── 하다가 앱을 끄면 ──
// 화면을 모두 닫고 저장된 것만으로 다시 켠다
async function restart(...Screens) { await unmount(); BU.resetTasted([]); const get = await mount(...Screens); await settle(60); return get; }
const authCalls = (calls) => calls.filter((c) => c.path.startsWith('/v1/auth/oauth')).map((c) => c.path.slice('/v1/auth/oauth/'.length));

test('온보딩을 하다 앱을 끄면 다음에 그 장면에서 이어 간다', async () => {
  let get = await mount(...ALL);
  await signUp(get);
  get = await restart(...ALL);
  assert.deepEqual([get().st.introOn, get().st.welcome, get().st.profile.name], [false, 'sea', '밤산책'], '첫 질문');
  assert.ok(text().includes('기억에 남는') && !text().includes('이 우주의 주인은'));

  await press('아직 잘 모르겠어요');
  await press('꿀');
  get = await restart(...ALL);
  assert.ok(get().st.welcome === 'sea' && button('아직 잘 모르겠어요'), '맛을 다 고르기 전에는 첫 질문부터');

  await press('아직 잘 모르겠어요');
  for (const taste of ['꿀', '견과', '캐러멜']) await press(taste);
  await press(ENTER);
  get = await restart(...ALL);
  assert.deepEqual([get().st.page, get().st.welcome, get().st.newcomer, get().st.tastes], [null, null, true, PICKS], '내 우주');
  await settle(TALK_MS);
  assert.ok(text().includes(OFFER), '추천을 볼 때까지 다시 권한다');
  await press('바틀 길잡이');
  get = await restart(...ALL);
  assert.deepEqual([get().st.page, get().st.welcome, get().st.newcomer, get().st.tastes], [null, null, false, PICKS]);
  await settle(TALK_MS);
  assert.ok(button('바틀 길잡이') && !text().includes(OFFER));
});

test('가입하자마자 앱이 꺼져도(세션만 저장된 채) 온보딩을 잃지 않는다. 이름을 먼저 쓰고 가입해도 같다', async () => {
  const me = user('밤산책'), first = (get) => act(async () => { void get().socialLogin('kakao', '밤산책'); });
  for (const [how, join, over] of [['이름 화면', signUp, {}], ['가입 화면', first, { '/v1/auth/oauth/kakao': () => reply(200, loginBody({ user: me })) }]]) {
    serve({ '/v1/auth/me': () => reply(200, me), ...over });
    let get = await mount(WelcomeScreen);
    asyncStore.hooks.onSet = (k) => (k === 'bu:profile' ? new Promise(() => {}) : null); // 세션 다음에 적는 데서 멈춘다
    await join(get);
    await settle();
    assert.ok(secure.store.has('bu.auth.session.v1') && get().st.welcome === null, how);
    asyncStore.hooks.onSet = null;
    get = await restart(WelcomeScreen);
    assert.deepEqual([get().st.introOn, get().st.welcome, get().st.profile.name], [false, 'sea', '밤산책'], how);
    await unmount(); await clearSession(); secure.__reset(); asyncStore.__reset();
  }
});

test('첫 별이 뜬 뒤에 앱을 끄면 그 별이 있는 하늘에서 이어 간다. 건너뛰었으면 다시 묻지 않는다', async () => {
  const all = [WelcomeScreen, UniverseScreen];
  let get = await mount(...all);
  await signUp(get);
  await press('떠오르는 잔이 있어요');
  await press('글렌피딕 12년, Glenfiddich 12 Year Old');
  assert.ok(text().includes('첫 번째 별이 탄생했어요'));
  get = await restart(...all);
  assert.deepEqual([get().st.welcome, BU.tastedList().map((r) => r.id)], ['sky', ['whisky_1260']]);
  await settle(600);
  assert.ok(text().includes('첫 별을\n눌러 보세요.') && !text().includes('기억에 남는'));

  await act(async () => { await get().logout(); });
  await signUp(get, '새벽별');
  await press('건너뛰기');
  get = await restart(...all);
  assert.deepEqual([get().st.profile.name, get().st.welcome], ['새벽별', null]);
});

test('로그아웃했다가 다시 들어와도, 하다 만 온보딩을 이어 간다', async () => {
  const get = await mount(WelcomeScreen);
  await signUp(get);
  await act(async () => { await get().logout(); });
  await settle();
  assert.deepEqual([get().st.welcome, text()], [null, '']);
  serve({ '/v1/auth/oauth/kakao': () => reply(200, loginBody({ user: user('밤산책') })) });
  await act(async () => { await get().socialLogin('kakao'); });
  assert.equal(get().st.welcome, 'sea');
});

test('이름을 정하다 앱을 끄면 로그인은 건너뛰고 이름부터. 토큰은 취소하거나 끝내거나 오래되면 버린다', async () => {
  const calls = serve(), token = () => secure.store.get('bu.auth.signup.v1');
  let get = await mount(WelcomeScreen);
  await act(async () => { await get().socialLogin('kakao'); });
  assert.ok(token().includes('STOK') && ![...asyncStore.store.values()].some((v) => v.includes('STOK')), '보안 저장소에만');
  get = await restart(WelcomeScreen);
  assert.equal(get().st.socialNicknamePrompt, 'kakao');
  assert.ok(text().includes('이 우주의 주인은'));
  await act(async () => { get().set({ authName: '밤산책' }); });
  await press('이 이름으로 할게요');
  assert.deepEqual([get().st.welcome, get().st.profile.name, token()], ['sea', '밤산책', undefined]);
  assert.deepEqual(authCalls(calls), ['kakao', 'complete'], '로그인은 한 번만');
  assert.equal(calls.find((c) => c.path.endsWith('/complete')).body.signup_token, 'STOK');
  await act(async () => { await get().logout(); });

  await act(async () => { await get().socialLogin('kakao'); });
  await press('취소');
  get = await restart(WelcomeScreen);
  assert.deepEqual([get().st.socialNicknamePrompt, get().st.introOn, token()], [null, true, undefined], '취소');

  await act(async () => { await get().socialLogin('kakao'); });
  secure.control.failDelete = true;
  await press('취소');
  get = await restart(WelcomeScreen);
  assert.deepEqual([get().st.socialNicknamePrompt, get().st.introOn, token().includes('STOK')], [null, true, false], '지우기가 실패해도 취소한 가입은 되살아나지 않는다');
  secure.control.failDelete = false;
  get = await restart(WelcomeScreen);
  assert.equal(token(), undefined, '다음에 켤 때 마저 지운다');

  const now = Date.now;
  for (const [late, kept] of [[8.5, true], [9.5, false], [-1, false]]) {
    await act(async () => { await get().socialLogin('kakao'); });
    Date.now = () => now() + late * 60_000;
    try { get = await restart(WelcomeScreen); } finally { Date.now = now; }
    assert.deepEqual([!!get().st.socialNicknamePrompt, !!token()], [kept, kept], `${late}분 뒤`);
  }
  for (const odd of ['{', '7', 'null', '{"provider":"x","token":"T","at":1}', `{"provider":"kakao","token":"","at":${now()}}`]) {
    secure.store.set('bu.auth.signup.v1', odd);
    get = await restart(WelcomeScreen);
    assert.deepEqual([get().st.socialNicknamePrompt, token()], [null, undefined], odd);
  }
});

test('입문 바틀 탭은 고른 맛과 상관없이 같은 목록. 주종만 골라 볼 수 있고, 상세를 보고 오면 보던 탭 그대로다', async () => {
  const get = await mount(...ALL);
  await toList(get);
  assert.ok(!text().includes('처음 마시기 좋은'));
  await press('입문 바틀');
  const basics = rowsOf(basicSections(NEW));
  assert.ok(text().includes('처음 마시기 좋은\n바틀을 모아 뒀어요!'));
  for (const row of basics) assert.ok(button(rowName(row)), rowName(row));

  await press('위스키');
  const [beer, whisky] = [basics[0], basics.at(-1)];
  assert.ok(button(rowName(whisky)) && !button(rowName(beer)));
  await press(rowName(whisky));
  assert.deepEqual([get().st.page, get().st.detailId, get().st.detailNamed, get().st.backTo], ['detail', whisky.drink.id, whisky.drink.id, 'bottleguide']);
  await goBack(get);
  assert.equal(get().st.page, 'bottleguide');
  assert.ok(button(rowName(whisky)) && !button(rowName(beer)), '고른 주종도 그대로');
  await press('전체');
  assert.ok(button(rowName(beer)));
  await press('내 취향');
  await goBack(get);
  assert.deepEqual([get().st.page, get().st.tab, text().includes('처음 마시기 좋은')], [null, 'universe', false]);
});

test('리스트에서 맛을 바꾸면 그 자리에서 목록과 길잡이의 말이 바뀐다. 바꾸다 말면 그대로', async () => {
  const get = await mount(...ALL);
  await toList(get);
  await press('맛 바꾸기');
  await settle(OPEN_MS);
  assert.ok(text().includes('셋이 이어졌어요') && button('닫기') && !button('건너뛰기') && !button('이전'), '고른 맛이 켜진 채로 열린다');
  await press('캐러멜');
  await press('닫기');
  assert.deepEqual([get().st.welcome, get().st.page, get().st.tastes], [null, 'bottleguide', PICKS]);

  await press('맛 바꾸기');
  await settle(OPEN_MS);
  await press('캐러멜');
  await press('모닥불');
  assert.ok(!button(ENTER), '이미 내 우주에 있다');
  await press('추천 바틀 보기');
  assert.deepEqual([get().st.welcome, get().st.page], [null, 'bottleguide']);
  assert.deepEqual(await stored(get), ['honey', 'nuts', 'campfire']);
  assert.ok(text().includes('꿀, 견과, 모닥불에\n어울리는 바틀이에요!') && button(rowName(rowsOf(tasteSections(['honey', 'nuts', 'campfire'], NEW))[0])));
});

test('맛을 고르지 않았으면 리스트에서 길잡이가 묻고, 말풍선 아래의 버튼으로 고른다. 입문 바틀은 바로 볼 수 있다', async () => {
  const get = await mount(...ALL);
  await signUp(get);
  await act(async () => { get().set({ introOn: false }); });
  await press('건너뛰기');
  await press('바틀 길잡이');
  const ask = '좋아하는 맛을 알려 주면\n바틀을 골라 드릴게요';
  assert.ok(text().includes(ask) && !button('맛 바꾸기'));
  await press('입문 바틀');
  assert.ok(button(rowName(rowsOf(basicSections(NEW))[0])));
  await press('내 취향');
  await press('맛 세 가지 고르기');
  await settle(OPEN_MS);
  for (const taste of ['초콜릿', '커피', '건포도']) await press(taste);
  await press('추천 바틀 보기');
  assert.deepEqual([get().st.page, get().st.tastes], ['bottleguide', ['chocolate', 'coffee', 'raisin']]);
  assert.ok(text().includes('초콜릿, 커피, 건포도에\n어울리는 바틀이에요!') && !text().includes(ask) && !button('맛 세 가지 고르기') && button('맛 바꾸기'));
});

test('별이 생긴 뒤에도 바틀 길잡이는 하늘에 떠 있다. 별의 카드나 지구본을 볼 때는 물러난다', async () => {
  const get = await mount(...ALL);
  await toList(get);
  const [had, hide] = rowsOf(tasteSections(PICKS, NEW)).map((r) => r.drink);
  await act(async () => { get().registerTasting({ id: had.id, iso: had.iso, cat: had.cat, cl: had.cl, abv: had.abv, ...had.names, at: 1 }); });
  await act(async () => { get().set({ birth: null }); });
  assert.ok(!button('바틀 길잡이'), '별의 카드가 열려 있다');
  await act(async () => { get().set({ sel: null, focus: null }); });
  assert.ok(button('바틀 길잡이'));
  await act(async () => { get().set({ uniMode: 'globe' }); });
  assert.ok(!button('바틀 길잡이'));
  await act(async () => { get().set({ uniMode: 'space' }); });

  // 마셔 본 술은 표시하고, 추천에서 숨긴 술은 뺀다
  await db.setRecoFeedback(accountId(get().st.profile), { [hide.id]: 'dislike' });
  await press('바틀 길잡이');
  await settle();
  assert.ok(text().includes('✦ 마셔 봤어요') && text().includes(displayName(had.names)));
  assert.ok(!text().includes(displayName(hide.names)));
});

test('길잡이는 리스트까지 함께 갔다가, 닫으면 하늘에 내려앉는다. 리스트에서 바로 기록하러 가면 따라 나오지 않는다', async () => {
  const still = AccessibilityInfo.isReduceMotionEnabled;
  AccessibilityInfo.isReduceMotionEnabled = async () => false;
  try {
    const get = await mount(...ALL), at = () => whereIs(get().st);
    await toSky(get);
    assert.deepEqual([get().st.page, at()], [null, 'sky']);
    await press('바틀 길잡이');
    assert.deepEqual([get().st.page, at()], ['bottleguide', 'list']);
    const [first] = rowsOf(tasteSections(PICKS, NEW));
    await press(rowName(first));
    assert.deepEqual([get().st.page, at()], ['detail', 'list'], '상세를 보는 동안 리스트에서 기다린다');
    await act(async () => { get().set({ page: 'bottleguide', backTo: null }); });
    await press('← 뒤로');
    assert.deepEqual([get().st.page, get().st.withGuide, at()], [null, false, 'sky'], '다 내려앉으면 하늘의 길잡이가 이어 그린다');

    await press('바틀 길잡이');
    await press(rowName(first));
    const d = first.drink;
    await act(async () => { get().registerTasting({ id: d.id, iso: d.iso, cat: d.cat, cl: d.cl, abv: d.abv, ...d.names, at: 1 }); });
    assert.deepEqual([get().st.page, get().st.withGuide, at()], [null, false, 'sky']);
    await act(async () => { get().set({ birth: null, sel: null, focus: null }); });
    assert.ok(button('바틀 길잡이') && at() === 'sky', '별의 카드를 닫은 뒤에 리스트에서 날아오지 않는다');
  } finally { AccessibilityInfo.isReduceMotionEnabled = still; }
});

test('Android 뒤로가기는 한 단계씩: 맛 고르기 → 첫 질문. 리스트에서 열었으면 리스트로', async () => {
  const add = BackHandler.addEventListener, on = [];
  BackHandler.addEventListener = (_e, fn) => { on.push(fn); return { remove() { on.splice(on.indexOf(fn), 1); } }; };
  const back = async () => { await act(async () => { assert.equal(on.at(-1)(), true); }); await settle(); };
  try {
    const get = await mount(...ALL);
    await signUp(get);
    await act(async () => { get().set({ introOn: false }); });
    await press('아직 잘 모르겠어요');
    await press('꿀');
    await back();
    assert.ok(text().includes('기억에 남는'));
    assert.equal(on.length, 0, '첫 질문에서는 가로채지 않는다');
    await press('아직 잘 모르겠어요');
    assert.ok(text().includes('두 가지 더 골라 주세요'), '고르던 맛은 남아 있다');
    for (const taste of ['견과', '캐러멜']) await press(taste);
    await press(ENTER);
    assert.deepEqual([get().st.page, get().st.welcome, on.length], [null, null, 0], '들어온 뒤에는 앱의 뒤로가기로 돌려준다');
    await press('바틀 길잡이');
    await press('맛 바꾸기');
    await settle(OPEN_MS);
    await back();
    assert.deepEqual([get().st.page, get().st.welcome], ['bottleguide', null]);
  } finally { BackHandler.addEventListener = add; }
});

test('고른 맛과 별은 계정마다 따로다. 다시 켜도 남아 있고, 로그아웃하면 비우고, 새 계정이 이어받지 않는다', async () => {
  let get = await mount(...ALL);
  await toList(get);
  await unmount();
  get = await mount(...ALL);
  await settle(60);
  assert.deepEqual(get().st.tastes, PICKS);
  await act(async () => { get().registerTasting({ id: 'sake_0474', iso: '392', cat: 'sake', cl: 'ginjo', abv: 16, n: 'Dassai', at: 1 }); });
  assert.equal(BU.drunk.size, 1);
  await act(async () => { await get().logout(); });
  await settle(40);
  assert.deepEqual([get().st.tastes, get().st.sel, BU.drunk.size], [[], null, 0]);

  // 게스트로 고른 맛이 있어도, 새로 가입한 계정은 처음부터 시작한다
  await act(async () => { get().setTastes(PICKS); });
  await signUp(get, '새벽별');
  await settle(40);
  assert.deepEqual(get().st.tastes, []);
});

test('이름으로 찾기: 앱이 아는 술은 바로, 나머지는 전체에서. 서버에 못 닿은 것과 정말 없는 것을 구분한다', async () => {
  const answers = [
    () => reply(503, {}),
    () => reply(200, { status: 'MISS' }),
    () => reply(200, { status: 'HIT', product: { id: 'whisky_x1', name: 'Springbank 10', category: '위스키', country: '영국', abv: 46 } }),
  ];
  const asked = [];
  serve({ '/lookup': (req) => { asked.push(req.body.producer); return answers.shift()(); } });
  const get = await mount(WelcomeScreen);
  await signUp(get);
  await press('떠오르는 잔이 있어요');
  await press('여기 없어요 · 이름으로 찾기');
  await type('술 이름', '보모어');
  assert.ok(text().includes('보모어 12년') && text().includes('Bowmore 12 Year Old'));
  assert.deepEqual(asked, [], '쓰는 동안에는 서버에 묻지 않는다');

  await type('술 이름', '스프링뱅크');
  await press('전체 술에서 ‘스프링뱅크’ 찾기');
  assert.ok(text().includes('지금은 찾을 수 없어요') && !text().includes('아직 없는 술이에요'));
  await press('전체 술에서 ‘스프링뱅크’ 찾기');
  assert.ok(text().includes('아직 없는 술이에요') && !text().includes('지금은 찾을 수 없어요'));
  assert.ok(button('맛으로 고르기'));

  await type('술 이름', 'springbank');
  await press('전체 술에서 ‘springbank’ 찾기');
  await press('Springbank 10위스키');
  assert.deepEqual(BU.tastedList().map((r) => [r.id, r.n, r.abv]), [['whisky_x1', 'Springbank 10', 46]]);
  assert.ok(text().includes('첫 번째 별이 탄생했어요') && text().includes('Springbank 10'));
  assert.deepEqual(asked, ['스프링뱅크', '스프링뱅크', 'springbank']);
});

test('건너뛰면 바로 내 우주, 취소하면 가입 없이 로그인 화면으로', async () => {
  const get = await mount(WelcomeScreen);
  await signUp(get);
  await act(async () => { get().set({ tab: 'atlas' }); });
  await press('건너뛰기');
  assert.equal(get().st.welcome, null);
  assert.equal(get().st.tab, 'universe');
  assert.equal(text(), '');
  assert.deepEqual(await steps(), ['ask', 'skip']);

  await act(async () => { await get().socialLogin('kakao'); });
  assert.ok(text().includes('이 우주의 주인은'), '다시 시작하면 처음 장면부터');
  await press('취소');
  assert.equal(get().st.socialNicknamePrompt, null);
  assert.equal(text(), '');
});

test('쓸 수 없는 이름이면 넘어가지 않고, 이미 있는 이름이면 그 자리에서 알려 준다', async () => {
  serve({ '/v1/auth/oauth/complete': () => reply(409, { error: { code: 'nickname_already_taken', message: 'x' } }) });
  const get = await mount(WelcomeScreen);
  await act(async () => { await get().socialLogin('kakao'); });
  await act(async () => { get().set({ authName: '밤 산책' }); });
  assert.equal(button('이 이름으로 할게요'), null);
  await act(async () => { get().set({ authName: '밤산책' }); });
  assert.ok(text().includes('좋은 이름이네요'));
  await press('이 이름으로 할게요');
  assert.equal(get().st.welcome, null);
  assert.ok(text().includes(get().st.authError) && text().includes('이 우주의 주인은'));
});

test('쓰는 이름과 뒤의 말은 한 줄로 함께 그리고, 입력칸은 커서만 보인다 — 따로 그리면 새 글자가 뒤의 말과 겹친다', async () => {
  const get = await mount(WelcomeScreen);
  await act(async () => { await get().socialLogin('kakao'); });
  const joined = (v) => [v].flat().map((x) => (typeof x === 'string' ? x : x?.props ? joined(x.props.children) : '')).join('');
  const styleOf = (p) => Object.assign({}, ...[p.style].flat(Infinity).filter(Boolean));
  const line = (whole) => findProps((p) => p.numberOfLines === 1 && joined(p.children) === whole);
  assert.ok(line('누군가의 우주'));
  await type('닉네임', '밤산책');
  assert.ok(line('밤산책의 우주') && !line('누군가의 우주'));
  const input = findProps((p) => p.onChangeText && p.accessibilityLabel === '닉네임');
  assert.deepEqual([input.value, input.placeholder, styleOf(input).color, input.placeholderTextColor], ['밤산책', '누군가', 'transparent', 'transparent']);
});

test('이미 있던 계정에는 온보딩을 띄우지 않는다', async () => {
  serve({ '/v1/auth/oauth/kakao': () => reply(200, loginBody()) });
  const get = await mount(WelcomeScreen);
  await act(async () => { await get().socialLogin('kakao'); });
  assert.equal(get().st.welcome, null, '로그인');
  await act(async () => { await get().logout(); });
  await act(async () => { await get().socialLogin('kakao', '새이름'); });
  assert.equal(get().st.profile.name, 'BottleFriend');
  assert.equal(get().st.welcome, null, '가입 화면에서 골랐지만 이미 있던 계정');
  await act(async () => { await get().logout(); });

  serve({ '/v1/auth/oauth/kakao': (req) => reply(200, loginBody({ user: user(req.body.nickname.normalize('NFKC')) })) });
  await act(async () => { await get().socialLogin('kakao', 'ＡＢ１２'); });
  assert.equal(get().st.profile.name, 'AB12');
  assert.equal(get().st.welcome, 'sea', '서버가 정규화한 이름도 새 계정으로 본다');
});

test('우주 화면: 첫 별을 누르면 추천이 뜨고, 들어가면 "○○의 우주"', async () => {
  const get = await mount(WelcomeScreen, UniverseScreen);
  await signUp(get);
  await act(async () => { get().set({ introOn: false }); });
  await press('떠오르는 잔이 있어요');
  await press('글렌피딕 12년, Glenfiddich 12 Year Old');
  await press('하늘 올려다보기');
  await settle(600); // 바다가 물러난 뒤에 안내한다
  assert.ok(text().includes('첫 별을\n눌러 보세요.'));
  await act(async () => { bus.emit('bottle-select', { id: 'whisky_1260' }); });
  await settle(60);
  assert.ok(text().includes('비슷한 맛의 술이\n가까이에 떠올라요.'));
  assert.ok(!text().includes('비슷한 술 3개가 떴어요'), '안내 중에는 카드를 띄우지 않는다');
  await press('내 우주로 들어가기');
  assert.equal(get().st.welcome, null);
  assert.ok(text().includes('밤산책의 우주'));
  assert.deepEqual((await steps()).slice(-2), ['near', 'done']);
});

test('추천이 늦어도 기다리지 않고 들어갈 수 있다. 머무는 사이에 오면 글이 바뀐다', async () => {
  const late = gate();
  serve({ '/v1/products/whisky_1260/recommendations': () => late.promise.then(() => reply(200, { status: 'ok', base: {}, items: RECS })) });
  const get = await mount(WelcomeScreen, UniverseScreen), looking = '비슷한 맛의 술을\n찾고 있어요…';
  await signUp(get);
  await act(async () => { get().set({ introOn: false }); });
  await press('떠오르는 잔이 있어요');
  await press('글렌피딕 12년, Glenfiddich 12 Year Old');
  await press('하늘 올려다보기');
  await settle(600);
  await act(async () => { bus.emit('bottle-select', { id: 'whisky_1260' }); });
  await settle(300);
  assert.ok(!text().includes(looking) && !button(ENTER), '금방 올 때 번쩍이지 않게 잠깐은 기다린다');
  await settle(2400);
  assert.ok(text().includes(looking) && button(ENTER));
  late.open();
  await settle(60);
  assert.ok(text().includes('비슷한 맛의 술이\n가까이에 떠올라요.') && !text().includes(looking) && button(ENTER));
  await press(ENTER);
  assert.deepEqual([get().st.welcome, get().st.sel], [null, null]);
});

test('속 빈 별을 누르면 이유와 함께 카드가 뜨고, 상세에서도 이름을 가리지 않는다', async () => {
  serve({ '/v1/products/w_1': () => reply(200, { id: 'w_1', name: 'Beta', category: '위스키', abv: 43, origin: { country: '영국', iso: '826' }, is_active: true }) });
  const get = await signedIn(UniverseScreen);
  await act(async () => { get().registerTasting({ id: 'whisky_1260', iso: '826', cat: 'whisky', cl: 'light', abv: 40, n: 'Glenfiddich 12 year old', at: 1 }); });
  await act(async () => { get().set({ introOn: false, authReady: true, birth: null, sel: 'whisky_1260' }); });
  await settle(60);
  assert.ok(text().includes('비슷한 술 3개가 떴어요'));
  await act(async () => { bus.emit('guide-select', { id: 'w_1' }); });
  await settle(40);
  assert.ok(text().includes('Beta') && text().includes('전체적인 맛의 균형이 비슷해요.'));
  await press('자세히');
  assert.equal(get().st.detailId, 'w_1');
  assert.equal(get().st.detailNamed, 'w_1');
  await act(async () => { get().openProduct({ id: 'w_2', name: 'Gamma', category: '위스키' }); });
  assert.equal(get().st.detailNamed, null, '추천이 아닌 곳에서 열면 원래 규칙대로');
});

test('라벨이 한자인 사케(八海山)도 추천 카드와 상세에서 한국어 이름을 크게 쓴다', async () => {
  serve({
    '/v1/products/sake_0232/recommendations': () => reply(200, { status: 'insufficient_data', items: [] }),
    '/v1/products/sake_0209': () => reply(200, { id: 'sake_0209', name: '八海山', category: '사케', abv: null, origin: { country: '일본', iso: '392' }, is_active: true }),
  });
  const get = await signedIn(UniverseScreen);
  await act(async () => { get().registerTasting({ id: 'sake_0232', iso: '392', cat: 'sake', cl: 'ginjo', abv: 15.6, n: 'Kubota', at: 1 }); });
  await act(async () => { get().set({ introOn: false, authReady: true, birth: null, sel: 'sake_0232' }); });
  await settle(60);
  await act(async () => { bus.emit('guide-select', { id: 'sake_0209' }); });
  await settle(40);
  assert.ok(text().includes('핫카이산') && text().includes('八海山') && text().includes('같은 긴조 계열 사케예요.'));
  await press('자세히');
  const { detailId, detailNamed, detailBottle: b } = get().st;
  assert.deepEqual([detailId, detailNamed, b.n, b.nk, b.ne], ['sake_0209', 'sake_0209', '八海山', '핫카이산', 'Hakkaisan']);
});

test('[마셔봤어요]를 누르면 추천이 내 별이 되고, 그 별의 추천이 새로 펼쳐진다', async () => {
  serve({ '/v1/products/beer_1185/recommendations': () => reply(200, { status: 'insufficient_data', items: [] }) }); // 점수가 없는 맥주
  const get = await signedIn(UniverseScreen);
  await act(async () => { get().registerTasting({ id: 'beer_1185', iso: '528', cat: 'beer', cl: 'lager', abv: 5, n: 'Heineken Lager Beer', at: 1 }); });
  await act(async () => { get().set({ introOn: false, authReady: true, birth: null, sel: 'beer_1185' }); });
  await settle(60);
  await act(async () => { bus.emit('guide-select', { id: 'beer_1308' }); });
  await settle(40);
  assert.ok(text().includes('아사히 슈퍼 드라이') && text().includes('Asahi Super Dry') && text().includes('같은 라거예요.'));
  const taste = button('마셔봤어요');
  await act(async () => { taste.onPress(); taste.onPress(); });
  assert.deepEqual(get().st.birth, { id: 'beer_1308', first: false, guide: true }, '추천 자리의 빛이 날아가 별이 된다');
  assert.equal(get().st.sel, 'beer_1308');
  assert.deepEqual(BU.tastedList().map((r) => r.id), ['beer_1185', 'beer_1308']);
  await act(async () => { get().set({ birth: null }); });
  await settle(60);
  assert.ok(text().includes('아사히 슈퍼 드라이') && text().includes('비슷한 술 3개가 떴어요'), '별이 된 뒤에도 같은 이름');
  assert.ok(!button('마셔봤어요'), '추천 카드는 닫힌다');
});

// 별 하나와 그 둘레의 추천 셋(RECS)이 떠 있는 우주
async function withGuides() {
  const get = await signedIn(UniverseScreen);
  await act(async () => { get().registerTasting({ id: 'whisky_1260', iso: '826', cat: 'whisky', cl: 'light', abv: 40, n: 'Glenfiddich 12 year old', at: 1 }); });
  await act(async () => { get().set({ introOn: false, authReady: true, birth: null, sel: 'whisky_1260' }); });
  await settle(60);
  assert.ok(text().includes('비슷한 술 3개가 떴어요'));
  return get;
}
const pick = async (id) => { await act(async () => { bus.emit('guide-select', { id }); }); await settle(40); };

test('[마셔봤어요]의 답을 기다리는 동안에는 상세를 잠근다. 그사이 다른 화면으로 갔으면 그 화면을 두고 기록만 한다', async () => {
  for (const away of [false, true]) {
    const late = gate(), get = await withGuides();
    server.record = () => late.promise.then(() => ({ id: 'w_1', iso: '826', cat: 'whisky', cl: 'light', abv: 43, n: 'Beta', at: 2 }));
    await pick('w_1');
    await press('마셔봤어요');
    assert.ok(text().includes('별로 만드는 중…') && !button('자세히'));
    if (away) await act(async () => { get().set({ tab: 'atlas' }); });
    late.open();
    await settle(40);
    assert.ok(BU.drunk.has('w_1'));
    assert.deepEqual([get().st.tab, get().st.sel, get().st.birth?.id], away ? ['atlas', 'whisky_1260', undefined] : ['universe', 'w_1', 'w_1']);
    await unmount(); asyncStore.__reset(); BU.resetTasted([]);
  }
});

test('도감에서 숨긴 술은 우주로 돌아오면 추천에서 빠진다', async () => {
  const get = await withGuides();
  await act(async () => { get().set({ tab: 'atlas' }); });
  await db.setRecoFeedback(accountId(get().st.profile), { w_1: 'dislike' });
  await act(async () => { get().set({ tab: 'universe' }); });
  await settle(60);
  assert.equal(get().st.sel, 'whisky_1260');
  assert.ok(text().includes('비슷한 술 2개가 떴어요'));
});

test('추천에서 이름을 보고 연 술도, 지구본 도감에서 다시 열면 원래대로 가린다', async () => {
  lists.rows = [{ id: 'w_1', n: 'Beta', cat: 'whisky', cl: 'light', abv: 43, rg: null, src: null }];
  const get = await withGuides();
  await pick('w_1');
  await press('자세히');
  assert.equal(get().st.detailNamed, 'w_1');
  await act(async () => { get().set({ page: null, uniMode: 'globe', sel: null, focus: null, country: { id: '826', name: 'United Kingdom', ko: '영국', drunk: 1, total: 1 } }); });
  await settle();
  await press('위스키 · 43%미시음›');
  assert.deepEqual([get().st.page, get().st.detailId, get().st.detailNamed], ['detail', 'w_1', null]);
});

// ── 자리와 움직임 ──
const PHONES = [[320, 568, 48, 14], [360, 640, 48, 14], [375, 667, 48, 14], [360, 780, 48, 24], [402, 874, 69, 34], [430, 932, 69, 34], [440, 956, 72, 34]];

test('바다는 화면을 빈틈없이 채우고, 수평선은 언제나 화면 가운데쯤', () => {
  for (const [w, h, top, bottom] of PHONES) {
    const f = seaFrame(w, h, top, bottom);
    assert.ok(f.top <= 0 && f.top + f.height >= h - 0.01 && f.left <= 0.01, `${w}×${h}`);
    assert.ok(f.horizon > h * 0.42 && f.horizon < h * 0.72, `${w}×${h} 수평선 ${f.horizon}`);
  }
});

test('작은 화면에서도 글·별·버튼이 서로 겹치지 않는다', () => {
  for (const [w, h, top, bottom] of PHONES) {
    const L = welcomeLayout(w, h, top, bottom), at = `${w}×${h}`;
    const button1 = h - L.bottom - 52, button2 = button1 - 11 - 52;
    const asking = L.askingLine * 2, keys = Math.max(255, h * 0.4), lifted = h - keys - 16 - 52; // 키보드와, 그 위로 올라온 버튼
    assert.ok(L.middle >= top + 38 && Math.abs(L.middle + L.askingLine - h * 0.43) <= 1 && L.asking * 9 <= w - L.side * 2, `${at} 질문이 먼저 한가운데에`);
    assert.ok(L.question >= top + 30 && L.question < L.middle && L.rest < 0.75 && L.asking * L.rest >= 17.9, `${at} 위쪽 버튼 아래로 물러나며 작아져도 읽힌다`);
    assert.ok(L.name >= L.question + asking * L.rest + 12, `${at} 이름이 물러난 질문 아래`);
    assert.ok(L.name + L.nameLine + NAME_NOTE + 20 <= lifted, `${at} 이름 안내가 키보드 위 버튼과 겹치지 않는다`);
    assert.ok(L.nameSize > L.asking * L.rest * 1.8, `${at} 이름이 질문보다 훨씬 크다`);
    assert.ok(L.ask + 23 + 14 + L.titleLine * 2 <= button2, `${at} 첫 질문이 버튼 위`);
    assert.ok(L.star.y - 60 >= top && L.star.y < L.sea.horizon, `${at} 첫 별이 하늘에`);
    assert.ok(L.under >= L.star.y + 38 && L.under + 100 <= button1, `${at} 별 이름이 별과 버튼 사이`);
  }
});

test('별가루: 이름 자리에서 하늘로 흩어졌다가 별 자리로 모여 사라진다', () => {
  const from = { x: 80, y: 300, w: 240, h: 40 }, sky = { x: 10, y: 60, w: 380, h: 380 }, star = { x: 201, y: 260 };
  const motes = makeMotes(110, from, sky, star);
  assert.equal(motes.length, 110);
  const at = (m, t) => m.t.findIndex((v) => Math.abs(v - t) < 1e-9);
  for (const m of motes) {
    assert.ok(m.t.every((v, i) => Number.isFinite(v) && v >= 0 && v <= 2 && (!i || v > m.t[i - 1])), '보간할 시각은 늘 커져야 한다(네이티브 드라이버)');
    assert.ok(m.x.length === m.t.length && m.y.length === m.t.length && m.o.length === m.t.length);
    assert.ok(m.x[0] >= from.x && m.x[0] <= from.x + from.w && m.y[0] >= from.y && m.y[0] <= from.y + from.h);
    assert.equal(m.o[0], 0);
    const last = m.t.length - 1;
    assert.equal(m.o[last], 0);
    assert.ok(Math.hypot(m.x[last] - star.x, m.y[last] - star.y) < 4);
    const rest = m.t.findLastIndex((v) => v <= 1);
    assert.ok(m.x[rest] >= sky.x && m.x[rest] <= sky.x + sky.w && m.y[rest] >= sky.y && m.y[rest] <= sky.y + sky.h && at(m, 2) <= last);
  }
  assert.deepEqual(makeMotes(110, from, sky, star), motes, '늘 같은 모양');
  assert.ok(SCATTER_MS > GATHER_MS);
});
