// 라벨 스캔과 웹 검색은 로그인해야 쓸 수 있고, 계정마다 스캔은 하루, 웹 검색은 한 달 횟수가 있다 — 요청에 싣는 것, 거절 안내, 로그인하고 돌아오는 길.
// 실행: npm run test:state
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement } from 'react';
import { gate, loginBody, mockFetch, reply } from '../auth/helpers.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import * as camera from '../auth/stubs/expo-camera.mjs';
import * as browser from '../auth/stubs/expo-auth-session.mjs';
import { Platform } from '../auth/stubs/react-native.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_LINK_HOST = 'auth.example.com';
process.env.EXPO_PUBLIC_KAKAO_CLIENT_ID = 'kakao-rest-key';

const { button, findProps, mount, press, settle, text, type, unmount } = await import('./mount.mjs');
const { default: ScannerScreen } = await import('../../src/screens/ScannerScreen.tsx');
const { default: ScanResult } = await import('../../src/screens/ScanResult.tsx');
const { default: AuthScreen } = await import('../../src/screens/AuthScreen.tsx');
const { useBU } = await import('../../src/state/store.tsx');
const { openAuthPatch } = await import('../../src/state/authNav.ts');
const { recognizeImage, recognizeText, searchWeb } = await import('../../src/scan/recognizer.ts');
const { __resetAiConsentForTest, setAiConsent, setAiConsentScope } = await import('../../src/legal/aiConsent.ts');
const { clearSession, setSession } = await import('../../src/auth/session.ts');
const { BU } = await import('../../src/data/bottles.ts');
const { accountId, db } = await import('../../src/data/db.ts');
const { setLang } = await import('../../src/i18n/index.ts');

const LABEL = { brand: '없는 양조장', name: '첫 배치', category: '위스키', country: null, abv: null, confidence: 0.9, box: null };
const REC = { id: 'whisky_1260', iso: '826', cat: 'whisky', cl: 'light', abv: 40, n: 'Glenfiddich 12', at: 1 };
const MISS = { status: 'MISS' };
const expired = reply(401, { error: { code: 'invalid_access_token' } });
const user = { id: 'user-1', email: 'a@b.com', nickname: '밤산책' };

// 서버 — 경로별 답을 정하고, 나머지(동기화 등)는 빈 답을 준다
const serve = (over = {}) => mockFetch(async (req) => {
  if (over[req.path]) return over[req.path](req);
  if (req.path === '/v1/auth/email/login') return reply(200, loginBody({ user }));
  if (req.path === '/v1/auth/me') return reply(200, user);
  return reply(200, { items: [], results: [], next_cursor: null });
});
// 요청에 붙은 토큰(없으면 null)
const tokens = (calls, path) => calls.filter((c) => c.path === path).map((c) => c.headers.Authorization?.replace('Bearer ', '') ?? null);
// 화면 없이 로그인하고 AI 전송에 동의한 사람
async function member(over = {}) {
  await setSession(loginBody({ user, ...over }));
  await setAiConsentScope(user.id);
  await setAiConsent('granted');
}
async function logIn(get) {
  await act(async () => { get().set({ authEmail: user.email, authPassword: 'Password123!' }); });
  await act(async () => { await get().emailLogin(); });
  await settle();
}
// 로그인하지 않은 사람 — 예전 버전에서 남긴 기록이 하나 있다. 첫 화면으로 들어온 게스트는 이름이 없고, 로그인 화면에서 만든 게스트는 기기에 이름이 저장돼 있다
const GUESTS = { '첫 화면으로 들어온 게스트': null, '이름이 저장된 게스트': { name: 'Explorer 1234', joined: 1 } };
async function guest(profile, ...Screens) {
  if (profile) await db.setProfile(profile);
  await db.setTasted(accountId(profile ?? { ghost: true }), [REC]);
  return mount(...Screens);
}
// 앱(App.tsx)처럼 page 가 'auth' 일 때만 로그인 화면을 띄운다
const AuthPage = () => (useBU().st.page === 'auth' ? createElement(AuthScreen) : null);
const toScan = async (get) => { await act(async () => { get().set({ tab: 'scan' }); }); await settle(); };
const cameraView = () => findProps((p) => p.facing === 'back');

