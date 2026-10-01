// 이메일 가입/재발송/인증/로그인이 백엔드 인증 계약 v0.2 §5 를 지키는지 — 가짜 백엔드(fetch 목) 상대.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mockFetch, reply, loginBody, captureConsole } from './helpers.mjs';
import * as secure from './stubs/expo-secure-store.mjs';
import * as asyncStore from './stubs/async-storage.mjs';
import { Platform } from './stubs/react-native.mjs';

process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';
const auth = await import('../../src/auth/index.ts');
const { clearSession, getSession } = await import('../../src/auth/session.ts');

const KEY = 'bu.auth.session.v1';
const err = (status, code) => reply(status, { error: { code, message: 'server message' } });

beforeEach(async () => {
  Platform.OS = 'android';
  await clearSession();
  secure.__reset();
  asyncStore.__reset();
  mockFetch(async () => reply(500));
});

test('가입: POST /v1/auth/email/signup, 이메일 소문자·닉네임 trim, 202 여도 세션 없음', async () => {
  const calls = mockFetch(async () => reply(202, { message: 'verification_email_sent' }));
  await auth.emailSignup({ email: ' User@Example.COM ', password: 'pw-1234567890', nickname: ' BottleFriend ' });
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].path, '/v1/auth/email/signup');
  assert.deepEqual(calls[0].body, { email: 'user@example.com', password: 'pw-1234567890', nickname: 'BottleFriend' });
  assert.equal(getSession(), null);
  assert.equal(secure.store.has(KEY), false);
});

test('가입 오류: 이메일 중복 409 email_already_registered, 메일 발송 실패 503 email_delivery_failed', async () => {
  const payload = { email: 'a@b.com', password: 'pw-1234567890', nickname: 'BottleFriend' };
  mockFetch(async () => err(409, 'email_already_registered'));
  await assert.rejects(auth.emailSignup(payload), (e) => e.code === 'email_already_registered' && e.status === 409);
  mockFetch(async () => err(503, 'email_delivery_failed'));
  await assert.rejects(auth.emailSignup(payload), (e) => e.code === 'email_delivery_failed' && e.status === 503);
  mockFetch(async () => err(409, 'nickname_already_taken'));
  await assert.rejects(auth.emailSignup(payload), (e) => e.code === 'nickname_already_taken');
});

test('재발송: POST /v1/auth/email/resend 202', async () => {
  const calls = mockFetch(async () => reply(202, { message: 'verification_email_sent_if_eligible' }));
  await auth.resendVerification(' A@B.com ');
  assert.equal(calls[0].path, '/v1/auth/email/resend');
  assert.deepEqual(calls[0].body, { email: 'a@b.com' });
});

test('인증: POST /v1/auth/email/verify 200 → 즉시 로그인(세션 저장), token 은 받은 그대로 전송', async () => {
  const token = 'abc_DEF-123%2Bxyz-token-value'; // 이미 decode 된 값 — 다시 decode 하면 안 된다
  const calls = mockFetch(async () => reply(200, loginBody()));
  const session = await auth.verifyEmail(token);
  assert.equal(calls[0].path, '/v1/auth/email/verify');
  assert.deepEqual(calls[0].body, { token });
  assert.equal(session.accessToken, 'ACCESS-1');
  assert.equal(getSession()?.refreshToken, 'REFRESH-1');
  assert.ok(secure.store.has(KEY));
});

test('인증 실패: 만료·사용된 링크 400 invalid_or_expired_verification_token, 세션 없음', async () => {
  mockFetch(async () => err(400, 'invalid_or_expired_verification_token'));
  await assert.rejects(auth.verifyEmail('expired-token-value-0001'), (e) => e.code === 'invalid_or_expired_verification_token');
  assert.equal(getSession(), null);
});

test('로그인: 200 → 세션 저장 / 401 invalid_credentials / 403 email_not_verified — 실패 시 refresh 호출 없음', async () => {
  let calls = mockFetch(async () => reply(200, loginBody()));
  await auth.emailLogin(' A@B.com ', 'pw');
  assert.equal(calls[0].path, '/v1/auth/email/login');
  assert.deepEqual(calls[0].body, { email: 'a@b.com', password: 'pw' });
  assert.ok(getSession());

  await clearSession();
  for (const [status, c] of [[401, 'invalid_credentials'], [403, 'email_not_verified'], [403, 'user_unavailable']]) {
    calls = mockFetch(async () => err(status, c));
    await assert.rejects(auth.emailLogin('a@b.com', 'pw'), (e) => e.code === c);
    assert.deepEqual(calls.map((x) => x.path), ['/v1/auth/email/login'], `${c}: refresh 경로로 들어가면 안 된다`);
    assert.equal(getSession(), null);
  }
});

test('비밀번호·인증 token 이 콘솔이나 오류 객체에 남지 않는다', async () => {
  const cap = captureConsole();
  try {
    mockFetch(async () => err(401, 'invalid_credentials'));
    const e1 = await auth.emailLogin('a@b.com', 'SECRET-PASSWORD-1').catch((e) => e);
    mockFetch(async () => err(400, 'invalid_or_expired_verification_token'));
    const e2 = await auth.verifyEmail('SECRET-TOKEN-VALUE-0001').catch((e) => e);
    for (const e of [e1, e2]) {
      const dump = JSON.stringify({ m: e.message, s: e.stack, c: e.code });
      assert.ok(!dump.includes('SECRET-PASSWORD-1') && !dump.includes('SECRET-TOKEN-VALUE-0001'));
    }
  } finally {
    cap.restore();
  }
  assert.ok(!cap.lines.some((l) => l.includes('SECRET-')), '콘솔 출력에 비밀값');
});
