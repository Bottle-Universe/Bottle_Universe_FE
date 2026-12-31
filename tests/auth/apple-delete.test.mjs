// Apple 로그인(POST /v1/auth/oauth/apple) + 계정 삭제(DELETE /v1/auth/me) 계약 및 안전성 검증.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mockFetch, reply, loginBody, gate } from './helpers.mjs';
import * as secure from './stubs/expo-secure-store.mjs';
import * as asyncStore from './stubs/async-storage.mjs';
import * as apple from './stubs/expo-apple-authentication.mjs';
import * as cryptoStub from './stubs/expo-crypto.mjs';
import * as fsStub from './stubs/expo-file-system.mjs';
import { Platform } from './stubs/react-native.mjs';

process.env.EXPO_PUBLIC_AUTH_API_URL = 'https://api.test';
const {
  socialLogin,
  completeSocialSignup,
  deleteAccount,
  deleteAccountErrorAction,
  runAccountDeletion,
  recoverPendingDeletion,
  loadPendingDeletion,
  clearUnconfirmedDeletionForUser,
  discardUnconfirmedLocalData,
  trackTempFileUri,
  clearTrackedTempFilesMemory,
  getSessionSnapshot,
  runAuthExclusive,
  authorizedFetch,
  errorCode,
  errorMessage,
  signupTokenOf,
} = await import('../../src/auth/index.ts');
const { setAuthHttpTimeoutForTest } = await import('../../src/auth/api.ts');
const { clearSession, getSession, setSession } = await import('../../src/auth/session.ts');
const { db } = await import('../../src/data/db.ts');
const { track, readEvents, clearEvents } = await import('../../src/analytics/events.ts');
const { answers, photoBook } = await import('../../src/catalog/kept.ts');
const { setAiConsent, setAiConsentScope, getAiConsent, __resetAiConsentForTest } = await import('../../src/legal/aiConsent.ts');
const { setLang } = await import('../../src/i18n/index.ts');

const KEY = 'bu.auth.session.v1';

beforeEach(async () => {
  Platform.OS = 'ios';
  await clearSession();
  await clearEvents();
  clearTrackedTempFilesMemory();
  __resetAiConsentForTest();
  secure.__reset();
  asyncStore.__reset();
  apple.__reset();
  cryptoStub.__reset();
  fsStub.__reset();
});

test('Apple 로그인: getRandomBytesAsync 로 nonce 생성 후 SHA-256 해시 전달 → 백엔드엔 원문 nonce + snake_case 필드 전송', async () => {
  const calls = mockFetch(async () => reply(200, loginBody({ user: { id: 'apple-u1', email: null, nickname: 'AppleStar' } })));
  const session = await socialLogin('apple', 'AppleStar');

  assert.equal(cryptoStub.calls.some((c) => c.op === 'getRandomBytesAsync' && c.size === 32), true, '비동기 CSPRNG 사용');
  assert.equal(cryptoStub.calls.some((c) => c.op === 'getRandomBytes'), false, '동기 getRandomBytes 사용 금지');
  assert.equal(apple.calls.length, 1);
  assert.deepEqual(apple.calls[0].requestedScopes, [0, 1]);
  assert.equal(calls.length, 1);
  const c = calls[0];
  assert.equal(c.method, 'POST');
  assert.equal(c.path, '/v1/auth/oauth/apple');
  assert.equal(c.body.identity_token, 'APPLE-ID-TOKEN-1');
  assert.equal(c.body.authorization_code, 'APPLE-AUTH-CODE-1');
  assert.equal(c.body.full_name, 'MinGyu Lee');
  assert.equal(c.body.nickname, 'AppleStar');
  assert.equal(typeof c.body.nonce, 'string');
  assert.equal(c.body.nonce.length, 64);
  const expectedHash = createHash('sha256').update(c.body.nonce).digest('hex');
  assert.equal(apple.calls[0].nonce, expectedHash, 'Apple에는 SHA-256 해시, 백엔드에는 원문 nonce');
  assert.equal(session.user.nickname, 'AppleStar');
  assert.equal(getSession().accessToken, 'ACCESS-1');
});

test('Apple 로그인: fullName 폴백은 현재 가입 재시도(reauth) + 동일 Apple user(sub)일 때만 사용된다', async () => {
  let savedCache;
  let n = 0;
  const calls = mockFetch(async () => (n++ === 0 ? reply(422, { error: { code: 'nickname_required' } }) : reply(200, loginBody())));
  await assert.rejects(
    socialLogin('apple', undefined, { onAppleFullName: (cache) => { savedCache = cache; } }),
    (e) => errorCode(e) === 'nickname_required',
  );
  assert.deepEqual(savedCache, { user: 'apple-sub-1', fullName: 'MinGyu Lee' });

  apple.control.next = () => ({
    user: 'apple-sub-1',
    identityToken: 'APPLE-ID-TOKEN-2',
    authorizationCode: 'APPLE-AUTH-CODE-2',
    fullName: null,
    email: null,
  });
  await socialLogin('apple', 'MyNick', { reauth: true, appleFullName: savedCache });
  assert.equal(calls[1].body.full_name, 'MinGyu Lee');
  assert.equal(calls[1].body.nickname, 'MyNick');

  apple.control.next = () => ({
    user: 'apple-sub-2',
    identityToken: 'APPLE-ID-TOKEN-3',
    authorizationCode: 'APPLE-AUTH-CODE-3',
    fullName: null,
    email: null,
  });
  await socialLogin('apple', 'OtherNick', { reauth: true, appleFullName: savedCache });
  assert.equal(calls[2].body.full_name, undefined);

  apple.control.next = () => ({
    user: 'apple-sub-1',
    identityToken: 'APPLE-ID-TOKEN-4',
    authorizationCode: 'APPLE-AUTH-CODE-4',
    fullName: null,
    email: null,
  });
  await socialLogin('apple', 'FreshNick', { appleFullName: savedCache });
  assert.equal(calls[3].body.full_name, undefined);
});

test('Apple 로그인: 사용자 취소(ERR_REQUEST_CANCELED) → cancelled, 백엔드 호출 없음', async () => {
  const calls = mockFetch(async () => reply(200, loginBody()));
  apple.control.next = () => { const e = new Error('canceled'); e.code = 'ERR_REQUEST_CANCELED'; throw e; };
  await assert.rejects(socialLogin('apple'), (e) => errorCode(e) === 'cancelled');
  assert.equal(calls.length, 0);
});

test('Apple 로그인: Android/Web에서는 config_missing 거부', async () => {
  Platform.OS = 'android';
  await assert.rejects(socialLogin('apple'), (e) => errorCode(e) === 'config_missing');
});

