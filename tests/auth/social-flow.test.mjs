// 소셜 로그인 전체 흐름(authorize → 백엔드 교환 → 세션 저장)이 백엔드가 확정한 계약을 지키는지.
// 가짜 브라우저(expo-auth-session 스텁)와 가짜 백엔드(fetch 목)를 붙여 실행한다.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mockFetch, reply, loginBody, captureConsole } from './helpers.mjs';
import * as secure from './stubs/expo-secure-store.mjs';
import * as asyncStore from './stubs/async-storage.mjs';
import * as browser from './stubs/expo-auth-session.mjs';
import { Platform } from './stubs/react-native.mjs';

process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_LINK_HOST = 'auth.example.com';
process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID = 'google-web-client';
process.env.EXPO_PUBLIC_KAKAO_CLIENT_ID = 'kakao-rest-key';
const { socialLogin, errorMessage, errorNeedsSupport } = await import('../../src/auth/index.ts');
const { clearSession, getSession } = await import('../../src/auth/session.ts');

const KEY = 'bu.auth.session.v1';
let seq;
// 사용자가 로그인·동의를 마치고 provider 가 callback 으로 code/state 를 돌려준 상황
const consent = (over = {}) => (req) => ({
  type: 'success',
  params: { code: `CODE-${++seq}`, state: req.state, ...over },
  url: 'https://auth.example.com/oauth/google/callback?code=x',
});
const backend = (status, body) => mockFetch(async () => reply(status, body));
const noSessionStored = () => assert.equal(secure.store.has(KEY), false, '실패했는데 세션이 저장됨');

beforeEach(async () => {
  Platform.OS = 'android';
  seq = 0;
  await clearSession();
  secure.__reset();
  asyncStore.__reset();
  browser.__reset();
  browser.control.next = consent();
  backend(500);
});

// ── 요청 계약 ────────────────────────────────────────────────────────────

test('Google 최초 요청: authorization 요청 구성 + 백엔드 POST 본문(code/redirect_uri/code_verifier)', async () => {
  const calls = backend(200, loginBody());
  const session = await socialLogin('google');

  // authorization 요청(브라우저)
  const req = browser.requests[0].config;
  assert.equal(req.clientId, 'google-web-client');
  assert.equal(req.responseType, 'code');
  assert.equal(req.usePKCE, true);
  assert.equal(req.codeChallengeMethod, 'S256');
  assert.deepEqual(req.scopes, ['openid', 'email', 'profile']);
  assert.equal(browser.requests[0].discovery.authorizationEndpoint, 'https://accounts.google.com/o/oauth2/v2/auth');

  // 백엔드 호출
  assert.equal(calls.length, 1, 'code 는 백엔드에 한 번만 전송');
  const c = calls[0];
  assert.equal(c.method, 'POST');
  assert.equal(c.path, '/v1/auth/oauth/google');
  assert.equal(c.headers['Content-Type'], 'application/json');
  assert.equal(c.headers.Authorization, undefined);
  assert.deepEqual(Object.keys(c.body).sort(), ['code', 'code_verifier', 'redirect_uri']);
  assert.equal(c.body.code, 'CODE-1');
  assert.equal(c.body.code_verifier, browser.requests[0].codeVerifier);
  assert.match(c.body.code_verifier, /^VERIFIER-/);

  // §9.5 — authorization 요청에 쓴 redirect_uri 와 백엔드로 보낸 redirect_uri 가 바이트 단위로 동일
  assert.equal(c.body.redirect_uri, 'https://auth.example.com/oauth/google/callback');
  assert.equal(c.body.redirect_uri, req.redirectUri);

  assert.equal(session.user.nickname, 'BottleFriend');
  assert.equal(getSession().accessToken, 'ACCESS-1');
});

