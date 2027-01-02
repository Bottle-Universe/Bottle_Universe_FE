// 가입 직후 온보딩과 바틀 길잡이 — 닉네임 → 맛 셋 → 내 우주에서 길잡이를 만나고, 누르면 탐색 탭. 길잡이 별(추천)의 카드도 여기서 본다.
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
const { default: FindScreen } = await import('../../src/screens/FindScreen.tsx');
const { ListBuddy } = await import('../../src/components/buddy/ListBuddy.tsx');
const { whereIs } = await import('../../src/components/buddy/spots.ts');
const { useBU } = await import('../../src/state/store.tsx');
const { backStep } = await import('../../src/state/useHardwareBack.ts');
const { BU } = await import('../../src/data/bottles.ts');
const { db, accountId } = await import('../../src/data/db.ts');
const { forgetGuides } = await import('../../src/data/guides.ts');
const { bus } = await import('../../src/lib/events.ts');
const { basicSections, pickSections } = await import('../../src/data/bottleGuide.ts');
const { catLine, plain } = await import('../../src/data/tastes.ts');
const { displayName, listName } = await import('../../src/data/names.ts');
const { clearEvents, readEvents } = await import('../../src/analytics/events.ts');
const { clearSession, setSession } = await import('../../src/auth/session.ts');
const { clearKept } = await import('../../src/catalog/kept.ts');
const { setLang } = await import('../../src/i18n/index.ts');
const { seaFrame } = await import('../../src/theme/seaFrame.ts');
const { NAME_NOTE, welcomeLayout } = await import('../../src/components/welcome/layout.ts');
const { hasMet } = await import('../../src/components/buddy/place.ts');
const { makeMotes } = await import('../../src/components/welcome/dustPath.ts');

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
// 고른 별 둘레에 떠 있는 속 빈 별(추천)의 수
const around = () => findProps((p) => p.showCatLines !== undefined)?.guides?.items.length ?? 0;
const steps = async () => { await settle(); return (await readEvents()).filter((e) => e.t === 'onboarding').map((e) => e.step); };
const OPEN_MS = 280; // 탐색 탭에서 열면 바다가 덮은 다음에 글이 뜬다
// 카카오로 시작해 이름을 정하는 데까지
async function signUp(get, name = '밤산책') {
  await act(async () => { await get().socialLogin('kakao'); });
  assert.ok(text().includes('이 우주의 주인은'));
  await act(async () => { get().set({ authName: name }); });
  await press('이 이름으로 할게요');
}

beforeEach(async () => {
  Platform.OS = 'ios'; setLang('ko');
  await clearSession(); secure.__reset(); asyncStore.__reset(); browser.__reset(); await clearEvents(); await clearKept();
  browser.control.next = (req) => ({ type: 'success', params: { code: 'CODE', state: req.state }, url: 'https://auth.example.com/x' });
  BU.resetTasted([]); forgetGuides(); serve(); server.record = async () => null; lists.rows = [];
});
afterEach(async () => { await unmount(); BU.resetTasted([]); setLang('ko'); });

test('새 계정은 앞 계정의 기록을 이어받지 않는다 — 기록을 아직 읽는 중에 남긴 별은 다 읽은 뒤에도 그대로 있다', async () => {
  const get = await mount(WelcomeScreen), reading = gate(), rec = (at) => ({ id: 'whisky_1260', iso: '826', cat: 'whisky', cl: 'light', abv: 40, n: 'Glenfiddich 12 year old', at });
  await act(async () => { get().markTasted(rec(1)); });
  asyncStore.hooks.onGet = (k) => (k === 'bu:tasted:user-밤산책' ? reading.promise : null);
  await signUp(get);
  assert.equal(BU.drunk.size, 0, '앞 계정의 기록은 바로 비운다');
  await press('건너뛰기');
  await act(async () => { get().markTasted(rec(2)); });
  reading.open();
  await settle(40);
  assert.deepEqual(BU.tastedList().map((r) => [r.id, r.at]), [['whisky_1260', 2]]);
  assert.deepEqual((await db.getTasted('user-밤산책')).map((r) => r.id), ['whisky_1260']);
});