test('계정 삭제: DELETE /v1/auth/me 204 → SecureStore 세션 제거', async () => {
  await setSession(loginBody());
  const calls = mockFetch(async () => new Response(null, { status: 204 }));
  await deleteAccount();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'DELETE');
  assert.equal(calls[0].path, '/v1/auth/me');
  assert.equal(calls[0].headers.Authorization, 'Bearer ACCESS-1');
  assert.equal(calls[0].body, undefined);
  assert.equal(getSession(), null);
  assert.equal(secure.store.has(KEY), false);
});

test('계정 삭제: 401 invalid_access_token 시 1회 refresh 후 재시도 성공(204)', async () => {
  await setSession(loginBody());
  const calls = mockFetch(async (req) => {
    if (req.path === '/v1/auth/me' && req.headers.Authorization === 'Bearer ACCESS-1') {
      return reply(401, { error: { code: 'invalid_access_token' } });
    }
    if (req.path === '/v1/auth/refresh') {
      return reply(200, loginBody({ access_token: 'ACCESS-2', refresh_token: 'REFRESH-2' }));
    }
    if (req.path === '/v1/auth/me' && req.headers.Authorization === 'Bearer ACCESS-2') {
      return new Response(null, { status: 204 });
    }
    return reply(500, {});
  });
  await deleteAccount();
  assert.equal(calls.length, 3);
  assert.equal(getSession(), null);
});

test('계정 삭제: 503 provider_revoke_failed 시 공급자 중립 문구·재시도 액션 제공하고 계정 보존', async () => {
  await setSession(loginBody());
  const calls = mockFetch(async () => reply(503, { error: { code: 'provider_revoke_failed' } }));
  const snap = getSessionSnapshot();
  await assert.rejects(runAccountDeletion(snap, { accountId: snap.userId }), (e) => {
    assert.equal(errorCode(e), 'provider_revoke_failed');
    assert.equal(deleteAccountErrorAction(e), 'retry');
    setLang('ko');
    const ko = errorMessage(e);
    assert.match(ko, /연결된 로그인 서비스/);
    assert.ok(!ko.includes('Apple'), 'Kakao 도 503 을 내므로 공급자 중립 문구');
    setLang('en');
    const en = errorMessage(e);
    assert.match(en, /linked sign-in service/i);
    assert.ok(!en.includes('Apple'));
    return true;
  });
  assert.equal(calls.length, 1);
  assert.equal(getSession()?.accessToken, 'ACCESS-1');
  assert.equal(secure.store.has(KEY), true);
  assert.equal(await loadPendingDeletion(), null);
});

test('계정 삭제: 500 provider_revoke_misconfigured 시 자동 재시도 없이 고객센터 액션·한/영 문구를 제공하고 계정을 보존한다', async () => {
  const uid = 'user-misconfig';
  await setSession(loginBody({ user: { id: uid, email: 'm@b.com', nickname: 'Misconfig' } }));
  await db.setTasted(uid, [{ id: 'beer_0290', iso: '276', cat: 'beer', cl: 'belgian', abv: 12, n: 'Aventinus' }]);
  const calls = mockFetch(async () => reply(500, { error: { code: 'provider_revoke_misconfigured', message: 'missing key' } }));
  const snap = getSessionSnapshot();
  await assert.rejects(runAccountDeletion(snap, { accountId: uid }), (e) => {
    assert.equal(errorCode(e), 'provider_revoke_misconfigured');
    assert.equal(deleteAccountErrorAction(e), 'support');
    setLang('ko');
    assert.match(errorMessage(e), /고객센터/);
    setLang('en');
    assert.match(errorMessage(e), /contact support/i);
    return true;
  });
  assert.equal(calls.length, 1);
  assert.equal(getSession()?.user.id, uid);
  assert.equal(secure.store.has(KEY), true);
  assert.equal((await db.getTasted(uid)).length, 1);
  assert.equal(await loadPendingDeletion(), null);
});

// ── 2차 리뷰 1번: 정확히 204 만 정리를 일으키고, 만료 401/응답 미확인은 절대 로컬 데이터를 지우지 않는다 ──

test('[2차 1번] 204 가 아닌 2xx(예: 200 OK)는 삭제 완료로 인정하지 않고 로컬 데이터를 보존한다', async () => {
  const uid = 'user-200-not-204';
  await setSession(loginBody({ user: { id: uid, email: 'a@b.com', nickname: 'Not204' } }));
  await setAiConsentScope(uid);
  await setAiConsent('granted');
  await db.setProfile({ name: 'Not204', joined: 1, sub: uid });
  await db.setTasted(uid, [{ id: 'beer_0290', iso: '276', cat: 'beer', cl: 'belgian', abv: 12, n: 'Aventinus' }]);
  fsStub.files.add('file:///tmp/keep-me.jpg');
  await trackTempFileUri(uid, 'file:///tmp/keep-me.jpg');

  // 프록시/포털이 200 OK 를 돌려준 상황
  mockFetch(async () => reply(200, { ok: true }));
  await assert.rejects(runAccountDeletion(getSessionSnapshot(), { accountId: uid }), (e) => errorCode(e) === 'internal_server_error');

  assert.equal(getSession()?.user.id, uid);
  assert.equal((await db.getTasted(uid)).length, 1, '204 가 아니므로 시음 기록 보존');
  assert.equal(getAiConsent(), 'granted');
  assert.equal(fsStub.files.has('file:///tmp/keep-me.jpg'), true);
  assert.equal(await loadPendingDeletion(), null);
});