test('Kakao: 경로·client id·redirect·scope', async () => {
  const calls = backend(200, loginBody());
  await socialLogin('kakao');
  assert.equal(calls[0].path, '/v1/auth/oauth/kakao');
  assert.equal(calls[0].body.redirect_uri, 'https://auth.example.com/oauth/kakao/callback');
  const cfg = browser.requests[0].config;
  assert.equal(cfg.clientId, 'kakao-rest-key');
  assert.deepEqual(cfg.scopes, []);
  assert.equal(browser.requests[0].promptOptions.preferUniversalLinks, undefined);
  assert.equal(browser.requests[0].discovery.authorizationEndpoint, 'https://kauth.kakao.com/oauth/authorize');
});

test('iOS + https redirect → preferUniversalLinks: true 로 Universal Link 콜백 활성화', async () => {
  Platform.OS = 'ios';
  const calls = backend(200, loginBody());
  await socialLogin('kakao');
  assert.equal(calls[0].body.redirect_uri, 'https://auth.example.com/oauth/kakao/callback');
  assert.equal(browser.requests[0].promptOptions.preferUniversalLinks, true);
});

test('nickname 은 JSON 최상위 필드로, 앞뒤 공백 제거 후 전송', async () => {
  const calls = backend(200, loginBody());
  await socialLogin('google', '  BottleFriend  ');
  assert.equal(calls[0].body.nickname, 'BottleFriend');
  assert.deepEqual(Object.keys(calls[0].body).sort(), ['code', 'code_verifier', 'nickname', 'redirect_uri']);
});

test('nickname 이 없거나 공백뿐이면 필드 자체를 보내지 않는다(기존 계정 로그인)', async () => {
  for (const nick of [undefined, '', '   ']) {
    const calls = backend(200, loginBody());
    await socialLogin('google', nick);
    assert.ok(!('nickname' in calls[0].body), `nickname=${JSON.stringify(nick)}`);
  }
});

// ── state / 취소 / 오류 — 어느 경우에도 code 를 백엔드로 보내지 않는다 ──────────

test('state 불일치 → state_mismatch, 백엔드 호출 없음', async () => {
  const calls = backend(200, loginBody());
  browser.control.next = consent({ state: 'FORGED-STATE' });
  await assert.rejects(socialLogin('google'), (e) => e.code === 'state_mismatch');
  assert.equal(calls.length, 0, '검증 실패한 code 가 백엔드로 전송됨(CSRF 방어 실패)');
  noSessionStored();
});

test('라이브러리가 먼저 state 불일치를 잡아 type:"error"(code=state_mismatch)로 돌려줘도 state_mismatch — 백엔드 호출 없음', async () => {
  // 실제 expo-auth-session.parseReturnUrl 의 동작(웹 구동에서 확인): 불일치면 success 가 아니라 error 로 반환한다.
  const calls = backend(200, loginBody());
  browser.control.next = () => ({ type: 'error', error: { code: 'state_mismatch', description: 'Cross-Site request verification failed.' }, errorCode: 'state_mismatch', params: {}, url: 'u' });
  await assert.rejects(socialLogin('google'), (e) => e.code === 'state_mismatch');
  assert.equal(calls.length, 0);
  noSessionStored();
});

test('callback 에 state 가 없어도 중단', async () => {
  const calls = backend(200, loginBody());
  browser.control.next = () => ({ type: 'success', params: { code: 'CODE-X' }, url: 'u' });
  await assert.rejects(socialLogin('google'), (e) => e.code === 'state_mismatch');
  assert.equal(calls.length, 0);
});

test('사용자 취소/브라우저 닫힘 → cancelled, 백엔드 호출 없음', async () => {
  const calls = backend(200, loginBody());
  for (const type of ['cancel', 'dismiss']) {
    browser.control.next = () => ({ type });
    await assert.rejects(socialLogin('google'), (e) => e.code === 'cancelled', type);
  }
  assert.equal(calls.length, 0);
  noSessionStored();
});

