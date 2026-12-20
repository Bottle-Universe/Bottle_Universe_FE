// redirect_uri 우선순위(명시값 > App Link > 앱 스킴)와 provider 설정 기본값.
// config.ts 는 env 를 import 시점에 읽으므로, 쿼리 문자열로 매번 새 모듈 인스턴스를 만들어 검증한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Platform } from './stubs/react-native.mjs';

let n = 0;
async function load(env = {}, os = 'android') {
  for (const k of Object.keys(process.env)) if (k.startsWith('EXPO_PUBLIC_')) delete process.env[k];
  Object.assign(process.env, env);
  Platform.OS = os;
  return import(`../../src/auth/config.ts?case=${++n}`);
}

test('Android + AUTH_LINK_HOST → https App Link (백엔드 확정 형식)', async () => {
  const c = await load({ EXPO_PUBLIC_AUTH_LINK_HOST: 'auth.example.com', EXPO_PUBLIC_GOOGLE_CLIENT_ID: 'g' });
  assert.equal(c.providerConfig('google').redirectUri, 'https://auth.example.com/oauth/google/callback');
  assert.equal(c.providerConfig('kakao').redirectUri, 'https://auth.example.com/oauth/kakao/callback');
});

test('호스트에 https:// 와 끝 슬래시를 붙여 넣어도 정규화', async () => {
  const c = await load({ EXPO_PUBLIC_AUTH_LINK_HOST: ' https://auth.example.com/ ' });
  assert.equal(c.AUTH_LINK_HOST, 'auth.example.com');
  assert.equal(c.providerConfig('google').redirectUri, 'https://auth.example.com/oauth/google/callback');
});

test('명시 EXPO_PUBLIC_*_REDIRECT_URI 가 App Link 보다 우선(provider 별로 독립)', async () => {
  const c = await load({
    EXPO_PUBLIC_AUTH_LINK_HOST: 'auth.example.com',
    EXPO_PUBLIC_GOOGLE_REDIRECT_URI: 'https://custom.example.com/cb',
  });
  assert.equal(c.providerConfig('google').redirectUri, 'https://custom.example.com/cb');
  assert.equal(c.providerConfig('kakao').redirectUri, 'https://auth.example.com/oauth/kakao/callback');
});

test('호스트 미설정 → 앱 스킴 기본값(도메인 확정 전 로컬 개발)', async () => {
  const c = await load({});
  assert.equal(c.AUTH_LINK_HOST, undefined);
  assert.equal(c.providerConfig('google').redirectUri, 'bottleuniverse://oauth/google/callback');
  assert.equal(c.providerConfig('kakao').redirectUri, 'bottleuniverse://oauth/kakao/callback');
});

test('iOS + AUTH_LINK_HOST → https Universal Link, 웹은 fallback', async () => {
  const ios = await load({ EXPO_PUBLIC_AUTH_LINK_HOST: 'auth.example.com' }, 'ios');
  assert.equal(ios.providerConfig('google').redirectUri, 'https://auth.example.com/oauth/google/callback');
  assert.equal(ios.providerConfig('kakao').redirectUri, 'https://auth.example.com/oauth/kakao/callback');
  const web = await load({ EXPO_PUBLIC_AUTH_LINK_HOST: 'auth.example.com' }, 'web');
  assert.equal(web.providerConfig('google').redirectUri, 'bottleuniverse://oauth/google/callback');
});

test('인증 API 주소 우선순위: AUTH_API_URL > API_URL > localhost, 끝 슬래시 제거', async () => {
  assert.equal((await load({ EXPO_PUBLIC_AUTH_API_URL: 'http://a.test/', EXPO_PUBLIC_API_URL: 'http://b.test' })).AUTH_API_URL, 'http://a.test');
  assert.equal((await load({ EXPO_PUBLIC_API_URL: 'http://b.test//' })).AUTH_API_URL, 'http://b.test');
  assert.equal((await load({})).AUTH_API_URL, 'http://localhost:8000');
});

