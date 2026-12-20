// BUProvider(스토어) 수준 409 account_exists_with_different_method 회귀 테스트.
// 실제 BUProvider 를 React 19(createRoot + act)로 마운트해
//  - pendingSignupToken / pendingAppleName / socialNicknamePrompt / authName 정리
//  - 화면 상태(authError / authErrorCode / authErrorSupport / authBusy / profile)
//  - iOS Universal Link(preferUniversalLinks) Google/Kakao 409 및 Android Apple 전용 409 지원 페이지 열기
// 를 검증한다.
// 실행: npm run test:state
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { mockFetch, reply, loginBody } from '../auth/helpers.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import * as browser from '../auth/stubs/expo-auth-session.mjs';
import * as apple from '../auth/stubs/expo-apple-authentication.mjs';
import * as webBrowser from '../auth/stubs/expo-web-browser.mjs';
import { Platform, Linking, openedLinkingUrls } from '../auth/stubs/react-native.mjs';

process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_LINK_HOST = 'auth.example.com';
process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID = 'google-web-client';
process.env.EXPO_PUBLIC_KAKAO_CLIENT_ID = 'kakao-rest-key';

// 최소 DOM 환경 — BUProvider(<Ctx.Provider>{children}</Ctx.Provider>)를 react-dom/client 로 마운트하기 위함
class FakeNode {}
class FakeElement extends FakeNode {}
globalThis.Node = FakeNode;
globalThis.Element = FakeElement;
globalThis.HTMLElement = FakeElement;
globalThis.HTMLIFrameElement = class extends FakeElement {};
const makeEl = (tag) => Object.assign(new FakeElement(), {
  nodeType: 1,
  tagName: tag.toUpperCase(),
  nodeName: tag.toUpperCase(),
  childNodes: [],
  children: [],
  style: {},
  ownerDocument: null,
  appendChild(c) { this.childNodes.push(c); c.parentNode = this; return c; },
  removeChild(c) { this.childNodes = this.childNodes.filter((x) => x !== c); c.parentNode = null; return c; },
  insertBefore(c) { this.childNodes.push(c); c.parentNode = this; return c; },
  addEventListener() {},
  removeEventListener() {},
  setAttribute() {},
  removeAttribute() {},
});
const fakeDoc = {
  nodeType: 9,
  documentElement: makeEl('html'),
  body: makeEl('body'),
  activeElement: null,
  createElement: (t) => { const e = makeEl(t); e.ownerDocument = fakeDoc; return e; },
  createTextNode: (t) => ({ nodeType: 3, nodeValue: t, ownerDocument: fakeDoc }),
  createComment: (t) => ({ nodeType: 8, nodeValue: t, ownerDocument: fakeDoc }),
  createElementNS: (_ns, t) => { const e = makeEl(t); e.ownerDocument = fakeDoc; return e; },
  addEventListener() {},
  removeEventListener() {},
};
fakeDoc.documentElement.ownerDocument = fakeDoc;
fakeDoc.body.ownerDocument = fakeDoc;
globalThis.window = globalThis;
globalThis.document = fakeDoc;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { createRoot } = await import('react-dom/client');
const { BUProvider, useBU } = await import('../../src/state/store.tsx');
const { isSignedIn } = await import('../../src/state/authNav.ts');
const { backStep } = await import('../../src/state/useHardwareBack.ts');
const { clearSession, getSession } = await import('../../src/auth/session.ts');
const { openSupportPage, SUPPORT_URL } = await import('../../src/legal/privacy.ts');
const { setLang } = await import('../../src/i18n/index.ts');

const SESSION_KEY = 'bu.auth.session.v1';
let seq = 0;
const consent = (over = {}) => (req) => ({
  type: 'success',
  params: { code: `CODE-${++seq}`, state: req.state, ...over },
  url: 'https://auth.example.com/oauth/kakao/callback?code=x',
});

let root = null;
let storeApi = null;

async function mountStore() {
  const container = fakeDoc.createElement('div');
  function Probe() {
    storeApi = useBU();
    return null;
  }
  root = createRoot(container);
  await act(async () => {
    root.render(React.createElement(BUProvider, null, React.createElement(Probe)));
  });
  // 초기 세션 복구 effect 가 끝날 때까지 한 틱 대기
  await act(async () => {
    await new Promise((r) => setTimeout(r, 10));
  });
  return () => storeApi;
}

