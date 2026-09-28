// env 조합별 동작: PKCE 를 끈 provider 는 code_verifier 를 아예 보내지 않고, client id 가 없으면 브라우저도 열지 않는다.
// (config.ts 가 env 를 import 시점에 읽으므로 기본 흐름 테스트와 프로세스를 분리한다.)
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mockFetch, reply, loginBody } from './helpers.mjs';
import * as secure from './stubs/expo-secure-store.mjs';
import * as browser from './stubs/expo-auth-session.mjs';
import { Platform } from './stubs/react-native.mjs';

process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID = 'google-web-client';
process.env.EXPO_PUBLIC_GOOGLE_USE_PKCE = 'false';
// KAKAO_CLIENT_ID 는 일부러 설정하지 않는다.
const { socialLogin } = await import('../../src/auth/index.ts');
const { clearSession } = await import('../../src/auth/session.ts');

beforeEach(async () => {
  Platform.OS = 'android';
  await clearSession();
  secure.__reset();
  browser.__reset();
  browser.control.next = (req) => ({ type: 'success', params: { code: 'CODE-1', state: req.state }, url: 'u' });
});

test('PKCE 끔 → authorization 요청도 PKCE 없이, 백엔드 본문에 code_verifier 필드가 아예 없다', async () => {
  const calls = mockFetch(async () => reply(200, loginBody()));
  await socialLogin('google');
  assert.equal(browser.requests[0].config.usePKCE, false);
  assert.equal(browser.requests[0].codeVerifier, undefined);
  assert.deepEqual(Object.keys(calls[0].body).sort(), ['code', 'redirect_uri']);
});

test('client id 미설정 provider → config_missing, 브라우저·백엔드 모두 호출하지 않는다', async () => {
  const calls = mockFetch(async () => reply(200, loginBody()));
  await assert.rejects(socialLogin('kakao'), (e) => e.code === 'config_missing');
  assert.equal(browser.requests.length, 0);
  assert.equal(calls.length, 0);
});