test('[2차 1번] 만료 401/invalid_refresh_token 은 절대 로컬 정리를 일으키지 않는다(직접 시도·재시도·재시작 모두)', async () => {
  const uid = 'user-expired-401';
  await setSession(loginBody({ access_token: 'ACC-EXP', refresh_token: 'REF-EXP', user: { id: uid, email: 'e@b.com', nickname: 'Expired' } }));
  await setAiConsentScope(uid);
  await setAiConsent('granted');
  await db.setProfile({ name: 'Expired', joined: 1, sub: uid });
  await db.setTasted(uid, [{ id: 'beer_0290', iso: '276', cat: 'beer', cl: 'belgian', abv: 12, n: 'Aventinus' }]);
  await db.setRecoFeedback(uid, { beer_0290: 'like' });
  fsStub.files.add('file:///tmp/expired-photo.jpg');
  await trackTempFileUri(uid, 'file:///tmp/expired-photo.jpg');

  // 1) 네트워크 오류(응답 미확인) → deletion_unconfirmed, 로컬 데이터 100% 보존
  mockFetch(async () => new TypeError('network dropped'));
  await assert.rejects(runAccountDeletion(getSessionSnapshot(), { accountId: uid }), (e) => {
    assert.equal(errorCode(e), 'deletion_unconfirmed');
    assert.equal(deleteAccountErrorAction(e), 'unconfirmed');
    return true;
  });
  assert.equal((await loadPendingDeletion())?.stage, 'unconfirmed');
  assert.equal((await db.getTasted(uid)).length, 1);

  // 2) 앱 재시작(recoverPendingDeletion)에서 /v1/auth/me 401 + refresh invalid_refresh_token → 삭제 추정 금지, 로컬 데이터 보존
  mockFetch(async (req) => {
    if (req.path === '/v1/auth/me') return reply(401, { error: { code: 'invalid_access_token' } });
    if (req.path === '/v1/auth/refresh') return reply(401, { error: { code: 'invalid_refresh_token' } });
    return reply(500, {});
  });
  const rec = await recoverPendingDeletion();
  assert.equal(rec.status, 'unconfirmed');
  assert.equal((await db.getTasted(uid)).length, 1, '만료 401 로 로컬 시음 기록이 지워지면 안 됨');
  assert.deepEqual(await db.getRecoFeedback(uid), { beer_0290: 'like' });
  assert.equal(fsStub.files.has('file:///tmp/expired-photo.jpg'), true);

  // 3) 같은 계정으로 다시 로그인되면 서버 계정이 살아 있으므로 unconfirmed 해제
  assert.equal(await clearUnconfirmedDeletionForUser(uid), true);
  assert.equal(await loadPendingDeletion(), null);

  // 4) 일반 만료 세션에서 탈퇴 요청 시 401/invalid_refresh_token → 로컬 데이터 보존
  await setSession(loginBody({ access_token: 'ACC-EXP2', refresh_token: 'REF-EXP2', user: { id: uid, email: 'e@b.com', nickname: 'Expired' } }));
  await assert.rejects(runAccountDeletion(getSessionSnapshot(), { accountId: uid }), (e) => errorCode(e) === 'invalid_refresh_token');
  assert.equal((await db.getTasted(uid)).length, 1, '일반 만료 401 에서도 로컬 데이터 보존');
});

test('[2차 1번] 응답 미확인 상태에서 사용자가 직접 기기 데이터 삭제를 선택한 경우에만 로컬 정리 실행', async () => {
  const uid = 'user-manual-discard';
  await setSession(loginBody({ user: { id: uid, email: 'd@b.com', nickname: 'Discard' } }));
  await setAiConsentScope(uid);
  await setAiConsent('granted');
  await db.setProfile({ name: 'Discard', joined: 1, sub: uid });
  await db.setTasted(uid, [{ id: 'beer_0290', iso: '276', cat: 'beer', cl: 'belgian', abv: 12, n: 'Aventinus' }]);
  fsStub.files.add('file:///tmp/manual-discard.jpg');
  await trackTempFileUri(uid, 'file:///tmp/manual-discard.jpg');

  mockFetch(async () => new TypeError('timeout'));
  await assert.rejects(runAccountDeletion(getSessionSnapshot(), { accountId: uid }), (e) => errorCode(e) === 'deletion_unconfirmed');
  assert.equal((await db.getTasted(uid)).length, 1);

  const clean = await discardUnconfirmedLocalData(uid);
  assert.equal(clean.complete, true);
  assert.equal(clean.clearedActiveSession, true);
  assert.deepEqual(await db.getTasted(uid), []);
  assert.equal(await db.getProfile(), null);
  assert.equal(fsStub.files.has('file:///tmp/manual-discard.jpg'), false);
  assert.equal(await loadPendingDeletion(), null);
});

// ── 2차 리뷰 2번: 계정 경합 시 타 계정의 세션·공용 자원 보호 ──

test('[2차 2번] 확인 후 다른 계정으로 전환되면 DELETE 를 전송하지 않고 session_changed 로 중단한다', async () => {
  await setSession(loginBody({ access_token: 'ACC-A', user: { id: 'user-A', email: 'a@b.com', nickname: 'UserA' } }));
  const confirmedA = getSessionSnapshot();

  await clearSession();
  await setSession(loginBody({ access_token: 'ACC-B', user: { id: 'user-B', email: 'b@b.com', nickname: 'UserB' } }));

  const calls = mockFetch(async () => new Response(null, { status: 204 }));
  await assert.rejects(runAccountDeletion(confirmedA, { accountId: 'user-A' }), (e) => errorCode(e) === 'session_changed');
  assert.equal(calls.length, 0);
  assert.equal(getSession()?.user.id, 'user-B');
});

test('[2차 2번 + 원칙 A] A 의 DELETE 진행 중 B 로그인이 도착하면 직렬 큐로 순차 실행되어 A 정리 후 B 세션·기록이 보존된다', async () => {
  await setSession(loginBody({ access_token: 'ACC-A', user: { id: 'user-A', email: 'a@b.com', nickname: 'UserA' } }));
  await setAiConsentScope('user-A');
  await setAiConsent('granted');
  await db.setProfile({ name: 'UserA', joined: 1, sub: 'user-A' });
  await db.setTasted('user-A', [{ id: 'beer_0290', iso: '276', cat: 'beer', cl: 'belgian', abv: 12, n: 'Aventinus' }]);
  fsStub.files.add('file:///tmp/a-photo.jpg');
  await trackTempFileUri('user-A', 'file:///tmp/a-photo.jpg');
  const confirmedA = getSessionSnapshot();

  const g = gate();
  mockFetch(async (req) => {
    if (req.method === 'DELETE' && req.path === '/v1/auth/me') {
      await g.promise;
      return new Response(null, { status: 204 });
    }
    return reply(500, {});
  });

  const delPromise = runAccountDeletion(confirmedA, { accountId: 'user-A' });
  await new Promise((r) => setTimeout(r, 10));

  // DELETE 가 직렬 큐를 잡은 상태에서 B 로그인 요청이 도착 → A 완료 뒤 순차 실행
  const loginB = setSession(loginBody({ access_token: 'ACC-B', user: { id: 'user-B', email: 'b@b.com', nickname: 'UserB' } }));
  const consentB = setAiConsentScope('user-B').then(() => setAiConsent('granted'));

  g.open();
  const [res] = await Promise.all([delPromise, loginB, consentB]);
  assert.equal(res.deletedUserId, 'user-A');
  assert.equal(res.clearedActiveSession, true);
  assert.equal(getSession()?.user.id, 'user-B', '직렬 실행 후 B 세션 보존');
  assert.equal(getAiConsent(), 'granted', '직렬 실행 후 B AI 동의 보존');
  assert.deepEqual(await db.getTasted('user-A'), []);
  assert.equal(fsStub.files.has('file:///tmp/a-photo.jpg'), false);
  assert.equal(asyncStore.store.has('bu:ai-consent:v2:user:user-A'), false);
});