test('provider 오류 응답(access_denied 등) → oauth_exchange_failed, 백엔드 호출 없음', async () => {
  const calls = backend(200, loginBody());
  browser.control.next = () => ({ type: 'error', error: { description: 'access denied' }, params: { error: 'access_denied' } });
  await assert.rejects(socialLogin('google'), (e) => e.code === 'oauth_exchange_failed');
  browser.control.next = () => ({ type: 'error', error: null, params: { error: 'access_denied' } });
  await assert.rejects(socialLogin('google'), (e) => e.code === 'oauth_exchange_failed');
  assert.equal(calls.length, 0);
});

test('code 가 없는 success / locked·opened 등 미완료 결과 → oauth_exchange_failed, 백엔드 호출 없음', async () => {
  const calls = backend(200, loginBody());
  browser.control.next = (req) => ({ type: 'success', params: { state: req.state }, url: 'u' });
  await assert.rejects(socialLogin('google'), (e) => e.code === 'oauth_exchange_failed');
  for (const type of ['locked', 'opened']) {
    browser.control.next = () => ({ type });
    await assert.rejects(socialLogin('google'), (e) => e.code === 'oauth_exchange_failed', type);
  }
  assert.equal(calls.length, 0);
});

// ── 신규 가입(닉네임) 흐름 — code 1회용 ─────────────────────────────────────

test('닉네임 없이 신규 가입 → 422 nickname_required, 저장 없음. 닉네임 입력 후엔 "새 code" 로 재시도', async () => {
  const calls = mockFetch(async (c) =>
    c.body.nickname ? reply(200, loginBody()) : reply(422, { detail: { code: 'nickname_required' } }));

  await assert.rejects(socialLogin('google'), (e) => e.code === 'nickname_required' && e.status === 422);
  noSessionStored();
  assert.equal(calls.length, 1);

  const session = await socialLogin('google', 'BottleFriend');
  assert.equal(calls.length, 2);
  assert.equal(browser.requests.length, 2, '브라우저 로그인을 다시 시작해야 새 code 를 받는다');
  assert.notEqual(calls[0].body.code, calls[1].body.code, '소모된 code 를 재사용하면 401 oauth_exchange_failed');
  assert.notEqual(browser.requests[0].state, browser.requests[1].state, 'state 는 매 로그인마다 새로');
  assert.ok(!('nickname' in calls[0].body));
  assert.equal(calls[1].body.nickname, 'BottleFriend');
  assert.equal(session.user.nickname, 'BottleFriend');
});

test('§9-7 가입 화면 경로: 닉네임을 먼저 받아 보내면 브라우저 1번·백엔드 1번으로 가입 완료', async () => {
  const calls = mockFetch(async (c) =>
    c.body.nickname ? reply(200, loginBody()) : reply(422, { detail: { code: 'nickname_required' } }));

  const session = await socialLogin('kakao', 'BottleFriend');
  assert.equal(browser.requests.length, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].body.nickname, 'BottleFriend');
  assert.equal(session.user.nickname, 'BottleFriend');
});

// ── 백엔드 오류 → 앱 오류 코드 (백엔드 확정 표) ─────────────────────────────

test('백엔드 오류 표가 그대로 앱 오류 코드로 전달되고, 어떤 경우에도 세션이 저장되지 않는다', async () => {
  const table = [
    [401, { detail: { code: 'oauth_exchange_failed', message: 'OAuth token exchange failed' } }, 'oauth_exchange_failed'],
    [403, { detail: { code: 'user_unavailable' } }, 'user_unavailable'],
    [409, { detail: { code: 'nickname_already_taken' } }, 'nickname_already_taken'],
    [409, { detail: { code: 'social_account_conflict' } }, 'social_account_conflict'],
    [422, { detail: { code: 'nickname_required' } }, 'nickname_required'],
    [422, { detail: { code: 'invalid_nickname' } }, 'invalid_nickname'],
    [422, { detail: [{ loc: ['body', 'redirect_uri'], msg: 'field required', type: 'missing' }] }, 'validation_error'],
  ];
  for (const [status, body, want] of table) {
    backend(status, body);
    await assert.rejects(socialLogin('google', 'BottleFriend'), (e) => e.code === want && e.status === status, `${status} ${want}`);
    noSessionStored();
  }
});