beforeEach(async () => {
  Platform.OS = 'ios';
  setLang('ko');
  seq = 0;
  await clearSession();
  secure.__reset();
  asyncStore.__reset();
  browser.__reset();
  apple.__reset();
  webBrowser.__reset();
  Linking.__reset();
  browser.control.next = consent();
  mockFetch(async () => reply(500, {}));
});

afterEach(async () => {
  if (root) {
    await act(async () => { root.unmount(); });
    root = null;
    storeApi = null;
  }
  setLang('ko');
});

test('BUProvider: /v1/auth/oauth/complete 409 시 pendingSignupToken·socialNicknamePrompt·authName 정리 및 로그인 화면 복귀', async () => {
  const get = await mountStore();

  // 1) Kakao 1차 로그인 → 422 nickname_required + signup_token
  const calls = mockFetch(async (req) => {
    if (req.path === '/v1/auth/oauth/kakao') {
      return reply(422, {
        error: { code: 'nickname_required', message: 'need nick', signup_token: 'STOK-409' },
      });
    }
    if (req.path === '/v1/auth/oauth/complete') {
      return reply(409, {
        error: {
          code: 'account_exists_with_different_method',
          message: 'RAW_COMPLETE_SECRET',
          existing_providers: ['google'],
        },
      });
    }
    return reply(500, {});
  });

  await act(async () => {
    await get().socialLogin('kakao');
  });
  assert.equal(get().st.socialNicknamePrompt, 'kakao', '닉네임 화면 진입');
  assert.equal(get().st.authError, null);
  assert.equal(browser.requests[0].promptOptions.preferUniversalLinks, true, 'iOS Universal Link 사용');

  // 2) 닉네임 입력 후 제출 → /v1/auth/oauth/complete 409
  await act(async () => {
    get().set({ authName: 'NewBottle' });
  });
  await act(async () => {
    await get().submitSocialNickname();
  });

  const completeCalls = calls.filter((c) => c.path === '/v1/auth/oauth/complete');
  assert.equal(completeCalls.length, 1);
  assert.equal(completeCalls[0].body.signup_token, 'STOK-409');

  // 화면 상태 검증: 닉네임 단계 종료(로그인 화면 복귀), 입력값 정리, 정확한 안내, 세션/토큰 없음
  assert.equal(get().st.socialNicknamePrompt, null);
  assert.equal(get().st.authName, '');
  assert.equal(get().st.authBusy, null);
  assert.equal(get().st.authErrorCode, 'account_exists_with_different_method');
  assert.equal(get().st.authError, '이미 Google로 가입된 계정이 있어요. 기존 로그인 방식으로 다시 로그인해 주세요.');
  assert.equal(get().st.authErrorSupport, false);
  assert.equal(isSignedIn(get().st.profile), false);
  assert.equal(getSession(), null);
  assert.equal(secure.store.has(SESSION_KEY), false);

  // 3) pendingSignupToken 이 실제로 비워졌는지 검증 —
  // 닉네임 상태를 다시 세팅해 제출해도 옛 signup_token 으로 /complete 를 호출하지 않고 reauth 경로(/oauth/kakao)로 간다
  const calls2 = mockFetch(async (req) => {
    if (req.path === '/v1/auth/oauth/complete') {
      throw new Error('stale pendingSignupToken must not be reused');
    }
    return reply(200, loginBody());
  });
  await act(async () => {
    get().set({ socialNicknamePrompt: 'kakao', authName: 'RetryNick' });
  });
  await act(async () => {
    await get().submitSocialNickname();
  });
  assert.equal(calls2.filter((c) => c.path === '/v1/auth/oauth/complete').length, 0, '이전 signup_token 재사용 금지');
  assert.equal(calls2.filter((c) => c.path === '/v1/auth/oauth/kakao').length, 1, '토큰 비워져 reauth 로 폴백');
});