// ── 2차 리뷰 3번: 탈퇴 상태 영속 실패 시 DELETE 차단 + 계정별 영속 임시파일 재시작 정리 ──

test('[2차 3번] 탈퇴 진행 상태 저장이 실패하면 DELETE 를 보내지 않고 storage_error 를 반환한다', async () => {
  await setSession(loginBody({ user: { id: 'user-store-fail', email: 's@b.com', nickname: 'StoreFail' } }));
  asyncStore.failSetKeys.add('bu:pending-account-deletion:v1');

  const calls = mockFetch(async () => new Response(null, { status: 204 }));
  await assert.rejects(
    runAccountDeletion(getSessionSnapshot(), { accountId: 'user-store-fail' }),
    (e) => errorCode(e) === 'storage_error',
  );
  assert.equal(calls.length, 0, '저장 실패 시 DELETE 요청을 보내면 안 됨');
  assert.equal(getSession()?.user.id, 'user-store-fail');
});

test('[2차 3번] 204 이후 저장소/임시파일 삭제 실패 시 cleanup 미완료로 남기고 재시작(메모리 초기화) 후에도 영속 임시파일까지 정리한다', async () => {
  const uid = 'user-retry-clean';
  await setSession(loginBody({ access_token: 'ACC-R', user: { id: uid, email: 'r@b.com', nickname: 'Retry' } }));
  await setAiConsentScope(uid);
  await setAiConsent('granted');
  await db.setProfile({ name: 'Retry', joined: 1, sub: uid });
  await db.setTasted(uid, [{ id: 'beer_0290', iso: '276', cat: 'beer', cl: 'belgian', abv: 12, n: 'Aventinus' }]);
  track('register', { id: 'beer_0290' });
  await new Promise((r) => setTimeout(r, 10));
  fsStub.files.add('file:///tmp/stuck-capture.jpg');
  await trackTempFileUri(uid, 'file:///tmp/stuck-capture.jpg');
  for (const [key, kept] of [['bu:photos', photoBook], ['bu:answers', answers]]) { kept.put('p:beer_0290', 'x'); asyncStore.store.set(key, '[]'); } // 찾아본 상품

  secure.control.failDelete = true;
  asyncStore.failRemoveKeys.add(`bu:tasted:${uid}`); asyncStore.failRemoveKeys.add('bu:photos');
  fsStub.failDelete.add('file:///tmp/stuck-capture.jpg');

  mockFetch(async () => new Response(null, { status: 204 }));
  const res = await runAccountDeletion(getSessionSnapshot(), { accountId: uid });
  assert.equal(res.cleanupComplete, false);
  assert.equal((await loadPendingDeletion())?.stage, 'server_confirmed');

  // 앱 재시작 시뮬레이션: 메모리 임시파일 캐시 비워도 AsyncStorage 의 계정별 목록으로 복구 정리
  clearTrackedTempFilesMemory();
  secure.control.failDelete = false;
  asyncStore.failRemoveKeys.clear();
  fsStub.failDelete.clear();

  const rec = await recoverPendingDeletion();
  assert.equal(rec.status, 'cleaned');
  assert.equal(rec.cleanupComplete, true);
  assert.equal(secure.store.has(KEY), false);
  assert.deepEqual(await db.getTasted(uid), []);
  assert.deepEqual(await readEvents(), []);
  assert.equal(asyncStore.store.has('bu:events'), false);
  assert.deepEqual([asyncStore.store.has('bu:photos'), asyncStore.store.has('bu:answers'), photoBook.get('p:beer_0290'), answers.get('p:beer_0290')], [false, false, null, null]);
  assert.equal(asyncStore.store.has(`bu:ai-consent:v2:user:${uid}`), false);
  assert.equal(fsStub.files.has('file:///tmp/stuck-capture.jpg'), false);
  assert.equal(asyncStore.store.has(`bu:temp-files:v1:${uid}`), false);
  assert.equal(await loadPendingDeletion(), null);
});

test('db.clearAccountData: 해당 계정의 프로필·시음·동기화큐·피드백 키를 모두 삭제', async () => {
  const uid = 'u-del-1';
  await db.setProfile({ name: 'Tester', joined: 1, sub: uid, provider: 'apple' });
  await db.setTasted(uid, [{ id: 'beer_0290', iso: '276', cat: 'beer', cl: 'belgian', abv: 12, n: 'Aventinus' }]);
  await db.addLocalOnly(uid, ['user:1']);
  await db.addRemoved(uid, ['beer_0290']);
  await db.setRecoFeedback(uid, { beer_0290: 'like' });
  await db.setLike(uid, 'beer_0290', true);

  await db.clearAccountData(uid);
  assert.equal(await db.getProfile(), null);
  assert.deepEqual(await db.getTasted(uid), []);
  assert.equal((await db.getLocalOnly(uid)).size, 0);
  assert.equal((await db.getRemoved(uid)).size, 0);
  assert.deepEqual(await db.getRecoFeedback(uid), {});
  assert.deepEqual(await db.getLikes(uid), {});
});

test('소셜 가입 1회 로그인: 422 nickname_required 의 signup_token 추출 후 POST /v1/auth/oauth/complete 로 재로그인 없이 완료', async () => {
  const calls = mockFetch(async (req) => {
    if (req.path === '/v1/auth/oauth/apple') {
      return reply(422, { error: { code: 'nickname_required', message: 'nickname required', signup_token: 'SIGNUP-TOK-1' } });
    }
    if (req.path === '/v1/auth/oauth/complete') {
      return reply(200, loginBody({ user: { id: 'apple-u2', email: null, nickname: 'OneShotNick' } }));
    }
    return reply(500, {});
  });

  let tok = null;
  await assert.rejects(socialLogin('apple'), (e) => {
    assert.equal(errorCode(e), 'nickname_required');
    tok = signupTokenOf(e);
    return true;
  });
  assert.equal(tok, 'SIGNUP-TOK-1');
  assert.equal(apple.calls.length, 1);

  const session = await completeSocialSignup(tok, '  OneShotNick  ');
  assert.equal(apple.calls.length, 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].method, 'POST');
  assert.equal(calls[1].path, '/v1/auth/oauth/complete');
  assert.deepEqual(calls[1].body, { signup_token: 'SIGNUP-TOK-1', nickname: 'OneShotNick' });
  assert.equal(session.user.nickname, 'OneShotNick');
  assert.equal(getSession().accessToken, 'ACCESS-1');
});