test('네트워크 오류 → network_error', async () => {
  mockFetch(async () => new TypeError('fetch failed'));
  await assert.rejects(socialLogin('google'), (e) => e.code === 'network_error');
  noSessionStored();
});

// ── 저장 위치 / 로그 유출 ────────────────────────────────────────────────

test('성공 시 세션은 SecureStore 에만 저장(AsyncStorage 에는 토큰 없음)', async () => {
  backend(200, loginBody());
  await socialLogin('google');
  assert.equal(JSON.parse(secure.store.get(KEY)).refreshToken, 'REFRESH-1');
  assert.equal(asyncStore.store.size, 0);
});

test('§9.10 — 성공·실패 흐름 전체에서 code/verifier/토큰이 콘솔이나 오류 객체에 남지 않는다', async () => {
  const secrets = ['ACCESS-1', 'REFRESH-1', 'CODE-', 'VERIFIER-'];
  const cap = captureConsole();
  const thrown = [];
  try {
    backend(200, loginBody());
    await socialLogin('google', 'BottleFriend');
    await socialLogin('kakao');
    for (const [status, body] of [[401, { detail: { code: 'oauth_exchange_failed' } }], [422, { detail: { code: 'nickname_required' } }]]) {
      backend(status, body);
      await socialLogin('google').catch((e) => thrown.push(e));
    }
    mockFetch(async () => new TypeError('fetch failed'));
    await socialLogin('google').catch((e) => thrown.push(e));
    browser.control.next = consent({ state: 'FORGED' });
    await socialLogin('google').catch((e) => thrown.push(e));
  } finally {
    cap.restore();
  }
  assert.ok(thrown.length >= 4);
  const surfaces = [...cap.lines, ...thrown.flatMap((e) => [e.message, String(e), JSON.stringify(e)])];
  for (const s of secrets) {
    assert.ok(!surfaces.some((line) => line.includes(s)), `${s} 가 로그/오류에 노출됨`);
  }
});

test('닉네임 입력 후 재연동(reauth)은 Google 계정 선택(prompt=select_account)을 생략 — 첫 시도는 유지', async () => {
  mockFetch(async (c) => (c.body.nickname ? reply(200, loginBody()) : reply(422, { error: { code: 'nickname_required', message: 'm' } })));
  await assert.rejects(socialLogin('google'), (e) => e.code === 'nickname_required');
  await socialLogin('google', 'BottleFriend', { reauth: true });
  assert.deepEqual(browser.requests[0].config.extraParams, { prompt: 'select_account' }, '첫 시도: 계정 선택');
  assert.equal(browser.requests[1].config.extraParams, undefined, '재연동: 방금 계정으로 바로 복귀');
  assert.equal(browser.requests[1].config.usePKCE, true, 'reauth 여도 PKCE·state 는 그대로');
});

test('Kakao reauth 는 scope 등 다른 extraParams 를 보존한다', async () => {
  backend(200, loginBody());
  await socialLogin('kakao', 'BottleFriend', { reauth: true });
  assert.equal(browser.requests[0].config.extraParams, undefined); // 기본 Kakao 는 extraParams 없음 → 그대로
});