test('BUProvider: Apple 닉네임 재시도 409(email 전용) 시 pendingAppleName·socialNicknamePrompt 정리 및 고객지원 안내 활성화', async () => {
  const get = await mountStore();

  // 1) Apple 1차 로그인(fullName 포함) → 422 nickname_required (signup_token 없음 → reauth 폴백)
  apple.control.next = () => ({
    user: 'apple-sub-409',
    identityToken: 'APPLE-ID-1',
    authorizationCode: 'APPLE-CODE-1',
    fullName: { givenName: 'Gildong', familyName: 'Hong' },
  });
  mockFetch(async () => reply(422, { error: { code: 'nickname_required', message: 'need nick' } }));

  await act(async () => {
    await get().socialLogin('apple');
  });
  assert.equal(get().st.socialNicknamePrompt, 'apple');

  // 2) 닉네임 입력 후 Apple 재연동(이번엔 Apple 이 fullName=null 반환) → 409 email 전용(현재 빌드 비활성)
  apple.control.next = () => ({
    user: 'apple-sub-409',
    identityToken: 'APPLE-ID-2',
    authorizationCode: 'APPLE-CODE-2',
    fullName: null,
  });
  const calls1 = mockFetch(async () => reply(409, {
    error: {
      code: 'account_exists_with_different_method',
      message: 'RAW_APPLE_EMAIL_ONLY',
      existing_providers: ['email'],
    },
  }));

  await act(async () => {
    get().set({ authName: 'HongNick' });
  });
  await act(async () => {
    await get().submitSocialNickname();
  });

  // 2차 요청에는 1차에서 캐시된 full_name 이 전달됐어야 함
  assert.equal(calls1[0].path, '/v1/auth/oauth/apple');
  assert.equal(calls1[0].body.full_name, 'Gildong Hong');

  // 409 처리 후 상태: 닉네임 화면 닫힘, authName 비움, 지원 버튼 활성화, 세션/토큰 없음
  assert.equal(get().st.socialNicknamePrompt, null);
  assert.equal(get().st.authName, '');
  assert.equal(get().st.authBusy, null);
  assert.equal(get().st.authErrorCode, 'account_exists_with_different_method');
  assert.equal(
    get().st.authError,
    '이미 다른 방식으로 가입된 계정이 있어요. 지금 앱에서는 해당 방식으로 로그인할 수 없어요. 고객지원으로 문의해 주세요.',
  );
  assert.equal(get().st.authErrorSupport, true);
  assert.equal(isSignedIn(get().st.profile), false);
  assert.equal(getSession(), null);
  assert.equal(secure.store.has(SESSION_KEY), false);

  // 3) pendingAppleName 이 실제로 비워졌는지 검증 —
  // 이후 같은 Apple user 로 reauth 시도를 해도 이전 full_name 이 더 이상 전송되지 않는다
  const calls2 = mockFetch(async () => reply(200, loginBody()));
  await act(async () => {
    await get().socialLogin('apple', 'FreshNick', { reauth: true });
  });
  assert.equal(calls2[0].path, '/v1/auth/oauth/apple');
  assert.equal('full_name' in calls2[0].body, false, '409 이후 pendingAppleName 캐시가 비워져야 함');
});

test('BUProvider: iOS Universal Link Google/Kakao 409 및 Android Apple 전용 409 + 지원 페이지 열기', async () => {
  const get = await mountStore();

  // 1) iOS Universal Link Google/Kakao 409
  Platform.OS = 'ios';
  for (const provider of ['google', 'kakao']) {
    browser.__reset();
    browser.control.next = consent();
    mockFetch(async () => reply(409, {
      error: {
        code: 'account_exists_with_different_method',
        message: 'RAW_UL_MSG',
        existing_providers: ['apple', 'email'],
      },
    }));
    await act(async () => {
      await get().socialLogin(provider);
    });
    assert.equal(browser.requests[0].promptOptions.preferUniversalLinks, true, `${provider}: preferUniversalLinks`);
    assert.equal(get().st.socialNicknamePrompt, null);
    assert.equal(get().st.authErrorCode, 'account_exists_with_different_method');
    assert.equal(get().st.authError, '이미 Apple로 가입된 계정이 있어요. 기존 로그인 방식으로 다시 로그인해 주세요.');
    assert.equal(get().st.authErrorSupport, false);
    assert.equal(isSignedIn(get().st.profile), false);
    assert.equal(getSession(), null);
  }

  // 2) Android 에서 Apple 전용 계정과 충돌 시 지원 안내 + openSupportPage() 동작 확인
  Platform.OS = 'android';
  setLang('en');
  mockFetch(async () => reply(409, {
    error: {
      code: 'account_exists_with_different_method',
      message: 'RAW_ANDROID_APPLE',
      existing_providers: ['apple'],
    },
  }));
  await act(async () => {
    await get().socialLogin('google');
  });
  assert.equal(
    get().st.authError,
    'An account already exists with a different sign-in method that isn’t available in this app. Please contact support.',
  );
  assert.equal(get().st.authErrorSupport, true);

  // 지원 페이지 열기 (네이티브 WebBrowser & 웹 Linking)
  await openSupportPage();
  assert.deepEqual(webBrowser.openedUrls, [SUPPORT_URL]);
  assert.equal(SUPPORT_URL, 'https://bottle-universe.github.io/Bottle_Universe_FE/#support');

  Platform.OS = 'web';
  await openSupportPage();
  assert.deepEqual(openedLinkingUrls, [SUPPORT_URL]);
});