beforeEach(async () => {
  setLang('ko');
  await clearSession(); secure.__reset(); asyncStore.__reset(); camera.__reset(); browser.__reset(); __resetAiConsentForTest();
  BU.resetTasted([]); serve();
});
afterEach(async () => { await unmount(); BU.resetTasted([]); });

// ── 요청 ──

test('로그인했으면 이름 검색과 웹에서 찾기도 토큰을 붙여 보낸다 — 만료됐으면 갱신하고, 갱신하지 못하면 토큰 없이 보낸다', async () => {
  await member();
  let calls = serve({ '/lookup': () => reply(200, MISS) });
  await recognizeText('라가불린 16', null);
  await searchWeb('', LABEL);
  assert.deepEqual(tokens(calls, '/lookup'), ['ACCESS-1', 'ACCESS-1']);

  const lookup = (req) => (req.headers.Authorization === 'Bearer ACCESS-1' ? expired.clone() : reply(200, MISS));
  calls = serve({ '/lookup': lookup, '/v1/auth/refresh': () => reply(503, {}) });
  assert.equal((await recognizeText('라가불린 16', null)).error, undefined, '로그인 서버가 멈춰도 이름은 찾을 수 있다');
  assert.deepEqual(tokens(calls, '/lookup'), ['ACCESS-1', null]);

  calls = serve({ '/lookup': lookup, '/v1/auth/refresh': () => reply(200, loginBody({ access_token: 'ACCESS-2', user })) });
  assert.equal((await recognizeText('라가불린 16', null)).error, undefined);
  assert.deepEqual(tokens(calls, '/lookup'), ['ACCESS-1', 'ACCESS-2']);
});

test('로그인하지 않았으면 이름 검색은 토큰 없이 보내고, 찾는 사이에 로그아웃하면 다시 보내지 않는다', async () => {
  let calls = serve({ '/lookup': () => reply(200, MISS) });
  assert.equal((await recognizeText('라가불린 16', null)).error, undefined);
  assert.deepEqual(tokens(calls, '/lookup'), [null]);

  await member();
  calls = serve({ '/lookup': () => expired.clone(), '/v1/auth/refresh': async () => { await clearSession(); return reply(401, { error: { code: 'invalid_refresh_token' } }); } });
  assert.equal((await recognizeText('라가불린 16', null)).error, 'SESSION_CHANGED');
  assert.deepEqual(tokens(calls, '/lookup'), ['ACCESS-1']);
});

test('스캔을 거절한 이유를 구분한다 — 로그인 필요, 하루 횟수, 그리고 로그인했는데 토큰을 갱신하지 못한 경우', async () => {
  await setAiConsent('granted');
  serve({ '/scan_base64': () => reply(401, { error: { code: 'missing_access_token' } }) });
  assert.equal((await recognizeImage('B64')).error, 'LOGIN_REQUIRED');
  serve({ '/scan_base64': () => reply(429, { error: { code: 'rate_limit_exceeded' } }) });
  assert.equal((await recognizeImage('B64')).error, 'DAILY_LIMIT');

  await member();
  assert.equal((await recognizeImage('B64')).error, 'DAILY_LIMIT');
  const calls = serve({ '/v1/auth/refresh': () => reply(503, {}),
    '/scan_base64': (req) => (req.headers.Authorization ? expired.clone() : reply(401, { error: { code: 'missing_access_token' } })) });
  assert.equal((await recognizeImage('B64')).error, 'HTTP_401', '이미 로그인한 사람에게 로그인하라고 하지 않는다');
  assert.deepEqual(tokens(calls, '/scan_base64'), ['ACCESS-1', null]);
});