// ── 맛 셋 → 내 우주 → 길잡이 → 탐색 탭 ──
const PICKS = ['sweet', 'fruity', 'floral_herbal'], NEW = { hidden: new Set(), tasted: [] };
const ENTER = '내 우주로 들어가기', OFFER = '어울리는 바틀을 골라 뒀어요\n저를 눌러 보세요!';
const TALK_MS = 700; // 앞 화면이 걷히고 길잡이가 말을 걸 때까지
// App.tsx 처럼 탐색 탭을 띄운다 — 그 위에 상세가 열려도 남아 있다
const Find = () => (useBU().st.tab === 'find' ? React.createElement(FindScreen) : null);
// 목록 한 줄의 접근성 이름
const rowName = ({ drink: d, why, had }) => [listName(d.names, d.cat), catLine(d), plain(why), had && '마셔 봤어요'].filter(Boolean).join(', ');
const rowsOf = (sections) => sections.flatMap((s) => s.rows);
const stored = (get) => db.getTastes(accountId(get().st.profile)).then(JSON.parse);
const goBack = (get) => act(async () => { assert.equal(backStep(get().st, get().set, () => {}), true); });
const ALL = [WelcomeScreen, UniverseScreen, Find, ListBuddy];
// 가입해서 단맛·과일향·꽃 허브를 고르고 내 우주에 들어가는 데까지, 거기서 길잡이를 눌러 탐색 탭을 여는 데까지
async function toSky(get, name) {
  await signUp(get, name);
  await act(async () => { get().set({ introOn: false }); });
  if (!button('단맛')) await settle(1560); // 움직임이 켜져 있으면 바다가 물러난 뒤에 맛의 별이 뜬다
  for (const taste of ['단맛', '과일향', '꽃·허브']) await press(taste);
  await press(ENTER);
}
const toList = async (get, name) => { await toSky(get, name); await press('바틀 길잡이'); };

test('새 계정: 이름을 정하면 바로 맛 고르기. 다시 누르면 취소되고, 셋이 이어지면 내 우주에서 길잡이가 말을 걸고, 누르면 탐색 탭이 그 맛에 어울리는 바틀을 보여 준다', async () => {
  const get = await mount(...ALL);
  assert.ok(!text().includes('이 우주의 주인은') && !text().includes('어떤 맛을'), '가입 전에는 아무것도 띄우지 않는다');
  await signUp(get);
  await act(async () => { get().set({ introOn: false }); });
  assert.deepEqual([get().st.profile.name, get().st.welcome], ['밤산책', 'sea']);
  assert.ok(!text().includes('기억에 남는') && !button('이전'), '다른 것은 묻지 않는다');
  assert.ok(text().includes('어떤 맛을 좋아하세요?') && text().includes('하늘에서 세 가지를 골라 주세요'));
  await press('단맛');
  assert.ok(text().includes('꿀이나 캐러멜 같은 단맛') && !text().includes('하늘에서 세 가지를'), '고르면 어떤 맛인지 쉬운 예를 보여 준다');
  await press('과일향');
  assert.ok(text().includes('사과나 복숭아, 베리 같은 향') && !text().includes('꿀이나 캐러멜') && !button(ENTER));
  await press('과일향');
  assert.ok(text().includes('두 가지 더 골라 주세요') && !text().includes('사과나 복숭아'), '빼면 몇 가지 남았는지로');
  await press('과일향');
  await press('꽃·허브');
  assert.ok(text().includes('꽃이나 풀잎 같은 향긋함') && button(ENTER));
  assert.equal(button('피트·스모크'), null, '넷째는 고를 수 없다');

  const go = button(ENTER);
  await act(async () => { go.onPress(); go.onPress(); });
  await settle();
  assert.deepEqual([get().st.page, get().st.tab, get().st.welcome, get().st.newcomer], [null, 'universe', null, true], '탐색 탭을 거치지 않는다');
  assert.ok(text().includes('밤산책의 우주') && !text().includes('셋이 이어졌어요'));
  assert.deepEqual(await stored(get), PICKS);
  assert.equal(BU.tastedList().length, 0, '골랐다고 기록하지 않는다');
  assert.deepEqual(await steps(), ['taste', 'done']);

  assert.equal(hasMet(), false, '새 계정에서는 아직 만나지 않았다');
  assert.ok(!text().includes('별 0개') && !button('라벨 스캔하기') && !button('이름으로 검색하기'), '빈 하늘에는 길잡이만 있다');
  await settle(TALK_MS);
  assert.ok(text().includes(OFFER) && hasMet(), '골라 둔 바틀이 있다고 말을 건다');
  await press('바틀 길잡이');
  assert.deepEqual([get().st.tab, get().st.page, get().st.finding, get().st.newcomer], ['find', null, null, false]);
  assert.ok(text().includes('단맛, 과일향, 꽃·허브에\n어울리는 바틀이에요!') && text().includes('좋아하는 맛으로 찾은 술'));
  for (const row of rowsOf(pickSections(PICKS, NEW))) assert.ok(button(rowName(row)), rowName(row));
});