test('소셜 가입 완료: 만료된 signup_token 은 invalid_or_expired_signup_token 매핑', async () => {
  mockFetch(async () => reply(401, { error: { code: 'invalid_or_expired_signup_token', message: 'expired' } }));
  await assert.rejects(completeSocialSignup('EXPIRED-TOK', 'ValidNick'), (e) => {
    assert.equal(errorCode(e), 'invalid_or_expired_signup_token');
    assert.ok(errorMessage(e).length > 0);
    return true;
  });
});

test('Apple 로그인 및 /v1/auth/oauth/complete 409 account_exists_with_different_method: 가용 수단 교집합·불가 시 지원 안내·세션/토큰 미저장', async () => {
  const { errorNeedsSupport } = await import('../../src/auth/index.ts');
  setLang('ko');
  try {
    // 1) POST /v1/auth/oauth/apple 직접 409 — EMAIL_AUTH_ENABLED=false 이므로 email 제외, 카카오만 안내
    mockFetch(async () => reply(409, {
      error: {
        code: 'account_exists_with_different_method',
        message: 'RAW_APPLE_SERVER_MSG',
        existing_providers: ['email', 'kakao'],
      },
    }));
    await assert.rejects(socialLogin('apple'), (e) => {
      assert.equal(errorCode(e), 'account_exists_with_different_method');
      assert.equal(e.message, 'account_exists_with_different_method');
      assert.deepEqual(e.existingProviders, ['email', 'kakao']);
      assert.equal(errorMessage(e), '이미 카카오로 가입된 계정이 있어요. 기존 로그인 방식으로 다시 로그인해 주세요.');
      assert.equal(errorNeedsSupport(e), false);
      return true;
    });
    assert.equal(getSession(), null);
    assert.equal(secure.store.has(KEY), false);

    // 2) POST /v1/auth/oauth/apple 직접 409 — email 전용(현재 빌드 비활성) → 지원 안내
    mockFetch(async () => reply(409, {
      error: {
        code: 'account_exists_with_different_method',
        message: 'RAW_EMAIL_ONLY_MSG',
        existing_providers: ['email'],
      },
    }));
    await assert.rejects(socialLogin('apple'), (e) => {
      assert.equal(errorCode(e), 'account_exists_with_different_method');
      assert.equal(e.message, 'account_exists_with_different_method');
      assert.equal(
        errorMessage(e),
        '이미 다른 방식으로 가입된 계정이 있어요. 지금 앱에서는 해당 방식으로 로그인할 수 없어요. 고객지원으로 문의해 주세요.',
      );
      assert.equal(errorNeedsSupport(e), true);
      return true;
    });
    assert.equal(getSession(), null);
    assert.equal(secure.store.has(KEY), false);

    // 3) POST /v1/auth/oauth/complete 409 (알 수 없는 값만 있는 경우 일반 폴백 문구)
    mockFetch(async () => reply(409, {
      error: {
        code: 'account_exists_with_different_method',
        message: 'already exists',
        existing_providers: ['unknown_provider'],
      },
    }));
    await assert.rejects(completeSocialSignup('SIGNUP-TOK-2', 'ValidNick'), (e) => {
      assert.equal(errorCode(e), 'account_exists_with_different_method');
      assert.equal(e.message, 'account_exists_with_different_method');
      assert.deepEqual(e.existingProviders, []);
      assert.equal(errorMessage(e), '이미 다른 방식으로 가입된 계정이 있어요. 기존 로그인 방식으로 다시 로그인해 주세요.');
      assert.equal(errorNeedsSupport(e), false);
      return true;
    });
    assert.equal(getSession(), null);
    assert.equal(secure.store.has(KEY), false);
  } finally {
    setLang('en');
  }
});

// ── 구조 단순화(원칙 A·2·3·4): 지연 SecureStore 읽기 중 B 로그인, A 배너 정리 중 B 204, local_discard vs server_confirmed ──

test('[단순화 2] 지연된 SecureStore 읽기 중 B 로그인이 도착해도 직렬 큐로 순차 실행되어 B 세션·기록이 보존된다', async () => {
  // A 의 server_confirmed 보류 기록 + A 데이터만 남아 있고, 메모리 세션은 비어 있음(재시작 직후)
  await setSession(loginBody({ access_token: 'ACC-A', user: { id: 'user-A', email: 'a@b.com', nickname: 'UserA' } }));
  await db.setTasted('user-A', [{ id: 'beer_0290', iso: '276', cat: 'beer', cl: 'belgian', abv: 12, n: 'Aventinus' }]);
  secure.control.failDelete = true;
  mockFetch(async () => new Response(null, { status: 204 }));
  const first = await runAccountDeletion(getSessionSnapshot(), { accountId: 'user-A' });
  assert.equal(first.cleanupComplete, false);
  assert.equal((await loadPendingDeletion())?.stage, 'server_confirmed');

  // 재시작 시뮬레이션: SecureStore 읽기가 지연되는 동안 B 로그인 도착
  secure.control.failDelete = false;
  const g = gate();
  secure.control.onGet = async () => { await g.promise; };

  const recoverPromise = recoverPendingDeletion();
  await new Promise((r) => setTimeout(r, 10));

  // B 로그인과 B 시음 기록이 동시에 도착 → 직렬 큐로 recoverPromise 완료 뒤에 실행됨
  const loginB = setSession(loginBody({ access_token: 'ACC-B', user: { id: 'user-B', email: 'b@b.com', nickname: 'UserB' } }));
  g.open();
  const [rec] = await Promise.all([recoverPromise, loginB]);
  await db.setTasted('user-B', [{ id: 'whisky_1260', iso: '826', cat: 'whisky', cl: 'light', abv: 40, n: 'Glen' }]);
  track('detail_view', { id: 'whisky_1260' });
  await new Promise((r) => setTimeout(r, 10));

  assert.equal(rec.status, 'cleaned');
  assert.equal(getSession()?.user.id, 'user-B', 'B 세션 보존');
  assert.equal(secure.store.has(KEY), true, 'B 의 SecureStore 세션 보존');
  assert.equal((await db.getTasted('user-B')).length, 1);
  assert.ok((await readEvents()).some((e) => e.t === 'detail_view'));
  assert.deepEqual(await db.getTasted('user-A'), []);
});