test('이름 검색은 도감에서만, 웹에서 찾기는 적은 이름(없으면 읽은 라벨)으로 웹에서만 찾는다', async () => {
  await member();
  const calls = serve({ '/lookup': () => reply(200, MISS) });
  await recognizeText(' 라가불린 16 ', null);
  await searchWeb(' 라가불린 16 ', LABEL);
  await searchWeb(' ', LABEL);
  assert.deepEqual(calls.map((c) => c.body), [
    { producer: '라가불린 16', web_search: false },
    { producer: '라가불린 16', web_search: true },
    { producer: '없는 양조장', expression: '첫 배치', category: '위스키', web_search: true },
  ]);
});

test('이번 달에 남은 웹 검색 횟수를 결과에 싣고, 웹에 없는 것과 찾아보지 못한 것을 구분한다', async () => {
  await member();
  let answer = { ...MISS, web_searches_left: 9 };
  serve({ '/lookup': () => reply(200, answer), '/scan_base64': () => reply(200, { extraction: {}, result: MISS, web_searches_left: 10 }) });
  const web = async () => { const { candidates, error, webLeft } = await searchWeb('', LABEL); return [candidates.length, error, webLeft]; };
  assert.equal((await recognizeImage('B64')).webLeft, 10);
  assert.equal((await recognizeText('없는 술', null)).webLeft, 9);
  assert.deepEqual(await web(), [0, undefined, 9]);
  answer = { ...MISS, web_skipped: 'monthly_limit', web_searches_left: 0 };
  assert.deepEqual(await web(), [0, 'MONTHLY_LIMIT', 0]);
  for (const web_skipped of ['unavailable', 'login_required']) {
    answer = { ...MISS, web_skipped, web_searches_left: 9 };
    assert.deepEqual(await web(), [0, 'WEB_UNAVAILABLE', 9], web_skipped);
  }
});

// ── 결과 창 ──

test('결과 창: 로그인이 필요하면 로그인으로 이어 주고, 하루 횟수를 다 썼으면 같은 사진을 다시 보내라고 하지 않는다', async () => {
  const get = await mount(ScanResult);
  const show = (scanResult) => act(async () => { get().set({ tab: 'scan', scanResultOn: true, photo: 'file:///cache/a.jpg', scanResult }); });
  const RETRY = '같은 사진으로 다시 시도';
  await show({ candidates: [], source: 'vlm', error: 'HTTP_500' });
  assert.ok(text().includes('인식 서버에 문제가 있어요') && button(RETRY));

  await show({ candidates: [], source: 'vlm', error: 'DAILY_LIMIT' });
  assert.ok(text().includes('오늘 쓸 수 있는 라벨 스캔을 모두 썼어요'));
  assert.ok(!text().includes('인식 서버에 문제가 있어요'));
  assert.equal(button(RETRY), null);
  assert.equal(button('로그인하기'), null);

  await show({ candidates: [], source: 'vlm', error: 'LOGIN_REQUIRED' });
  assert.ok(text().includes('라벨 스캔은 로그인하면 쓸 수 있어요'));
  assert.equal(button(RETRY), null);
  await press('로그인하기');
  assert.equal(get().st.scanResultOn, false);
  assert.equal(get().st.page, 'auth');
});

const WEB = '웹에서 찾기';
const NAME = '이름으로 찾기';
const FOUND = { status: 'ENRICHED', product: { id: 'user:web_1', name: '없는 술 첫 배치', category: '위스키', country: null, abv: 46 } };
// 도감에는 없는 술만 찾는 서버. 웹에서 찾을 때마다 남은 횟수가 준다
function serveWeb(left, onWeb) {
  const calls = serve({ '/lookup': ({ body }) => reply(200, { ...(body.web_search ? (left -= 1, onWeb) : MISS), web_searches_left: left }) });
  return () => calls.filter((c) => c.path === '/lookup').map((c) => c.body);
}
async function openResult(scanResult) {
  const get = await mount(ScanResult);
  await act(async () => { get().set({ tab: 'scan', scanResultOn: true, scanResult: { candidates: [], source: 'vlm', extract: LABEL, ...scanResult } }); });
  return get;
}
const typeName = async (name) => { await type(NAME, name); await settle(260); }; // 입력이 멎으면 도감에서 찾는다

