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
  handleForcedLogoutDuringPendingDeletion,
  trackTempFileUri,
  clearTrackedTempFiles,
  getSessionSnapshot,
  errorCode,
  errorMessage,
  signupTokenOf,
} = await import('../../src/auth/index.ts');
const { clearSession, getSession, setSession } = await import('../../src/auth/session.ts');
const { db } = await import('../../src/data/db.ts');
const { track, readEvents, clearEvents } = await import('../../src/analytics/events.ts');
const { setAiConsent, getAiConsent, __resetAiConsentForTest } = await import('../../src/legal/aiConsent.ts');
const { setLang } = await import('../../src/i18n/index.ts');

const KEY = 'bu.auth.session.v1';

beforeEach(async () => {
  Platform.OS = 'ios';
  await clearSession();
  await clearEvents();
  clearTrackedTempFiles();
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

  // 1) 같은 Apple user + reauth=true → fullName 폴백 적용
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

  // 2) 다른 Apple user(apple-sub-2) + reauth=true → 이전 사용자의 fullName 을 절대 섞지 않는다
  apple.control.next = () => ({
    user: 'apple-sub-2',
    identityToken: 'APPLE-ID-TOKEN-3',
    authorizationCode: 'APPLE-AUTH-CODE-3',
    fullName: null,
    email: null,
  });
  await socialLogin('apple', 'OtherNick', { reauth: true, appleFullName: savedCache });
  assert.equal(calls[2].body.full_name, undefined);

  // 3) 같은 Apple user 여도 새 로그인(reauth 없음) → 폴백 미적용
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

test('계정 삭제: 401 invalid_access_token 시 1회 refresh 후 재시도 성공', async () => {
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

test('계정 삭제: 503 provider_revoke_failed 시 로컬 세션을 유지하고 재시도 액션·한/영 문구를 제공한다', async () => {
  await setSession(loginBody());
  const calls = mockFetch(async () => reply(503, { error: { code: 'provider_revoke_failed' } }));
  const snap = getSessionSnapshot();
  await assert.rejects(runAccountDeletion(snap, { accountId: snap.userId }), (e) => {
    assert.equal(errorCode(e), 'provider_revoke_failed');
    assert.equal(deleteAccountErrorAction(e), 'retry');
    setLang('ko');
    assert.match(errorMessage(e), /다시 시도/);
    setLang('en');
    assert.match(errorMessage(e), /try again/i);
    return true;
  });
  assert.equal(calls.length, 1, '자동 재시도 없이 사용자 재시도 버튼으로 진행');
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
  assert.equal(calls.length, 1, '서버 설정 오류 시 자동 재시도 금지');
  assert.equal(getSession()?.user.id, uid);
  assert.equal(secure.store.has(KEY), true);
  assert.equal((await db.getTasted(uid)).length, 1, '계정 데이터 보존');
  assert.equal(await loadPendingDeletion(), null);
});

test('계정 삭제: 204 유실 후 재요청에서 401 invalid_access_token 이 반복돼도 로컬 전체 정리를 완료한다', async () => {
  const uid = 'user-lost204-401';
  await setSession(loginBody({ access_token: 'ACC-1', refresh_token: 'REF-1', user: { id: uid, email: 'x@b.com', nickname: 'Lost401' } }));
  await db.setProfile({ name: 'Lost401', joined: 1, sub: uid });
  await db.setTasted(uid, [{ id: 'beer_0290', iso: '276', cat: 'beer', cl: 'belgian', abv: 12, n: 'Aventinus' }]);
  await setAiConsent('granted');

  // 1차 시도: 응답 유실
  mockFetch(async () => new TypeError('connection reset'));
  await assert.rejects(runAccountDeletion(getSessionSnapshot(), { accountId: uid }), (e) => errorCode(e) === 'network_error');

  // 2차 시도: DELETE 가 401 invalid_access_token 을 반환(refresh 가 401 invalid_access_token 또는 재시도 DELETE 가 401 인 경우 포함)
  mockFetch(async (req) => {
    if (req.path === '/v1/auth/refresh') return reply(200, loginBody({ access_token: 'ACC-2', refresh_token: 'REF-2', user: { id: uid, email: 'x@b.com', nickname: 'Lost401' } }));
    return reply(401, { error: { code: 'invalid_access_token' } });
  });
  const res = await runAccountDeletion(getSessionSnapshot(), { accountId: uid });
  assert.equal(res.cleanupComplete, true);
  assert.equal(getSession(), null);
  assert.equal(secure.store.has(KEY), false);
  assert.equal(await db.getProfile(), null);
  assert.deepEqual(await db.getTasted(uid), []);
  assert.equal(getAiConsent(), 'unset');
  assert.equal(await loadPendingDeletion(), null);
});

// ── Important 1: 탈퇴 확인 대상(userId + epoch) 바인딩 ──

test('[Important 1] 확인 후 다른 계정으로 전환되면 DELETE 를 전송하지 않고 session_changed 로 중단한다', async () => {
  await setSession(loginBody({ access_token: 'ACC-A', user: { id: 'user-A', email: 'a@b.com', nickname: 'UserA' } }));
  const confirmedA = getSessionSnapshot();

  // 확인 다이얼로그가 열려 있던 사이 로그아웃하고 B 계정으로 로그인
  await clearSession();
  await setSession(loginBody({ access_token: 'ACC-B', user: { id: 'user-B', email: 'b@b.com', nickname: 'UserB' } }));

  const calls = mockFetch(async () => new Response(null, { status: 204 }));
  await assert.rejects(runAccountDeletion(confirmedA, { accountId: 'user-A' }), (e) => errorCode(e) === 'session_changed');
  assert.equal(calls.length, 0, 'B 계정에 DELETE 가 절대 전송되지 않아야 함');
  assert.equal(getSession()?.user.id, 'user-B');
  assert.equal(getSession()?.accessToken, 'ACC-B');
});

test('[Important 1] A 의 DELETE 응답 대기 중 B 로 전환되면, 뒤늦은 204 가 B 의 세션·프로필을 지우지 않는다', async () => {
  await setSession(loginBody({ access_token: 'ACC-A', user: { id: 'user-A', email: 'a@b.com', nickname: 'UserA' } }));
  await db.setProfile({ name: 'UserA', joined: 1, sub: 'user-A' });
  await db.setTasted('user-A', [{ id: 'beer_0290', iso: '276', cat: 'beer', cl: 'belgian', abv: 12, n: 'Aventinus' }]);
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

  // DELETE 응답 대기 중 로그아웃 후 B 로그인
  await clearSession();
  await setSession(loginBody({ access_token: 'ACC-B', user: { id: 'user-B', email: 'b@b.com', nickname: 'UserB' } }));
  await db.setProfile({ name: 'UserB', joined: 2, sub: 'user-B' });

  g.open();
  const res = await delPromise;
  assert.equal(res.deletedUserId, 'user-A');
  assert.equal(res.clearedActiveSession, false, '현재 활성 세션(B)은 지우지 않아야 함');
  assert.equal(getSession()?.user.id, 'user-B');
  assert.equal(getSession()?.accessToken, 'ACC-B');
  assert.equal((await db.getProfile())?.sub, 'user-B', 'B 프로필 보존');
  assert.deepEqual(await db.getTasted('user-A'), [], '삭제된 A 의 시음 기록은 정리');
});

test('[Important 1] 401 → refresh 대기 중 계정이 바뀌면 새 계정에 재시도 DELETE 를 보내지 않는다', async () => {
  await setSession(loginBody({ access_token: 'ACC-A1', refresh_token: 'REF-A', user: { id: 'user-A', email: 'a@b.com', nickname: 'UserA' } }));
  const confirmedA = getSessionSnapshot();
  const g = gate();

  const calls = mockFetch(async (req) => {
    if (req.path === '/v1/auth/me' && req.headers.Authorization === 'Bearer ACC-A1') {
      return reply(401, { error: { code: 'invalid_access_token' } });
    }
    if (req.path === '/v1/auth/refresh') {
      await g.promise;
      return reply(200, loginBody({ access_token: 'ACC-A2', user: { id: 'user-A', email: 'a@b.com', nickname: 'UserA' } }));
    }
    return new Response(null, { status: 204 });
  });

  const delPromise = deleteAccount(confirmedA);
  await new Promise((r) => setTimeout(r, 10));
  await setSession(loginBody({ access_token: 'ACC-B', user: { id: 'user-B', email: 'b@b.com', nickname: 'UserB' } }));
  g.open();

  await assert.rejects(delPromise, (e) => errorCode(e) === 'invalid_refresh_token' || errorCode(e) === 'session_changed');
  assert.equal(calls.filter((c) => c.method === 'DELETE').length, 1, '재시도 DELETE 가 전송되지 않아야 함');
  assert.equal(getSession()?.user.id, 'user-B');
});

// ── Important 2: 204 응답 유실 복구 (재시도 + 앱 재시작 + 강제 로그아웃) ──

test('[Important 2] 204 유실(network_error) 후 재시도에서 401/invalid_refresh_token 이 나면 로컬 전체 정리를 완료한다', async () => {
  const uid = 'user-lost204';
  await setSession(loginBody({ access_token: 'ACC-1', refresh_token: 'REF-1', user: { id: uid, email: 'x@b.com', nickname: 'Lost' } }));
  await db.setProfile({ name: 'Lost', joined: 1, sub: uid });
  await db.setTasted(uid, [{ id: 'beer_0290', iso: '276', cat: 'beer', cl: 'belgian', abv: 12, n: 'Aventinus' }]);
  await db.addLocalOnly(uid, ['user:1']);
  await db.addRemoved(uid, ['beer_0290']);
  await db.setRecoFeedback(uid, { beer_0290: 'dislike' });
  await setAiConsent('granted');
  track('scan_start', { hasImage: true });
  fsStub.files.add('file:///tmp/scan-lost204.jpg');
  trackTempFileUri('file:///tmp/scan-lost204.jpg');

  // 1차 시도: 서버는 삭제했지만 204 응답이 네트워크 오류로 유실
  mockFetch(async () => new TypeError('network dropped'));
  const snap1 = getSessionSnapshot();
  await assert.rejects(runAccountDeletion(snap1, { accountId: uid }), (e) => errorCode(e) === 'network_error');
  const pending = await loadPendingDeletion();
  assert.equal(pending?.stage, 'requesting');
  assert.equal(pending?.hadUncertainDeleteAttempt, true);

  // 2차 시도: 서버는 이미 삭제했으므로 DELETE 401 + refresh invalid_refresh_token
  mockFetch(async (req) => {
    if (req.path === '/v1/auth/me') return reply(401, { error: { code: 'invalid_access_token' } });
    if (req.path === '/v1/auth/refresh') return reply(401, { error: { code: 'invalid_refresh_token' } });
    return reply(500, {});
  });
  const snap2 = getSessionSnapshot();
  const res = await runAccountDeletion(snap2, { accountId: uid });
  assert.equal(res.cleanupComplete, true);
  assert.equal(getSession(), null);
  assert.equal(secure.store.has(KEY), false);
  assert.equal(await db.getProfile(), null);
  assert.deepEqual(await db.getTasted(uid), []);
  assert.equal((await db.getLocalOnly(uid)).size, 0);
  assert.equal((await db.getRemoved(uid)).size, 0);
  assert.deepEqual(await db.getRecoFeedback(uid), {});
  assert.deepEqual(await readEvents(), []);
  assert.equal(getAiConsent(), 'unset');
  assert.equal(fsStub.files.has('file:///tmp/scan-lost204.jpg'), false);
  assert.equal(await loadPendingDeletion(), null);
});

test('[Important 2] 204 유실 후 앱을 재시작하면 recoverPendingDeletion 이 /v1/auth/me 401 을 감지해 로컬 전체 정리를 완료한다', async () => {
  const uid = 'user-restart-204';
  await setSession(loginBody({ access_token: 'ACC-1', refresh_token: 'REF-1', user: { id: uid, email: 'x@b.com', nickname: 'Restart' } }));
  await db.setProfile({ name: 'Restart', joined: 1, sub: uid });
  await db.setTasted(uid, [{ id: 'beer_0290', iso: '276', cat: 'beer', cl: 'belgian', abv: 12, n: 'Aventinus' }]);
  await setAiConsent('granted');
  fsStub.files.add('file:///tmp/restart-photo.jpg');
  trackTempFileUri('file:///tmp/restart-photo.jpg');

  // 네트워크 오류로 204 유실
  mockFetch(async () => new TypeError('timeout'));
  await assert.rejects(runAccountDeletion(getSessionSnapshot(), { accountId: uid }), (e) => errorCode(e) === 'network_error');

  // 앱 재시작 시뮬레이션: 메모리 세션 비워진 상태(SecureStore 와 AsyncStorage 만 남아 있음)
  mockFetch(async (req) => {
    if (req.path === '/v1/auth/me') return reply(401, { error: { code: 'invalid_access_token' } });
    if (req.path === '/v1/auth/refresh') return reply(401, { error: { code: 'invalid_refresh_token' } });
    return reply(500, {});
  });
  const rec = await recoverPendingDeletion();
  assert.equal(rec.status, 'cleaned');
  assert.equal(rec.cleanupComplete, true);
  assert.equal(secure.store.has(KEY), false);
  assert.equal(await db.getProfile(), null);
  assert.deepEqual(await db.getTasted(uid), []);
  assert.equal(getAiConsent(), 'unset');
  assert.equal(fsStub.files.has('file:///tmp/restart-photo.jpg'), false);
  assert.equal(await loadPendingDeletion(), null);
});

test('[Important 2] 204 유실 의심 후 재시작 시 서버에 계정이 살아 있으면(200) pending 만 해제하고 세션을 유지한다', async () => {
  const uid = 'user-still-alive';
  await setSession(loginBody({ access_token: 'ACC-1', refresh_token: 'REF-1', user: { id: uid, email: 'x@b.com', nickname: 'Alive' } }));
  await db.setTasted(uid, [{ id: 'beer_0290', iso: '276', cat: 'beer', cl: 'belgian', abv: 12, n: 'Aventinus' }]);

  mockFetch(async () => new TypeError('offline before request reached server'));
  await assert.rejects(runAccountDeletion(getSessionSnapshot(), { accountId: uid }), (e) => errorCode(e) === 'network_error');

  mockFetch(async (req) => {
    if (req.path === '/v1/auth/me') return reply(200, { id: uid, email: 'x@b.com', nickname: 'Alive', is_email_verified: true });
    return reply(500, {});
  });
  const rec = await recoverPendingDeletion();
  assert.equal(rec.status, 'still_active');
  assert.equal(await loadPendingDeletion(), null);
  assert.equal((await db.getTasted(uid)).length, 1);
  assert.equal(secure.store.has(KEY), true);
});

test('[Important 2] 불확실 탈퇴 상태에서 강제 로그아웃 핸들러가 불리면 전체 정리를 완결한다', async () => {
  const uid = 'user-forced-del';
  await setSession(loginBody({ user: { id: uid, email: 'f@b.com', nickname: 'Forced' } }));
  await db.setTasted(uid, [{ id: 'beer_0290', iso: '276', cat: 'beer', cl: 'belgian', abv: 12, n: 'Aventinus' }]);
  mockFetch(async () => new TypeError('dropped'));
  await assert.rejects(runAccountDeletion(getSessionSnapshot(), { accountId: uid }), (e) => errorCode(e) === 'network_error');

  const handled = await handleForcedLogoutDuringPendingDeletion(uid);
  assert.equal(handled, true);
  assert.deepEqual(await db.getTasted(uid), []);
  assert.equal(await loadPendingDeletion(), null);
});

// ── Important 3: 전체 정리 항목(이벤트·AI동의·임시파일) + 저장소 삭제 실패 시 다음 실행 재시도 ──

test('[Important 3] SecureStore/저장소/임시파일 삭제 실패 시 cleanup 미완료로 남기고 다음 실행에서 마저 정리한다', async () => {
  const uid = 'user-retry-clean';
  await setSession(loginBody({ access_token: 'ACC-R', user: { id: uid, email: 'r@b.com', nickname: 'Retry' } }));
  await db.setProfile({ name: 'Retry', joined: 1, sub: uid });
  await db.setTasted(uid, [{ id: 'beer_0290', iso: '276', cat: 'beer', cl: 'belgian', abv: 12, n: 'Aventinus' }]);
  await setAiConsent('granted');
  track('register', { id: 'beer_0290' });
  await new Promise((r) => setTimeout(r, 10));
  fsStub.files.add('file:///tmp/stuck-capture.jpg');
  trackTempFileUri('file:///tmp/stuck-capture.jpg');

  // SecureStore 삭제와 임시 파일 삭제, tasted 키 삭제에 일시 오류 주입
  secure.control.failDelete = true;
  asyncStore.failRemoveKeys.add(`bu:tasted:${uid}`);
  fsStub.failDelete.add('file:///tmp/stuck-capture.jpg');

  mockFetch(async () => new Response(null, { status: 204 }));
  const res = await runAccountDeletion(getSessionSnapshot(), {
    accountId: uid,
    extraFileUris: ['file:///tmp/stuck-capture.jpg'],
  });
  assert.equal(res.cleanupComplete, false, '저장소/파일 삭제 실패를 무시하지 않고 미완료로 표시');
  const pending = await loadPendingDeletion();
  assert.equal(pending?.stage, 'cleanup');
  assert.deepEqual(pending?.fileUris, ['file:///tmp/stuck-capture.jpg']);

  // 장애 해소 후 다음 앱 실행에서 recoverPendingDeletion 이 자동으로 마저 정리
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
  assert.equal(getAiConsent(), 'unset');
  assert.equal(fsStub.files.has('file:///tmp/stuck-capture.jpg'), false);
  assert.equal(await loadPendingDeletion(), null);
});

test('db.clearAccountData: 해당 계정의 프로필·시음·동기화큐·피드백 키를 모두 삭제', async () => {
  const uid = 'u-del-1';
  await db.setProfile({ name: 'Tester', joined: 1, sub: uid, provider: 'apple' });
  await db.setTasted(uid, [{ id: 'beer_0290', iso: '276', cat: 'beer', cl: 'belgian', abv: 12, n: 'Aventinus' }]);
  await db.addLocalOnly(uid, ['user:1']);
  await db.addRemoved(uid, ['beer_0290']);
  await db.setRecoFeedback(uid, { beer_0290: 'like' });

  await db.clearAccountData(uid);
  assert.equal(await db.getProfile(), null);
  assert.deepEqual(await db.getTasted(uid), []);
  assert.equal((await db.getLocalOnly(uid)).size, 0);
  assert.equal((await db.getRemoved(uid)).size, 0);
  assert.deepEqual(await db.getRecoFeedback(uid), {});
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
  assert.equal(apple.calls.length, 1, '2차 Apple 인증 창이 열리지 않아야 함');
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
