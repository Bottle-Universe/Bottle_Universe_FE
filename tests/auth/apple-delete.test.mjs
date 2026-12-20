// Apple 로그인(POST /v1/auth/oauth/apple) + 계정 삭제(DELETE /v1/auth/me) 계약 검증.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mockFetch, reply, loginBody } from './helpers.mjs';
import * as secure from './stubs/expo-secure-store.mjs';
import * as asyncStore from './stubs/async-storage.mjs';
import * as apple from './stubs/expo-apple-authentication.mjs';
import { Platform } from './stubs/react-native.mjs';

process.env.EXPO_PUBLIC_AUTH_API_URL = 'https://api.test';
const { socialLogin, completeSocialSignup, deleteAccount, errorCode, errorMessage, signupTokenOf } = await import('../../src/auth/index.ts');
const { clearSession, getSession, setSession } = await import('../../src/auth/session.ts');
const { db } = await import('../../src/data/db.ts');

const KEY = 'bu.auth.session.v1';

beforeEach(async () => {
  Platform.OS = 'ios';
  await clearSession();
  secure.__reset();
  asyncStore.__reset();
  apple.__reset();
});

test('Apple 로그인: SHA-256 해시 nonce 전달 → 백엔드엔 원문 nonce + snake_case 필드 전송', async () => {
  const calls = mockFetch(async () => reply(200, loginBody({ user: { id: 'apple-u1', email: null, nickname: 'AppleStar' } })));
  const session = await socialLogin('apple', 'AppleStar');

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

test('Apple 로그인: 422 nickname_required 후 재시도 시 첫 로그인의 full_name 보존', async () => {
  let savedName;
  let n = 0;
  const calls = mockFetch(async () => (n++ === 0 ? reply(422, { error: { code: 'nickname_required' } }) : reply(200, loginBody())));
  await assert.rejects(
    socialLogin('apple', undefined, { onAppleFullName: (n) => { savedName = n; } }),
    (e) => errorCode(e) === 'nickname_required',
  );
  assert.equal(savedName, 'MinGyu Lee');

  // 두 번째 Apple 인증은 fullName 을 null 로 돌려준다(Apple 실동작)
  apple.control.next = () => ({
    user: 'apple-sub-1',
    identityToken: 'APPLE-ID-TOKEN-2',
    authorizationCode: 'APPLE-AUTH-CODE-2',
    fullName: null,
    email: null,
  });
  await socialLogin('apple', 'MyNick', { fullName: savedName });
  assert.equal(calls.length, 2);
  assert.equal(calls[1].body.full_name, 'MinGyu Lee');
  assert.equal(calls[1].body.nickname, 'MyNick');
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

test('계정 삭제: 503 provider_revoke_failed 시 로컬 세션을 유지하고 재시도 가능', async () => {
  await setSession(loginBody());
  mockFetch(async () => reply(503, { error: { code: 'provider_revoke_failed' } }));
  await assert.rejects(deleteAccount(), (e) => {
    assert.equal(errorCode(e), 'provider_revoke_failed');
    assert.ok(errorMessage(e).length > 0);
    return true;
  });
  assert.equal(getSession()?.accessToken, 'ACCESS-1');
  assert.equal(secure.store.has(KEY), true);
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