test('고른 맛의 쉬운 예는 잠시 뒤 몇 가지 남았는지로 돌아간다. 이미 고른 맛으로 다시 열 때는 보여 주지 않는다', async () => {
  const get = await mount(...ALL), real = globalThis.setTimeout, later = () => settle(3600);
  await signUp(get);
  await act(async () => { get().set({ introOn: false }); });
  globalThis.setTimeout = (f, wait = 0, ...rest) => real(f, wait / 20, ...rest); // 기다리는 시간은 빨리 감는다
  try {
    await press('효모·흙');
    assert.ok(text().includes('갓 구운 빵이나 흙 같은 향'));
    await later();
    assert.ok(text().includes('두 가지 더 골라 주세요') && !text().includes('갓 구운 빵'));
    await press('산미'); await press('스파이시');
    assert.ok(text().includes('후추나 계피 같은 알싸한 향') && button(ENTER));
    await later();
    assert.ok(text().includes('셋이 이어졌어요') && button(ENTER));
  } finally { globalThis.setTimeout = real; }
  await press(ENTER);
  await press('바틀 길잡이');
  await press('맛 바꾸기');
  await settle(OPEN_MS);
  assert.ok(text().includes('셋이 이어졌어요') && !text().includes('같은 알싸한 향'));
});