test('BUProvider: 로그인 경로 503(auth_temporarily_unavailable·과도기 provider_revoke_failed·미등록 5xx)은 탈퇴 문구 대신 일반 일시 오류를 표시', async () => {
  const get = await mountStore();

  // 1) Apple socialLogin 503 auth_temporarily_unavailable
  mockFetch(async () => reply(503, { error: { code: 'auth_temporarily_unavailable', message: 'lock timeout' } }));
  await act(async () => { await get().socialLogin('apple'); });
  assert.equal(get().st.authErrorCode, 'auth_temporarily_unavailable');
  assert.equal(get().st.authError, '로그인 처리가 일시적으로 지연되고 있어요. 잠시 후 다시 시도해 주세요.');
  assert.equal(get().st.authErrorSupport, false);
  assert.equal(getSession(), null);

  // 2) 과도기 호환: Apple socialLogin 503 provider_revoke_failed → 탈퇴 문구가 아니라 일시 오류 문구
  mockFetch(async () => reply(503, { error: { code: 'provider_revoke_failed', message: 'lock timeout' } }));
  await act(async () => { await get().socialLogin('apple'); });
  assert.equal(get().st.authError, '로그인 처리가 일시적으로 지연되고 있어요. 잠시 후 다시 시도해 주세요.');
  assert.ok(!get().st.authError.includes('해제'));
  assert.ok(!get().st.authError.includes('보존'));
  assert.equal(get().st.authErrorSupport, false);

  // 3) submitSocialNickname(/v1/auth/oauth/complete) 503 provider_revoke_failed 및 미등록 503 코드
  mockFetch(async (req) => {
    if (req.path === '/v1/auth/oauth/kakao') {
      return reply(422, { error: { code: 'nickname_required', signup_token: 'STOK-503' } });
    }
    return reply(503, { error: { code: 'provider_revoke_failed', message: 'lock timeout' } });
  });
  await act(async () => { await get().socialLogin('kakao'); });
  await act(async () => { get().set({ authName: 'TempNick' }); });
  await act(async () => { await get().submitSocialNickname(); });
  assert.equal(get().st.socialNicknamePrompt, 'kakao', '일시 503 은 닉네임 화면에서 재시도 가능');
  assert.equal(get().st.authError, '로그인 처리가 일시적으로 지연되고 있어요. 잠시 후 다시 시도해 주세요.');

  // 미등록 503 코드도 unknown 대신 서버 일시 오류 문구
  mockFetch(async () => reply(503, { error: { code: 'some_new_backend_503', message: 'raw' } }));
  await act(async () => { await get().submitSocialNickname(); });
  assert.equal(get().st.authErrorCode, 'internal_server_error');
  assert.equal(get().st.authError, '서버에 일시적인 문제가 있습니다. 잠시 후 다시 시도해 주세요.');

  // 4) Android 뒤로가기(backStep + cancelSocialNickname)로 닉네임 화면을 닫으면 오류·입력값·pendingSignupToken 모두 정리
  await act(async () => { get().set({ page: 'auth', authErrorSupport: true }); });
  await act(async () => {
    const handled = backStep(get().st, get().set, () => {}, get().cancelSocialNickname);
    assert.equal(handled, true);
  });
  assert.equal(get().st.socialNicknamePrompt, null);
  assert.equal(get().st.authName, '');
  assert.equal(get().st.authError, null);
  assert.equal(get().st.authErrorCode, null);
  assert.equal(get().st.authErrorSupport, false);

  // pendingSignupToken 도 비워져 /complete 가 재호출되지 않음을 확인
  const callsAfterBack = mockFetch(async (req) => {
    if (req.path === '/v1/auth/oauth/complete') throw new Error('stale signup_token must be cleared on Android back');
    return reply(200, loginBody());
  });
  await act(async () => { get().set({ socialNicknamePrompt: 'kakao', authName: 'FreshAfterBack' }); });
  await act(async () => { await get().submitSocialNickname(); });
  assert.equal(callsAfterBack.filter((c) => c.path === '/v1/auth/oauth/complete').length, 0);
  assert.equal(callsAfterBack.filter((c) => c.path === '/v1/auth/oauth/kakao').length, 1);
});