test('[단순화 3] A 배너 정리 중 B 의 탈퇴(204)가 도착해도 직렬 실행되어 서로 간섭하지 않는다', async () => {
  await db.setTasted('user-A', [{ id: 'beer_0290', iso: '276', cat: 'beer', cl: 'belgian', abv: 12, n: 'Aventinus' }]);
  await setSession(loginBody({ access_token: 'ACC-B', user: { id: 'user-B', email: 'b@b.com', nickname: 'UserB' } }));
  await db.setProfile({ name: 'UserB', joined: 2, sub: 'user-B' });
  await db.setTasted('user-B', [{ id: 'whisky_1260', iso: '826', cat: 'whisky', cl: 'light', abv: 40, n: 'Glen' }]);
  const snapB = getSessionSnapshot();

  const g = gate();
  asyncStore.hooks.onRemove = async (k) => {
    if (k === 'bu:tasted:user-A') await g.promise;
  };
  mockFetch(async (req) => {
    if (req.method === 'DELETE' && req.path === '/v1/auth/me' && req.headers.Authorization === 'Bearer ACC-B') {
      return new Response(null, { status: 204 });
    }
    return reply(500, {});
  });

  // A 배너 정리 시작(지연) + 동시에 B 탈퇴 요청
  const bannerA = discardUnconfirmedLocalData('user-A');
  await new Promise((r) => setTimeout(r, 10));
  const deleteB = runAccountDeletion(snapB, { accountId: 'user-B' });

  g.open();
  const [resA, resB] = await Promise.all([bannerA, deleteB]);
  assert.equal(resA.complete, true);
  assert.equal(resA.clearedActiveSession, false, 'A 배너 정리는 B 세션을 지우지 않음');
  assert.equal(resB.deletedUserId, 'user-B');
  assert.equal(resB.clearedActiveSession, true);
  assert.equal(resB.cleanupComplete, true);
  assert.deepEqual(await db.getTasted('user-A'), []);
  assert.deepEqual(await db.getTasted('user-B'), []);
  assert.equal(getSession(), null);
  assert.equal(await loadPendingDeletion(), null);
});

test('[단순화 4] 기기 데이터만 정리한 local_discard 는 서버 삭제 완료(server_confirmed)로 오인하지 않고 재탈퇴 시 DELETE 를 호출한다', async () => {
  const uid = 'user-local-discard';
  await setSession(loginBody({ access_token: 'ACC-L', user: { id: uid, email: 'l@b.com', nickname: 'Local' } }));
  await db.setTasted(uid, [{ id: 'beer_0290', iso: '276', cat: 'beer', cl: 'belgian', abv: 12, n: 'Aventinus' }]);

  // 배너의 [기기 데이터 삭제] 실행 중 저장소 오류로 일부 미완료 → local_discard 로 남아야 함
  asyncStore.failRemoveKeys.add(`bu:tasted:${uid}`);
  const disc = await discardUnconfirmedLocalData(uid);
  assert.equal(disc.complete, false);
  assert.equal((await loadPendingDeletion())?.stage, 'local_discard');

  // 1) local_discard 가 남아 있는 상태에서 같은 계정으로 다시 탈퇴를 눌러도 서버 DELETE 를 건너뛰면 안 됨
  asyncStore.failRemoveKeys.clear();
  await setSession(loginBody({ access_token: 'ACC-L2', user: { id: uid, email: 'l@b.com', nickname: 'Local' } }));
  const calls = mockFetch(async () => new Response(null, { status: 204 }));
  const del = await runAccountDeletion(getSessionSnapshot(), { accountId: uid });
  assert.equal(calls.length, 1, 'local_discard 는 서버 DELETE 를 생략하면 안 됨');
  assert.equal(calls[0].method, 'DELETE');
  assert.equal(calls[0].path, '/v1/auth/me');
  assert.equal(del.cleanupComplete, true);

  // 2) 같은 계정으로 다시 로그인 시 clearUnconfirmedDeletionForUser 가 local_discard 도 해제한다
  asyncStore.failRemoveKeys.add(`bu:tasted:${uid}`);
  await discardUnconfirmedLocalData(uid);
  assert.equal((await loadPendingDeletion())?.stage, 'local_discard');
  asyncStore.failRemoveKeys.clear();
  assert.equal(await clearUnconfirmedDeletionForUser(uid), true);
  assert.equal(await loadPendingDeletion(), null);
});

// ── 최종 라운드 3번: 재시작 시 보류 탈퇴 배너에서 해당 계정 데이터만 안전하게 삭제 ──

test('[최종 3번] 204 유실 후 세션이 없는 상태로 재시작해도 unconfirmed 를 유지하며, 보류 계정 데이터만 선택 삭제할 수 있다', async () => {
  await setSession(loginBody({ user: { id: 'user-lost', email: 'l@b.com', nickname: 'Lost' } }));
  await db.setTasted('user-lost', [{ id: 'beer_0290', iso: '276', cat: 'beer', cl: 'belgian', abv: 12, n: 'Aventinus' }]);
  fsStub.files.add('file:///tmp/lost-only.jpg');
  await trackTempFileUri('user-lost', 'file:///tmp/lost-only.jpg');

  mockFetch(async () => new TypeError('network lost'));
  await assert.rejects(runAccountDeletion(getSessionSnapshot(), { accountId: 'user-lost' }), (e) => errorCode(e) === 'deletion_unconfirmed');

  // 로그아웃/세션 만료 후 재시작 → recoverPendingDeletion 이 unconfirmed 와 userId 를 반환
  await clearSession();
  const rec = await recoverPendingDeletion();
  assert.deepEqual(rec, { status: 'unconfirmed', userId: 'user-lost' });

  // 다른 계정(user-other)이 로그인돼 있더라도 배너의 [기기 데이터 삭제] 는 user-lost 데이터만 정리
  await setSession(loginBody({ user: { id: 'user-other', email: 'o@b.com', nickname: 'Other' } }));
  await db.setProfile({ name: 'Other', joined: 2, sub: 'user-other' });
  await db.setTasted('user-other', [{ id: 'whisky_1260', iso: '826', cat: 'whisky', cl: 'light', abv: 40, n: 'Glen' }]);

  const clean = await discardUnconfirmedLocalData('user-lost');
  assert.equal(clean.complete, true);
  assert.equal(clean.clearedActiveSession, false);
  assert.deepEqual(await db.getTasted('user-lost'), []);
  assert.equal(fsStub.files.has('file:///tmp/lost-only.jpg'), false);
  assert.equal(getSession()?.user.id, 'user-other', '다른 계정 세션 보존');
  assert.equal((await db.getTasted('user-other')).length, 1, '다른 계정 시음 기록 보존');
  assert.equal(await loadPendingDeletion(), null);
});