test('provider 기본값: PKCE on, Google scope, Kakao scope 비움, 엔드포인트', async () => {
  const c = await load({ EXPO_PUBLIC_GOOGLE_CLIENT_ID: 'g', EXPO_PUBLIC_KAKAO_CLIENT_ID: 'k' });
  const g = c.providerConfig('google');
  const k = c.providerConfig('kakao');
  assert.equal(g.usePKCE, true);
  assert.equal(k.usePKCE, true);
  assert.deepEqual(g.scopes, ['openid', 'email', 'profile']);
  assert.deepEqual(k.scopes, []);
  assert.equal(k.extraParams, undefined, 'Kakao scope 미설정 → scope 파라미터 없음(콘솔 기본 동의창)');
  assert.equal(g.clientId, 'g');
  assert.equal(k.clientId, 'k');
  assert.equal(g.authorizationEndpoint, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(k.authorizationEndpoint, 'https://kauth.kakao.com/oauth/authorize');
});

test('USE_PKCE=false 는 해당 provider 만 끈다', async () => {
  const c = await load({ EXPO_PUBLIC_GOOGLE_USE_PKCE: 'false' });
  assert.equal(c.providerConfig('google').usePKCE, false);
  assert.equal(c.providerConfig('kakao').usePKCE, true);
});

test('client id 미설정이면 isProviderConfigured=false', async () => {
  const c = await load({ EXPO_PUBLIC_GOOGLE_CLIENT_ID: '   ' });
  assert.equal(c.isProviderConfigured('google'), false);
  assert.equal(c.isProviderConfigured('kakao'), false);
  const d = await load({ EXPO_PUBLIC_GOOGLE_CLIENT_ID: 'g' });
  assert.equal(d.isProviderConfigured('google'), true);
});

test('§3 HTTPS 강제: 운영 빌드에서만 http 주소를 거부, https 는 허용', async () => {
  const http = await load({ EXPO_PUBLIC_AUTH_API_URL: 'http://api.example.com' });
  const https = await load({ EXPO_PUBLIC_AUTH_API_URL: 'https://api.example.com' });
  assert.equal(http.isInsecureAuthApi(), false, '__DEV__ 없음(Node/개발) → 허용');
  globalThis.__DEV__ = true;
  try {
    assert.equal(http.isInsecureAuthApi(), false, '개발 빌드 → 허용');
    globalThis.__DEV__ = false;
    assert.equal(http.isInsecureAuthApi(), true, '운영 빌드 + http → 거부');
    assert.equal(https.isInsecureAuthApi(), false, '운영 빌드 + https → 허용');
  } finally {
    delete globalThis.__DEV__;
  }
});

test('Kakao scope 는 쉼표 구분으로 extraParams.scope 에 — 공백·쉼표 어느 쪽으로 적어도 같음 (백엔드 v0.2 §3.2)', async () => {
  for (const raw of ['profile_nickname,account_email', 'profile_nickname account_email', ' profile_nickname , account_email ']) {
    const k = (await load({ EXPO_PUBLIC_KAKAO_SCOPES: raw })).providerConfig('kakao');
    assert.deepEqual(k.scopes, [], 'scopes 배열은 비워야 라이브러리가 공백 join 으로 덮어쓰지 않는다');
    assert.deepEqual(k.extraParams, { scope: 'profile_nickname,account_email' }, raw);
  }
  // Google 은 그대로 공백 구분 배열(라이브러리가 공백으로 join)
  const g = (await load({ EXPO_PUBLIC_GOOGLE_SCOPES: 'openid,email profile' })).providerConfig('google');
  assert.deepEqual(g.scopes, ['openid', 'email', 'profile']);
});

test('[Important 5] 운영 네이티브 빌드(__DEV__=false)에서는 커스텀 스킴 폴백·호스트 불일치·PKCE 해제를 차단한다', async () => {
  globalThis.__DEV__ = false;
  try {
    // 1) AUTH_LINK_HOST 미설정 → 커스텀 스킴으로 내려가지 않고 미설정 판정
    const noHost = await load({ EXPO_PUBLIC_GOOGLE_CLIENT_ID: 'g' }, 'ios');
    assert.equal(noHost.providerConfig('google').redirectUri, '');
    assert.equal(noHost.isProviderConfigured('google'), false);

    // 2) redirect 호스트가 AUTH_LINK_HOST 와 다르면 차단
    const mismatch = await load({
      EXPO_PUBLIC_AUTH_LINK_HOST: 'auth.bottleuniverse.app',
      EXPO_PUBLIC_GOOGLE_CLIENT_ID: 'g',
      EXPO_PUBLIC_GOOGLE_REDIRECT_URI: 'https://wrong.example.com/oauth/google/callback',
    }, 'ios');
    assert.equal(mismatch.isProviderConfigured('google'), false);

    // 3) 커스텀 스킴 또는 공급자별 정확한 경로가 아닌 redirect 차단
    const customScheme = await load({
      EXPO_PUBLIC_AUTH_LINK_HOST: 'auth.bottleuniverse.app',
      EXPO_PUBLIC_KAKAO_CLIENT_ID: 'k',
      EXPO_PUBLIC_KAKAO_REDIRECT_URI: 'bottleuniverse://oauth/kakao/callback',
    }, 'android');
    assert.equal(customScheme.isProviderConfigured('kakao'), false);

    const wrongPath = await load({
      EXPO_PUBLIC_AUTH_LINK_HOST: 'auth.bottleuniverse.app',
      EXPO_PUBLIC_GOOGLE_CLIENT_ID: 'g',
      EXPO_PUBLIC_GOOGLE_REDIRECT_URI: 'https://auth.bottleuniverse.app/oauth/kakao/callback',
    }, 'ios');
    assert.equal(wrongPath.isProviderConfigured('google'), false);

    // 4) USE_PKCE=false 여도 운영 빌드에서는 PKCE 를 강제 유지
    const pkceForced = await load({
      EXPO_PUBLIC_AUTH_LINK_HOST: 'auth.bottleuniverse.app',
      EXPO_PUBLIC_GOOGLE_CLIENT_ID: 'g',
      EXPO_PUBLIC_GOOGLE_USE_PKCE: 'false',
    }, 'ios');
    assert.equal(pkceForced.providerConfig('google').usePKCE, true);
    assert.equal(pkceForced.isProviderConfigured('google'), true);
  } finally {
    delete globalThis.__DEV__;
  }
});