test('결과 창: 이름을 적는 동안에는 도감에서만 찾고, 버튼을 눌러야 적은 이름을 웹에서 찾는다', async () => {
  await member();
  const lookups = serveWeb(10, FOUND);
  await openResult({ webLeft: 10 });
  assert.ok(text().includes('이번 달에 10번 남았어요'));
  await typeName('없는 술');
  await typeName('없는 술 첫');
  assert.deepEqual(lookups(), [{ producer: '없는 술', web_search: false }, { producer: '없는 술 첫', web_search: false }]);
  assert.ok(text().includes('도감에 이 이름의 바틀이 없어요. 이름을 고쳐 보거나 웹에서 찾아보세요.'));

  await press(WEB);
  assert.deepEqual(lookups().slice(2), [{ producer: '없는 술 첫', web_search: true }]);
  assert.ok(text().includes('없는 술 첫 배치') && text().includes('웹에서 찾은 바틀이에요'));
  assert.ok(text().includes('이번 달에 9번 남았어요'));
  assert.equal(button(WEB), null, '같은 이름으로 또 찾지 않는다');
  await typeName('다른 술');
  assert.ok(button(WEB));
  assert.ok(!text().includes('웹에서 찾은 바틀이에요'));
});

test('결과 창: 적은 이름이 없으면 읽은 라벨로 웹에서 찾고, 못 찾으면 보던 후보를 그대로 둔다', async () => {
  await member();
  const lookups = serveWeb(3, MISS);
  const get = await openResult({ candidates: [{ ...REC, score: 0.5 }], webLeft: 3 });
  await press(WEB);
  assert.deepEqual(lookups(), [{ producer: '없는 양조장', expression: '첫 배치', category: '위스키', web_search: true }]);
  assert.ok(text().includes('웹에서도 찾지 못했어요') && text().includes('이번 달에 2번 남았어요'));
  assert.deepEqual(get().st.scanResult.candidates.map((c) => c.id), [REC.id]);
});

test('결과 창: 웹 검색이 실패하면 다시 누를 수 있고, 이번 달 횟수를 다 쓰면 누를 수 없다', async () => {
  await member();
  serveWeb(2, { ...MISS, web_skipped: 'unavailable' });
  await openResult({ webLeft: 2 });
  await press(WEB);
  assert.ok(text().includes('지금은 웹에서 찾을 수 없어요. 잠시 뒤 다시 찾아 주세요. 이번 달에 1번 남았어요.'));
  await press(WEB);
  assert.ok(text().includes('지금은 웹에서 찾을 수 없어요. 이번 달 웹 검색을 모두 썼어요. 다음 달 1일부터 다시 쓸 수 있어요.'));
  assert.equal(button(WEB), null);
  await typeName('다른 술');
  assert.equal(button(WEB), null);
  assert.ok(text().includes('다른 이름으로 찾아보세요') && !text().includes('지금은 웹에서 찾을 수 없어요'));
});

test('결과 창: 다른 기기에서 횟수를 다 썼으면 누른 뒤에 알리고, AI 전송에 동의하지 않았으면 보내지 않는다', async () => {
  await member();
  serve({ '/lookup': () => reply(200, { ...MISS, web_skipped: 'monthly_limit', web_searches_left: 0 }) });
  const get = await openResult({ webLeft: 5 });
  await press(WEB);
  assert.ok(text().includes('이번 달 웹 검색을 모두 썼어요') && !text().includes('지금은 웹에서 찾을 수 없어요'));
  assert.equal(button(WEB), null);

  await setAiConsent('denied');
  const lookups = serveWeb(5, FOUND);
  await act(async () => { get().set((s) => ({ scanResult: { ...s.scanResult, webLeft: 5 } })); });
  await typeName('');
  await press(WEB);
  assert.deepEqual(lookups(), []);
  assert.ok(text().includes('설정에서 외부 AI 데이터 전송에 동의해 주세요'));
});