// ── 최종 라운드 5번: 임시 사진 목록 읽기 실패 시 정리 미완료로 유지하고 목록 키를 지우지 않는다 ──

test('[최종 5번] 임시 사진 목록 저장소 읽기가 실패하면 목록을 지우지 않고 정리 미완료로 남겨 다음 실행에서 재시도한다', async () => {
  const uid = 'user-temp-read-fail';
  await setSession(loginBody({ user: { id: uid, email: 't@b.com', nickname: 'TempFail' } }));
  fsStub.files.add('file:///tmp/unreadable-list-photo.jpg');
  await trackTempFileUri(uid, 'file:///tmp/unreadable-list-photo.jpg');
  clearTrackedTempFilesMemory();

  // 임시 파일 목록 읽기 오류 주입
  asyncStore.failGetKeys.add(`bu:temp-files:v1:${uid}`);
  mockFetch(async () => new Response(null, { status: 204 }));

  const res = await runAccountDeletion(getSessionSnapshot(), { accountId: uid });
  assert.equal(res.cleanupComplete, false, '목록 읽기 실패는 정리 실패로 전달해야 함');
  assert.equal((await loadPendingDeletion())?.stage, 'server_confirmed');
  assert.equal(asyncStore.store.has(`bu:temp-files:v1:${uid}`), true, '목록 키를 지우면 안 됨');
  assert.equal(fsStub.files.has('file:///tmp/unreadable-list-photo.jpg'), true);

  // 다음 실행에서 저장소 읽기 복구 → 남은 임시 파일까지 완전히 삭제
  asyncStore.failGetKeys.clear();
  const rec = await recoverPendingDeletion();
  assert.equal(rec.status, 'cleaned');
  assert.equal(rec.cleanupComplete, true);
  assert.equal(fsStub.files.has('file:///tmp/unreadable-list-photo.jpg'), false);
  assert.equal(asyncStore.store.has(`bu:temp-files:v1:${uid}`), false);
  assert.equal(await loadPendingDeletion(), null);
});

// ── 마지막 2건: 응답 헤더 뒤 본문 멈춤, 탈퇴 큐 대기 초과, 백그라운드 API + 탈퇴 동시 refresh ──

test('[마지막 1a] 503 응답 헤더 뒤 본문이 멈춰도 AbortController 타임아웃으로 중단되어 모달과 큐가 풀린다', async () => {
  const uid = 'user-body-stall';
  await setSession(loginBody({ access_token: 'ACC-STALL', user: { id: uid, email: 's@b.com', nickname: 'Stall' } }));
  setAuthHttpTimeoutForTest(40);
  try {
    globalThis.fetch = async () => ({
      status: 503,
      ok: false,
      text: () => new Promise(() => {}), // 헤더는 왔지만 본문이 영원히 멈춤
    });
    await assert.rejects(
      runAccountDeletion(getSessionSnapshot(), { accountId: uid }),
      (e) => errorCode(e) === 'deletion_unconfirmed',
    );
    // 인증 큐가 풀려 다음 작업이 즉시 실행된다
    let ranNext = false;
    await runAuthExclusive(async () => { ranNext = true; });
    assert.equal(ranNext, true, '본문 타임아웃 후 다음 큐 작업이 진행되어야 함');
  } finally {
    setAuthHttpTimeoutForTest(15000);
  }
});

test('[최종판정 1] 첫 refresh 가 200 을 받고 커밋이 큐에서 기다리는 동안 두 번째 API 호출이 들어와도 네트워크 refresh 는 1회이고 세션이 유지된다', async () => {
  const uid = 'user-refresh-commit-wait';
  await setSession(loginBody({ access_token: 'ACC-OLD', refresh_token: 'REF-1', expires_in: 0, user: { id: uid, email: 'c@b.com', nickname: 'CommitWait' } }));

  let refreshCount = 0;
  const calls = mockFetch(async (req) => {
    if (req.path === '/v1/auth/refresh') {
      refreshCount += 1;
      // 같은 refresh token 으로 두 번 요청되면 서버는 401 로 세션을 끊는다(실서버 회전 규칙)
      if (refreshCount > 1) return reply(401, { error: { code: 'invalid_refresh_token' } });
      return reply(200, loginBody({ access_token: 'ACC-NEW', refresh_token: 'REF-2', expires_in: 900, user: { id: uid, email: 'c@b.com', nickname: 'CommitWait' } }));
    }
    if (req.path === '/v1/products/p1' || req.path === '/v1/products/p2') {
      assert.equal(req.headers.Authorization, 'Bearer ACC-NEW');
      return reply(200, { ok: true });
    }
    return reply(500, {});
  });

  // 선행 작업이 직렬 큐를 점유 중 → 첫 refresh 의 200 응답 후 커밋이 큐에서 대기하게 만든다
  const blocker = gate();
  const hold = runAuthExclusive(async () => { await blocker.promise; });

  const api1 = authorizedFetch('https://api.test/v1/products/p1');
  // 첫 refresh 네트워크 응답(200)은 도착했지만 커밋은 blocker 뒤에서 대기 중인 시점
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(refreshCount, 1);
  assert.equal(getSession()?.accessToken, 'ACC-OLD', '아직 커밋 전이라 current 는 이전 토큰');

  // 커밋 대기 중 두 번째 API 호출 도착 → 같은 flight 에 합류해 중복 refresh 를 보내지 않아야 함
  const api2 = authorizedFetch('https://api.test/v1/products/p2');
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(refreshCount, 1, '커밋 대기 중 두 번째 네트워크 refresh 가 나가면 안 됨');

  blocker.open();
  const [, res1, res2] = await Promise.all([hold, api1, api2]);
  assert.equal(res1.status, 200);
  assert.equal(res2.status, 200);
  assert.equal(calls.filter((c) => c.path === '/v1/auth/refresh').length, 1);
  assert.equal(getSession()?.accessToken, 'ACC-NEW', '세션이 끊기지 않고 새 토큰으로 유지');
});