test('Android Google/Kakao 409 account_exists_with_different_method: 가용 수단(Google/Kakao)만 안내하고 Apple 전용이면 지원 안내', async () => {
  const { setLang } = await import('../../src/i18n/index.ts');
  setLang('ko');
  Platform.OS = 'android';
  try {
    for (const provider of ['google', 'kakao']) {
      await clearSession();
      secure.__reset();
      backend(409, {
        error: {
          code: 'account_exists_with_different_method',
          message: 'Account already exists (RAW)',
          existing_providers: ['apple', 'google'],
        },
      });
      await assert.rejects(socialLogin(provider), (e) => {
        assert.equal(e.code, 'account_exists_with_different_method');
        assert.equal(e.message, 'account_exists_with_different_method');
        assert.deepEqual(e.existingProviders, ['apple', 'google']);
        // Android 에서는 Apple 버튼이 숨겨지므로 Google 만 안내한다
        assert.equal(errorMessage(e), '이미 Google로 가입된 계정이 있어요. 기존 로그인 방식으로 다시 로그인해 주세요.');
        assert.equal(errorNeedsSupport(e), false);
        return true;
      });
      assert.equal(getSession(), null, `${provider}: 세션 생성 금지`);
      assert.equal(secure.store.size, 0, `${provider}: 토큰 저장 금지`);
    }

    // Android 에서 Apple 전용 계정과 충돌 시 지원 안내로 전환
    backend(409, {
      error: {
        code: 'account_exists_with_different_method',
        message: 'RAW_SERVER_MSG',
        existing_providers: ['apple'],
      },
    });
    await assert.rejects(socialLogin('google'), (e) => {
      assert.equal(e.code, 'account_exists_with_different_method');
      assert.equal(e.message, 'account_exists_with_different_method');
      assert.equal(
        errorMessage(e),
        '이미 다른 방식으로 가입된 계정이 있어요. 지금 앱에서는 해당 방식으로 로그인할 수 없어요. 고객지원으로 문의해 주세요.',
      );
      assert.equal(errorNeedsSupport(e), true);
      return true;
    });
    noSessionStored();
  } finally {
    setLang('en');
  }
});

test('iOS Universal Link(preferUniversalLinks) 경로에서 Google/Kakao 409 account_exists_with_different_method 처리', async () => {
  const { setLang } = await import('../../src/i18n/index.ts');
  setLang('ko');
  Platform.OS = 'ios';
  try {
    for (const provider of ['google', 'kakao']) {
      await clearSession();
      secure.__reset();
      browser.__reset();
      browser.control.next = consent();
      const calls = backend(409, {
        error: {
          code: 'account_exists_with_different_method',
          message: 'RAW_IOS_UL_SECRET',
          existing_providers: ['apple', 'email'],
        },
      });
      await assert.rejects(socialLogin(provider), (e) => {
        assert.equal(e.code, 'account_exists_with_different_method');
        assert.equal(e.message, 'account_exists_with_different_method');
        // iOS + EMAIL_AUTH_ENABLED=false → Apple 만 안내(이메일은 제외)
        assert.equal(errorMessage(e), '이미 Apple로 가입된 계정이 있어요. 기존 로그인 방식으로 다시 로그인해 주세요.');
        assert.equal(errorNeedsSupport(e), false);
        return true;
      });
      assert.equal(browser.requests.length, 1);
      assert.equal(browser.requests[0].promptOptions.preferUniversalLinks, true, `${provider}: iOS Universal Link 활성화`);
      assert.equal(calls[0].body.redirect_uri, `https://auth.example.com/oauth/${provider}/callback`);
      assert.equal(getSession(), null, `${provider}: 세션 생성 금지`);
      assert.equal(secure.store.size, 0, `${provider}: 토큰 저장 금지`);
    }

    // iOS Universal Link 에서 email 전용(현재 빌드 비활성) 충돌 → 지원 안내
    browser.__reset();
    browser.control.next = consent();
    backend(409, {
      error: {
        code: 'account_exists_with_different_method',
        message: 'RAW_EMAIL_ONLY',
        existing_providers: ['email'],
      },
    });
    await assert.rejects(socialLogin('kakao'), (e) => {
      assert.equal(e.code, 'account_exists_with_different_method');
      assert.equal(
        errorMessage(e),
        '이미 다른 방식으로 가입된 계정이 있어요. 지금 앱에서는 해당 방식으로 로그인할 수 없어요. 고객지원으로 문의해 주세요.',
      );
      assert.equal(errorNeedsSupport(e), true);
      return true;
    });
    assert.equal(browser.requests[0].promptOptions.preferUniversalLinks, true);
    noSessionStored();
  } finally {
    setLang('en');
  }
});