test('탐색 탭에서 상세를 보고 오면 보던 목록 그대로고, 거기서 기록하면 우주에 별이 뜬다. 추천을 봤으니 하늘에서 다시 권하지 않는다', async () => {
  const [first] = rowsOf(pickSections(PICKS, NEW)).map((r) => r.drink);
  const record = (get) => act(async () => { get().registerTasting({ id: first.id, iso: first.iso, cat: first.cat, cl: first.cl, abv: first.abv, ...first.names, at: 1 }); });
  for (const [name, leave, tasted] of [['탭', (get) => act(async () => { get().set({ tab: 'universe' }); }), 0], ['뒤로가기', (get) => goBack(get), 0], ['기록', record, 1]]) {
    const get = await mount(...ALL);
    await toList(get, '밤산책' + tasted);
    assert.ok(button('맛 바꾸기') && !button(ENTER), name);
    await press('입문');
    const basic = rowsOf(basicSections(NEW))[0];
    await press(rowName(basic));
    assert.deepEqual([get().st.page, get().st.detailId, get().st.detailNamed, get().st.backTo], ['detail', basic.drink.id, basic.drink.id, null], name);
    await goBack(get);
    assert.deepEqual([get().st.page, get().st.tab], [null, 'find'], name);
    assert.ok(button(rowName(basic)) && text().includes('처음 마시기 좋은'), `${name}: 입문 목록 그대로`);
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
  assert.deepEqual([get().st.introOn, get().st.welcome, get().st.profile.name], [false, 'sea', '밤산책'], '맛 고르기');
  assert.ok(text().includes('어떤 맛을 좋아하세요?') && !text().includes('이 우주의 주인은'));

  await press('단맛');
  get = await restart(...ALL);
  assert.ok(get().st.welcome === 'sea' && text().includes('하늘에서 세 가지를 골라 주세요'), '다 고르기 전에 껐으면 처음부터 고른다');

  for (const taste of ['단맛', '과일향', '꽃·허브']) await press(taste);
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

test('건너뛰었으면 다시 묻지 않는다. 별이 생기면 온보딩도 거기까지라, 길잡이는 물러나 앉고 더 권하지 않는다', async () => {
  let get = await mount(...ALL);
  await signUp(get);
  await press('건너뛰기');
  get = await restart(...ALL);
  assert.deepEqual([get().st.profile.name, get().st.welcome], ['밤산책', null]);

  await act(async () => { await get().logout(); });
  await toSky(get, '새벽별');
  assert.equal(await db.getWelcome('user-새벽별'), 'guide');
  await act(async () => { get().markTasted({ id: 'whisky_1260', iso: '826', cat: 'whisky', cl: 'light', abv: 40, n: 'Glenfiddich 12 year old', at: 1 }); });
  await settle();
  assert.equal(await db.getWelcome('user-새벽별'), null);
  await settle(TALK_MS);
  assert.ok(button('바틀 길잡이') && !text().includes(OFFER));

  asyncStore.store.set('bu:welcome:user-새벽별', 'sky'); // 예전 앱에서 첫 별을 띄우다 만 계정
  get = await restart(...ALL);
  assert.deepEqual([get().st.profile.name, get().st.welcome, BU.drunk.size], ['새벽별', null, 1]);
});

test('온보딩을 하다 말고 다른 기기에서 별을 띄웠으면, 맛을 고른 뒤 바로 그 별이 있는 우주로 들어간다', async () => {
  const get = await mount(...ALL);
  await signUp(get);
  await act(async () => { get().set({ introOn: false }); get().markTasted({ id: 'whisky_1260', iso: '826', cat: 'whisky', cl: 'light', abv: 40, n: 'Glenfiddich 12 year old', at: 1 }); });
  for (const taste of ['단맛', '과일향', '꽃·허브']) await press(taste);
  await press(ENTER);
  assert.deepEqual([get().st.welcome, get().st.tastes, !!button('바틀 길잡이')], [null, PICKS, true]);
  assert.ok(text().includes('밤산책의 우주') && text().includes('별 1개'));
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

test('입문은 고른 맛과 상관없이 같은 목록. 주종만 골라 볼 수 있고, 상세를 보고 와도 그대로다', async () => {
  const get = await mount(...ALL);
  await toList(get);
  assert.ok(!text().includes('처음 마시기 좋은'));
  await press('입문');
  const basics = rowsOf(basicSections(NEW));
  assert.ok(text().includes('처음 마시기 좋은\n바틀을 모아 뒀어요!'));
  for (const row of basics) assert.ok(button(rowName(row)), rowName(row));

  await press('위스키');
  const [beer, whisky] = [basics[0], basics.at(-1)];
  assert.ok(button(rowName(whisky)) && !button(rowName(beer)));
  await press(rowName(whisky));
  await goBack(get);
  assert.ok(button(rowName(whisky)) && !button(rowName(beer)), '고른 주종도 그대로');
  await press('전체');
  assert.ok(button(rowName(beer)));
  await press('추천');
  assert.ok(!text().includes('처음 마시기 좋은') && text().includes('좋아하는 맛으로 찾은 술'));
});

test('탐색 탭에서 맛을 바꾸면 그 자리에서 목록과 길잡이의 말이 바뀐다. 바꾸다 말면 그대로', async () => {
  const get = await mount(...ALL);
  await toList(get);
  await press('맛 바꾸기');
  await settle(OPEN_MS);
  assert.ok(text().includes('셋이 이어졌어요') && button('닫기') && !button('건너뛰기') && !button('이전'), '고른 맛이 켜진 채로 열린다');
  await press('꽃·허브');
  await press('닫기');
  assert.deepEqual([get().st.welcome, get().st.tab, get().st.tastes], [null, 'find', PICKS]);

  await press('맛 바꾸기');
  await settle(OPEN_MS);
  await press('꽃·허브');
  await press('피트·스모크');
  assert.ok(!button(ENTER), '이미 내 우주에 있다');
  await press('추천 바틀 보기');
  assert.deepEqual([get().st.welcome, get().st.tab], [null, 'find']);
  assert.deepEqual(await stored(get), ['sweet', 'fruity', 'peat_smoky']);
  assert.ok(text().includes('단맛, 과일향, 피트·스모크에\n어울리는 바틀이에요!') && button(rowName(rowsOf(pickSections(['sweet', 'fruity', 'peat_smoky'], NEW))[0])));
});

test('맛을 고르지 않았으면 탐색 탭에서 길잡이가 묻고, 말풍선 아래의 버튼으로 고른다. 입문 바틀은 바로 볼 수 있다', async () => {
  const get = await mount(...ALL);
  await signUp(get);
  await act(async () => { get().set({ introOn: false }); });
  await press('건너뛰기');
  await press('바틀 길잡이');
  const ask = '좋아하는 맛을 알려 주면\n바틀을 골라 드릴게요';
  assert.ok(text().includes(ask) && text().includes('이런 술은 어때요?') && !button('맛 바꾸기') && !button('맛 고르기'), '아직 취향을 모르니 두루 좋은 술을 보여 준다');
  await press('입문');
  assert.ok(button(rowName(rowsOf(basicSections(NEW))[0])) && !button('맛 세 가지 고르기'));
  await press('추천');
  await press('맛 세 가지 고르기');
  await settle(OPEN_MS);
  for (const taste of ['견과·로스팅', '바디감', '오크·바닐라']) await press(taste);
  await press('추천 바틀 보기');
  assert.deepEqual([get().st.tab, get().st.tastes], ['find', ['nutty_roasted', 'body', 'oak_vanilla']]);
  assert.ok(text().includes('고르신 맛에\n어울리는 바틀이에요!') && !text().includes(ask) && !button('맛 세 가지 고르기') && button('맛 바꾸기'));
});

test('별이 생긴 뒤에도 바틀 길잡이는 하늘에 떠 있다. 별의 카드나 지구본을 볼 때는 물러난다', async () => {
  const get = await mount(...ALL);
  await toList(get);
  const [had, hide] = rowsOf(pickSections(PICKS, NEW)).map((r) => r.drink), easy = rowsOf(basicSections(NEW))[0].drink;
  await act(async () => { get().registerTasting({ id: had.id, iso: had.iso, cat: had.cat, cl: had.cl, abv: had.abv, ...had.names, at: 1 }); });
  await act(async () => { get().set({ birth: null }); });
  assert.ok(!button('바틀 길잡이'), '별의 카드가 열려 있다');
  await act(async () => { get().set({ sel: null, focus: null }); });
  assert.ok(button('바틀 길잡이') && !text().includes('바틀 길잡이'), '이름표 없이');
  assert.equal(button('내 우주 공유'), null, '영상을 만들지 못하는 기기에는 공유 버튼이 없다');
  await act(async () => { get().set({ uniMode: 'globe' }); });
  assert.ok(!button('바틀 길잡이'));
  await act(async () => { get().set({ uniMode: 'space' }); });

  // 추천에서는 마셔 본 술과 추천에서 뺀 술이 나오지 않는다. 입문 목록에는 마셔 본 술도 표시해 남겨 둔다
  await db.setRecoFeedback(accountId(get().st.profile), { [hide.id]: 'dislike' });
  await act(async () => { get().markTasted({ id: easy.id, iso: easy.iso, cat: easy.cat, cl: easy.cl, abv: easy.abv, ...easy.names, at: 2 }); });
  await press('바틀 길잡이');
  await settle();
  assert.ok(text().includes('드신 술과 고르신 맛을 보고\n골라 봤어요!'), '탐색 탭에서는 그대로 말을 건다');
  const listed = () => findProps((p) => p.data && p.onScroll).data.flatMap((x) => x.group.rows).map((r) => r.drink.id);
  assert.ok(listed().length >= 6 && ![had.id, hide.id, easy.id].some((id) => listed().includes(id)), `${listed()}`);
  await press('입문');
  assert.ok(text().includes('✦ 마셔 봤어요') && text().includes(displayName(easy.names)));

  await act(async () => { get().set({ tab: 'universe' }); });
  assert.ok(button('바틀 길잡이') && !text().includes('바틀 길잡이'));
  await act(async () => { get().unmarkTasted(had.id); get().unmarkTasted(easy.id); });
  await settle();
  assert.ok(button('바틀 길잡이') && text().includes('바틀 길잡이'), '별이 다시 없어지면 한가운데로 돌아온다');
});

test('길잡이는 탐색 탭까지 함께 갔다가, 우주로 돌아오면 하늘에 내려앉는다. 탐색 탭에서 기록했으면 별의 카드를 닫은 뒤에 날아오지 않는다', async () => {
  const still = AccessibilityInfo.isReduceMotionEnabled;
  AccessibilityInfo.isReduceMotionEnabled = async () => false;
  try {
    const get = await mount(...ALL), at = () => whereIs(get().st);
    await toSky(get);
    assert.deepEqual([get().st.tab, at()], ['universe', 'sky']);
    await press('바틀 길잡이');
    assert.deepEqual([get().st.tab, at()], ['find', 'list']);
    const [first] = rowsOf(pickSections(PICKS, NEW));
    await press(rowName(first));
    assert.deepEqual([get().st.page, at()], ['detail', 'list'], '상세를 보는 동안 탐색 탭에서 기다린다');
    await goBack(get);
    await goBack(get);
    assert.deepEqual([get().st.tab, get().st.homing, at()], ['universe', false, 'sky'], '다 내려앉으면 하늘의 길잡이가 이어 그린다');

    await press('바틀 길잡이');
    await press(rowName(first));
    const d = first.drink;
    await act(async () => { get().registerTasting({ id: d.id, iso: d.iso, cat: d.cat, cl: d.cl, abv: d.abv, ...d.names, at: 1 }); });
    assert.deepEqual([get().st.page, get().st.tab, get().st.homing, at()], [null, 'universe', false, 'sky']);
    await act(async () => { get().set({ birth: null, sel: null, focus: null }); });
    assert.ok(button('바틀 길잡이') && at() === 'sky');
  } finally { AccessibilityInfo.isReduceMotionEnabled = still; }
});

test('Android 뒤로가기: 온보딩의 맛 고르기는 첫 장면이라 가로채지 않고, 탐색 탭에서 열었으면 탐색 탭으로', async () => {
  const add = BackHandler.addEventListener, on = [];
  BackHandler.addEventListener = (_e, fn) => { on.push(fn); return { remove() { on.splice(on.indexOf(fn), 1); } }; };
  try {
    const get = await mount(...ALL);
    await signUp(get);
    await act(async () => { get().set({ introOn: false }); });
    await press('단맛');
    assert.equal(on.length, 0);
    for (const taste of ['과일향', '꽃·허브']) await press(taste);
    await press(ENTER);
    assert.deepEqual([get().st.page, get().st.welcome, on.length], [null, null, 0], '들어온 뒤에는 앱의 뒤로가기로 돌려준다');
    await press('바틀 길잡이');
    await press('맛 바꾸기');
    await settle(OPEN_MS);
    await act(async () => { assert.equal(on.at(-1)(), true); }); await settle();
    assert.deepEqual([get().st.tab, get().st.page, get().st.welcome], ['find', null, null]);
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

test('로그아웃한 채로 고른 맛과 추천에서 뺀 술은 앱을 다시 켜도 남는다. 새로 가입하면 이어받지 않는다', async () => {
  let get = await mount(...ALL);
  await toList(get, '밤산책');
  await act(async () => { await get().logout(); });
  await settle(40);
  await act(async () => { get().setTastes(PICKS); });
  await db.setHidden(accountId(get().st.profile), ['w_1'], true);
  await unmount();
  get = await mount(...ALL);
  await settle(60);
  const kept = async () => [get().st.tastes, Object.keys(await db.getRecoFeedback(accountId(get().st.profile)))];
  assert.deepEqual(await kept(), [PICKS, ['w_1']]);
  await signUp(get, '새벽별');
  await settle(40);
  assert.deepEqual(await kept(), [[], []]);
});

test('건너뛰면 바로 내 우주, 취소하면 가입 없이 로그인 화면으로', async () => {
  const get = await mount(WelcomeScreen);
  await signUp(get);
  await act(async () => { get().set({ tab: 'atlas' }); });
  await press('건너뛰기');
  assert.equal(get().st.welcome, null);
  assert.equal(get().st.tab, 'universe');
  assert.equal(text(), '');
  assert.deepEqual(await steps(), ['taste', 'skip']);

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
  // 여기는 Android — 'transparent' 로 두면 기본색(검정)으로 그려져 이름이 겹쳐 보이므로 거의 투명한 색을 쓴다
  assert.deepEqual([input.value, input.placeholder, styleOf(input).color, input.placeholderTextColor], ['밤산책', '누군가', 'rgba(255,255,255,0.01)', 'transparent']);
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

test('속 빈 별을 누르면 이유와 함께 카드가 뜨고, 상세에서도 이름을 가리지 않는다', async () => {
  serve({ '/v1/products/w_1': () => reply(200, { id: 'w_1', name: 'Beta', category: '위스키', abv: 43, origin: { country: '영국', iso: '826' }, is_active: true }) });
  const get = await signedIn(UniverseScreen);
  await act(async () => { get().registerTasting({ id: 'whisky_1260', iso: '826', cat: 'whisky', cl: 'light', abv: 40, n: 'Glenfiddich 12 year old', at: 1 }); });
  await act(async () => { get().set({ introOn: false, authReady: true, birth: null, sel: 'whisky_1260' }); });
  await settle(60);
  assert.deepEqual([around(), /비슷한 술|속 빈 별/.test(text())], [3, false], '하늘에 띄우기만 하고 카드에는 적지 않는다');
  await act(async () => { bus.emit('guide-select', { id: 'w_1' }); });
  await settle(40);
  assert.ok(text().includes('Beta') && text().includes('전체적인 맛의 균형이 비슷해요.'));
  await press('자세히');
  assert.equal(get().st.detailId, 'w_1');
  assert.equal(get().st.detailNamed, 'w_1');
  await act(async () => { get().openProduct({ id: 'w_2', name: 'Gamma', category: '위스키' }); });
  assert.equal(get().st.detailNamed, 'w_2', '스캔 기록이나 비슷한 바틀에서 연 술도');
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
  assert.ok(text().includes('아사히 슈퍼 드라이') && around() === 3, '별이 된 뒤에도 같은 이름이고, 둘레에 그 별의 추천이 뜬다');
  assert.ok(!button('마셔봤어요'), '추천 카드는 닫힌다');
});

// 별 하나와 그 둘레의 추천 셋(RECS)이 떠 있는 우주
async function withGuides() {
  const get = await signedIn(UniverseScreen);
  await act(async () => { get().registerTasting({ id: 'whisky_1260', iso: '826', cat: 'whisky', cl: 'light', abv: 40, n: 'Glenfiddich 12 year old', at: 1 }); });
  await act(async () => { get().set({ introOn: false, authReady: true, birth: null, sel: 'whisky_1260' }); });
  await settle(60);
  assert.equal(around(), 3);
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
    await unmount(); asyncStore.__reset(); BU.resetTasted([]); await clearKept();
  }
});

test('도감에서 숨긴 술은 우주로 돌아오면 추천에서 빠진다', async () => {
  const get = await withGuides();
  await act(async () => { get().set({ tab: 'atlas' }); });
  await db.setRecoFeedback(accountId(get().st.profile), { w_1: 'dislike' });
  await act(async () => { get().set({ tab: 'universe' }); });
  await settle(60);
  assert.equal(get().st.sel, 'whisky_1260');
  assert.equal(around(), 2);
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

test('작은 화면에서도 글과 버튼이 서로 겹치지 않는다', () => {
  for (const [w, h, top, bottom] of PHONES) {
    const L = welcomeLayout(w, h, top, bottom), at = `${w}×${h}`;
    const asking = L.askingLine * 2, keys = Math.max(255, h * 0.4), lifted = h - keys - 16 - 52; // 키보드와, 그 위로 올라온 버튼
    assert.ok(L.middle >= top + 38 && Math.abs(L.middle + L.askingLine - h * 0.43) <= 1 && L.asking * 9 <= w - L.side * 2, `${at} 질문이 먼저 한가운데에`);
    assert.ok(L.question >= top + 30 && L.question < L.middle && L.rest < 0.75 && L.asking * L.rest >= 17.9, `${at} 위쪽 버튼 아래로 물러나며 작아져도 읽힌다`);
    assert.ok(L.name >= L.question + asking * L.rest + 12, `${at} 이름이 물러난 질문 아래`);
    assert.ok(L.name + L.nameLine + NAME_NOTE + 20 <= lifted, `${at} 이름 안내가 키보드 위 버튼과 겹치지 않는다`);
    assert.ok(L.nameSize > L.asking * L.rest * 1.8, `${at} 이름이 질문보다 훨씬 크다`);
  }
});

test('별가루: 이름 자리에서 하늘로 흩어져 떠 있다', () => {
  const from = { x: 80, y: 300, w: 240, h: 40 }, sky = { x: 10, y: 60, w: 380, h: 380 };
  const motes = makeMotes(110, from, sky);
  assert.equal(motes.length, 110);
  for (const m of motes) {
    assert.ok(m.t.every((v, i) => Number.isFinite(v) && v >= 0 && v <= 1 && (!i || v > m.t[i - 1])), '보간할 시각은 늘 커져야 한다(네이티브 드라이버)');
    assert.ok(m.x.length === m.t.length && m.y.length === m.t.length && m.o.length === m.t.length);
    assert.ok(m.x[0] >= from.x && m.x[0] <= from.x + from.w && m.y[0] >= from.y && m.y[0] <= from.y + from.h);
    assert.equal(m.o[0], 0);
    const [x, y, o] = [m.x, m.y, m.o].map((v) => v.at(-1));
    assert.ok(x >= sky.x && x <= sky.x + sky.w && y >= sky.y && y <= sky.y + sky.h && o > 0.1);
  }
  assert.deepEqual(makeMotes(110, from, sky), motes, '늘 같은 모양');
});