test('결과 창: 도감에서 찾는 중이거나 웹에서 찾는 중에는 누를 수 없고, 창을 닫으면 늦게 온 답을 버린다', async () => {
  await member();
  let wait = gate();
  serve({ '/lookup': async ({ body }) => { await wait.promise; return reply(200, body.web_search ? FOUND : MISS); } });
  const get = await openResult({ webLeft: 5 });
  await typeName('없는 술');
  assert.equal(button(WEB), null, '도감에 있는지 알기 전에 횟수를 쓰지 않는다');
  await act(async () => { wait.open(); });
  await settle();

  wait = gate();
  await press(WEB);
  assert.ok(text().includes('웹에서 찾고 있어요'));
  assert.equal(button('찾는 중…'), null);
  assert.equal(findProps((p) => p.accessibilityLabel === NAME).editable, false);
  await act(async () => { get().closeScanResult(); wait.open(); });
  await settle();
  assert.deepEqual(get().st.scanResult.candidates, []);
});

test('결과 창: 로그인하지 않았으면 웹에서 찾기와 직접 등록 대신 로그인을 안내한다', async () => {
  serve({ '/lookup': () => reply(200, { ...MISS, web_searches_left: 10 }) });
  const get = await openResult({ webLeft: 10 });
  assert.ok(text().includes('없는 양조장 첫 배치'));
  assert.deepEqual([button(WEB), button('직접 등록')], [null, null]);
  await typeName('없는 술');
  assert.equal(button(WEB), null);
  assert.ok(text().includes('도감에 이 이름의 바틀이 없어요. 로그인하면 웹에서도 찾아볼 수 있어요.'));
  assert.ok(!text().includes('번 남았어요'));
  await press('로그인하기');
  assert.deepEqual([get().st.scanResultOn, get().st.page], [false, 'auth']);
  await act(async () => { get().set({ page: null, scanResultOn: true, scanResult: { candidates: [], source: 'manual', extract: LABEL, error: 'LOOKUP_TIMEOUT' } }); });
  assert.ok(text().includes('잠시 후 다시 검색해 보세요') && !text().includes('직접 등록'));
});

// ── 스캔 화면 ──

test('스캔 화면: 로그인하지 않았으면 카메라 권한을 묻지 않고 로그인을 안내하며, 이름 검색은 그대로 쓸 수 있다', async () => {
  const get = await mount(ScannerScreen);
  await toScan(get);
  assert.ok(text().includes('라벨 스캔은 로그인하면 쓸 수 있어요'));
  assert.equal(camera.permissionCalls.length, 0);
  assert.equal(cameraView(), null);
  assert.equal(button('라벨 스캔'), null);
  assert.equal(button('사진첩'), null);
  await press('이름으로 검색하기');
  assert.deepEqual([get().st.tab, get().st.finding], ['find', 'name']);

  await toScan(get);
  await press('로그인하기');
  assert.equal(get().st.page, 'auth');
  await logIn(get);
  assert.equal(camera.permissionCalls.length, 0, '로그인 화면이 덮여 있는 동안에는 묻지 않는다');
  await act(async () => { get().set({ page: null }); });
  await settle();
  assert.equal(camera.permissionCalls.length, 1);
  assert.ok(cameraView() && button('라벨 스캔') && button('사진첩'));
  assert.ok(!text().includes('라벨 스캔은 로그인하면 쓸 수 있어요'));

  await act(async () => { get().logout(); });
  await settle();
  assert.equal(cameraView(), null, '로그아웃하면 켜져 있던 카메라도 닫는다');
  assert.ok(button('로그인하기'));
});

test('스캔 화면: 여기서 로그인한 새 계정이 온보딩으로 넘어갈 때는 카메라 권한을 묻지 않는다', async () => {
  browser.control.next = (req) => ({ type: 'success', params: { code: 'CODE', state: req.state }, url: 'https://auth.example.com/x' });
  serve({ '/v1/auth/oauth/kakao': () => reply(200, loginBody({ user })) });
  const get = await mount(ScannerScreen);
  await toScan(get);
  await press('로그인하기');
  await act(async () => { await get().socialLogin('kakao', user.nickname); });
  await settle();
  assert.deepEqual([get().st.profile.sub, get().st.welcome, get().st.tab, get().st.page], [user.id, 'sea', 'universe', null]);
  assert.equal(camera.permissionCalls.length, 0);
});