test('[최종판정 2·3] 전체 상한 제거: 선행 큐 작업 후 탈퇴가 끝까지 실행되어 204 정리·로그아웃(clearedActiveSession=true)되고, 정리 실패 시 server_confirmed 로 전이한다', async () => {
  // Case A: 선행 큐 작업이 지연돼도 중도 unconfirmed 로 빠져나가지 않고 204 완료·로그아웃까지 끝까지 실행
  const uidA = 'user-no-cap-ok';
  await setSession(loginBody({ access_token: 'ACC-OK', user: { id: uidA, email: 'o@b.com', nickname: 'Ok' } }));
  const snapA = getSessionSnapshot();
  const blocker = gate();
  const callsA = mockFetch(async () => new Response(null, { status: 204 }));

  const hold = runAuthExclusive(async () => { await blocker.promise; });
  const delA = runAccountDeletion(snapA, { accountId: uidA });
  await new Promise((r) => setTimeout(r, 50));
  blocker.open();

  const [, resA] = await Promise.all([hold, delA]);
  assert.equal(callsA.length, 1);
  assert.equal(resA.clearedActiveSession, true, '204 성공 후 화면도 로그아웃 상태로 정리됨');
  assert.equal(resA.cleanupComplete, true);
  assert.equal(getSession(), null);
  assert.equal(await loadPendingDeletion(), null);

  // Case B: 늦은 204 이후 저장소 정리가 일부 실패해도 server_confirmed 로 전이하고 다음 재시작에서 마저 정리
  const uidB = 'user-late-204-partial';
  await setSession(loginBody({ access_token: 'ACC-P', user: { id: uidB, email: 'p@b.com', nickname: 'Partial' } }));
  await db.setTasted(uidB, [{ id: 'beer_0290', iso: '276', cat: 'beer', cl: 'belgian', abv: 12, n: 'Aventinus' }]);
  asyncStore.failRemoveKeys.add(`bu:tasted:${uidB}`);
  const delGate = gate();
  mockFetch(async () => {
    await delGate.promise;
    return new Response(null, { status: 204 });
  });

  const delB = runAccountDeletion(getSessionSnapshot(), { accountId: uidB });
  await new Promise((r) => setTimeout(r, 30));
  delGate.open();
  const resB = await delB;
  assert.equal(resB.clearedActiveSession, true, '204 성공했으므로 세션·화면 로그아웃 반영');
  assert.equal(resB.cleanupComplete, false);
  assert.equal((await loadPendingDeletion())?.stage, 'server_confirmed');

  asyncStore.failRemoveKeys.clear();
  const rec = await recoverPendingDeletion();
  assert.equal(rec.status, 'cleaned');
  assert.equal(rec.cleanupComplete, true);
  assert.deepEqual(await db.getTasted(uidB), []);
  assert.equal(await loadPendingDeletion(), null);
});

test('[마지막 2] 만료 세션에서 일반 API 가 먼저 refresh 를 시작한 뒤 탈퇴해도 refresh 1회·DELETE 1회로 처리된다(503 시 세션 유지, 204 시 정상 삭제)', async () => {
  // Case A: 탈퇴가 503 일시 오류 → refresh 1회, DELETE 1회, 일반 API 성공, 새 토큰 세션 유지
  const uidA = 'user-shared-refresh-503';
  await setSession(loginBody({ access_token: 'ACC-OLD', refresh_token: 'REF-1', expires_in: 0, user: { id: uidA, email: 'a@b.com', nickname: 'A' } }));
  const snapA = getSessionSnapshot();
  const gA = gate();
  let refreshCountA = 0;

  const callsA = mockFetch(async (req) => {
    if (req.path === '/v1/auth/refresh') {
      refreshCountA += 1;
      await gA.promise;
      if (refreshCountA > 1) return reply(401, { error: { code: 'invalid_refresh_token' } });
      return reply(200, loginBody({ access_token: 'ACC-NEW', refresh_token: 'REF-2', expires_in: 900, user: { id: uidA, email: 'a@b.com', nickname: 'A' } }));
    }
    if (req.path === '/v1/auth/me' && req.method === 'DELETE') {
      assert.equal(req.headers.Authorization, 'Bearer ACC-NEW');
      return reply(503, { error: { code: 'provider_revoke_failed' } });
    }
    if (req.path === '/v1/products/beer_0290') {
      assert.equal(req.headers.Authorization, 'Bearer ACC-NEW');
      return reply(200, { id: 'beer_0290' });
    }
    return reply(500, {});
  });

  const bgApiA = authorizedFetch('https://api.test/v1/products/beer_0290');
  await new Promise((r) => setTimeout(r, 10));
  const delA = runAccountDeletion(snapA, { accountId: uidA });
  gA.open();

  const [bgResA] = await Promise.all([
    bgApiA,
    assert.rejects(delA, (e) => errorCode(e) === 'provider_revoke_failed'),
  ]);
  assert.equal(bgResA.status, 200);
  assert.equal(callsA.filter((c) => c.path === '/v1/auth/refresh').length, 1, 'refresh 는 1회만 호출');
  assert.equal(callsA.filter((c) => c.method === 'DELETE').length, 1, 'DELETE 는 1회만 호출');
  assert.equal(getSession()?.accessToken, 'ACC-NEW', '세션이 끊기지 않고 갱신된 토큰으로 유지');

  // Case B: 탈퇴가 204 성공 → refresh 1회, DELETE 1회, 정상 삭제
  const uidB = 'user-shared-refresh-204';
  await setSession(loginBody({ access_token: 'ACC-B1', refresh_token: 'REF-B1', expires_in: 0, user: { id: uidB, email: 'b@b.com', nickname: 'B' } }));
  const snapB = getSessionSnapshot();
  const gB = gate();
  let refreshCountB = 0;

  const callsB = mockFetch(async (req) => {
    if (req.path === '/v1/auth/refresh') {
      refreshCountB += 1;
      await gB.promise;
      if (refreshCountB > 1) return reply(401, { error: { code: 'invalid_refresh_token' } });
      return reply(200, loginBody({ access_token: 'ACC-B2', refresh_token: 'REF-B2', expires_in: 900, user: { id: uidB, email: 'b@b.com', nickname: 'B' } }));
    }
    if (req.path === '/v1/auth/me' && req.method === 'DELETE') {
      assert.equal(req.headers.Authorization, 'Bearer ACC-B2');
      return new Response(null, { status: 204 });
    }
    return reply(200, {});
  });

  const bgApiB = authorizedFetch('https://api.test/v1/products/beer_0290').catch((e) => e);
  await new Promise((r) => setTimeout(r, 10));
  const delB = runAccountDeletion(snapB, { accountId: uidB });
  gB.open();

  const [delResB] = await Promise.all([delB, bgApiB]);
  assert.equal(delResB.deletedUserId, uidB);
  assert.equal(delResB.cleanupComplete, true);
  assert.equal(callsB.filter((c) => c.path === '/v1/auth/refresh').length, 1, 'refresh 는 1회만 호출');
  assert.equal(callsB.filter((c) => c.method === 'DELETE').length, 1, 'DELETE 는 1회만 호출');
  assert.equal(getSession(), null);
});