test('스캔 화면: 로그인하기 전에 남긴 기록이 있으면 계정으로 옮겨지지 않는다고 미리 알린다', async () => {
  const NOTE = '로그인하기 전에 남긴 시음 기록은 계정으로 옮겨지지 않아요';
  await toScan(await mount(ScannerScreen));
  assert.ok(text().includes('라벨 스캔은 로그인하면 쓸 수 있어요') && !text().includes(NOTE));
  await unmount();

  const get = await guest(null, ScannerScreen);
  await toScan(get);
  assert.ok(text().includes(NOTE));
  await logIn(get);
  assert.equal(BU.drunk.size, 0, '실제로 옮겨지지 않는다');
  assert.ok(!text().includes(NOTE));
});

test('스캔 화면: 세션만 사라진 계정(새 폰으로 옮긴 경우)은 로그인을 안내하되, 기록이 옮겨지지 않는다고는 하지 않는다', async () => {
  await db.setProfile({ name: user.nickname, sub: user.id, joined: 1 });
  await db.setTasted(user.id, [REC]);
  const get = await mount(ScannerScreen, AuthPage);
  await toScan(get);
  assert.deepEqual([get().st.profile.sub, BU.drunk.size], [user.id, 1]);
  assert.ok(!text().includes('시음 기록은 계정으로 옮겨지지 않아요'));
  await press('로그인하기');
  assert.equal(get().st.page, 'auth');
  await logIn(get);
  assert.deepEqual([get().st.page, BU.drunk.size], [null, 1]);
  assert.ok(button('라벨 스캔'));
});

// ── 로그인 화면 ──

for (const [who, profile] of Object.entries(GUESTS)) {
  test(`로그인 화면: ${who}가 로그인하면 닫히고, 열기 전 화면으로 돌아간다`, async () => {
    const get = await guest(profile, AuthPage);
    await toScan(get);
    await act(async () => { get().set(openAuthPatch); });
    await settle();
    assert.equal(get().st.page, 'auth', '게스트가 열어도 바로 닫히지 않는다');
    await logIn(get);
    assert.equal(get().st.profile.sub, user.id);
    assert.deepEqual([get().st.page, get().st.tab], [null, 'scan']);
  });

  test(`로그인 화면: ${who}가 다시 게스트로 둘러보기를 누르면 기록을 그대로 두고 닫힌다`, async () => {
    const get = await guest(profile, AuthPage);
    const before = get().st.profile;
    await toScan(get);
    await act(async () => { get().set(openAuthPatch); });
    await settle();
    await press('게스트로 둘러보기');
    assert.deepEqual([get().st.page, get().st.tab], [null, 'scan']);
    assert.deepEqual(get().st.profile, before);
    assert.deepEqual(BU.tastedList().map((r) => r.id), [REC.id]);
  });
}

test('결과 창: 글자를 치자마자 닫으면 닫힌 뒤에 찾지 않는다', async () => {
  await member();
  const lookups = serveWeb(10, FOUND), get = await openResult({ webLeft: 10 });
  await type(NAME, '없는 술');
  await act(async () => { get().closeScanResult(); }); // 창은 물러나는 동안 화면에 남아 있다
  await settle(300);
  assert.deepEqual(lookups(), []);
});

test('스캔 화면: 다른 탭으로 물러나는 동안 Android 에서는 카메라를 바로 거두고, iOS 에서는 멈춰 둔다', async (t) => {
  t.after(() => { Platform.OS = 'android'; });
  await member();
  await db.setProfile({ name: user.nickname, joined: 1, sub: user.id });
  const get = await mount(ScannerScreen);
  for (const [os, left] of [['android', null], ['ios', false]]) {
    Platform.OS = os;
    await toScan(get);
    assert.equal(cameraView().active, true, os);
    await act(async () => { get().set({ tab: 'atlas' }); });
    assert.equal(cameraView()?.active ?? null, left, os);
  }
});
