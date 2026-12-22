// app.config.js, app.json, eas.json — App Link/Universal Link 주입, iOS 17.4 deploymentTarget, production OAuth 조합 검증.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const req = createRequire(import.meta.url);
const factory = req('../../app.config.js');
const appJson = req('../../app.json');
const easJson = req('../../eas.json');
const base = () => ({ name: 'BottleUniverse', android: { package: 'com.x.y', permissions: ['android.permission.CAMERA'] } });

const ENV_KEYS = [
  'EAS_BUILD_PROFILE',
  'APP_ENV',
  'EXPO_PUBLIC_AUTH_LINK_HOST',
  'EXPO_PUBLIC_AUTH_API_URL',
  'EXPO_PUBLIC_API_URL',
  'EXPO_PUBLIC_GOOGLE_CLIENT_ID',
  'EXPO_PUBLIC_KAKAO_CLIENT_ID',
  'EXPO_PUBLIC_GOOGLE_REDIRECT_URI',
  'EXPO_PUBLIC_KAKAO_REDIRECT_URI',
  'EXPO_PUBLIC_GOOGLE_USE_PKCE',
  'EXPO_PUBLIC_KAKAO_USE_PKCE',
];

const setValidProdEnv = () => {
  process.env.APP_ENV = 'production';
  process.env.EXPO_PUBLIC_AUTH_API_URL = 'https://api.bottleuniverse.app';
  process.env.EXPO_PUBLIC_AUTH_LINK_HOST = 'auth.bottleuniverse.app';
  process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID = 'google-client-id';
  process.env.EXPO_PUBLIC_KAKAO_CLIENT_ID = 'kakao-client-id';
  process.env.EXPO_PUBLIC_GOOGLE_REDIRECT_URI = 'https://auth.bottleuniverse.app/oauth/google/callback';
  process.env.EXPO_PUBLIC_KAKAO_REDIRECT_URI = 'https://auth.bottleuniverse.app/oauth/kakao/callback';
};

afterEach(() => {
  for (const k of ENV_KEYS) delete process.env[k];
});

test('호스트 미설정 → app.json 그대로(no-op)', () => {
  const cfg = base();
  assert.deepEqual(factory({ config: cfg }), base());
});

test('호스트 설정 → Android intentFilter + iOS associatedDomains 주입, 기존 설정 보존', () => {
  process.env.EXPO_PUBLIC_AUTH_LINK_HOST = 'auth.example.com';
  const out = factory({ config: base() });
  assert.deepEqual(out.ios.associatedDomains, ['applinks:auth.example.com', 'webcredentials:auth.example.com']);
  assert.deepEqual(out.android.intentFilters, [
    {
      autoVerify: true,
      action: 'VIEW',
      data: [
        { scheme: 'https', host: 'auth.example.com', pathPrefix: '/oauth' },
        { scheme: 'https', host: 'auth.example.com', pathPrefix: '/auth/verify-email' },
      ],
      category: ['BROWSABLE', 'DEFAULT'],
    },
  ]);
  assert.equal(out.android.package, 'com.x.y');
  assert.deepEqual(out.android.permissions, ['android.permission.CAMERA']);
});

test('https:// 와 끝 슬래시가 붙은 값도 호스트만 남김(src/auth/config.ts 와 같은 정규화)', () => {
  process.env.EXPO_PUBLIC_AUTH_LINK_HOST = ' https://auth.example.com/ ';
  assert.equal(factory({ config: base() }).android.intentFilters[0].data[0].host, 'auth.example.com');
});

test('이미 있는 intentFilters 는 덮어쓰지 않고 뒤에 추가', () => {
  process.env.EXPO_PUBLIC_AUTH_LINK_HOST = 'auth.example.com';
  const cfg = base();
  cfg.android.intentFilters = [{ action: 'VIEW', data: { scheme: 'mailto' } }];
  const out = factory({ config: cfg });
  assert.equal(out.android.intentFilters.length, 2);
  assert.equal(out.android.intentFilters[0].data.scheme, 'mailto');
  assert.equal(out.android.intentFilters[1].data[0].host, 'auth.example.com');
});

test('입력 config 를 변형하지 않는다', () => {
  process.env.EXPO_PUBLIC_AUTH_LINK_HOST = 'auth.example.com';
  const cfg = base();
  factory({ config: cfg });
  assert.equal(cfg.android.intentFilters, undefined);
});

test('[Important 4] app.json 이 expo-build-properties 로 iOS deploymentTarget 17.4 를 설정한다', () => {
  const plugin = appJson.expo.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-build-properties');
  assert.ok(plugin, 'expo-build-properties 플러그인이 등록돼 있어야 함');
  assert.equal(plugin[1]?.ios?.deploymentTarget, '17.4');
});

test('[2차 6번] eas.json production 프로필에만 env.APP_ENV="production" 이 명시되고 development/preview 는 막지 않는다', () => {
  assert.equal(easJson.build.production.env?.APP_ENV, 'production');
  assert.notEqual(easJson.build.development.env?.APP_ENV, 'production');
  assert.notEqual(easJson.build.preview.env?.APP_ENV, 'production');

  process.env.EAS_BUILD_PROFILE = 'development';
  assert.deepEqual(factory({ config: base() }), base());

  process.env.EAS_BUILD_PROFILE = 'preview';
  assert.deepEqual(factory({ config: base() }), base());
});

test('[2차 6번] production 빌드: client ID·HTTPS API·AUTH_LINK_HOST·정확한 callback 경로 조합은 통과', () => {
  setValidProdEnv();
  const out = factory({ config: base() });
  assert.deepEqual(out.ios.associatedDomains, [
    'applinks:auth.bottleuniverse.app',
    'webcredentials:auth.bottleuniverse.app',
  ]);
});

test('[2차 6번] production 빌드: Google/Kakao client ID 또는 AUTH_LINK_HOST 누락 시 빌드를 실패시킨다', () => {
  setValidProdEnv();
  delete process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID;
  assert.throws(() => factory({ config: base() }), /EXPO_PUBLIC_GOOGLE_CLIENT_ID is required/);

  setValidProdEnv();
  delete process.env.EXPO_PUBLIC_KAKAO_CLIENT_ID;
  assert.throws(() => factory({ config: base() }), /EXPO_PUBLIC_KAKAO_CLIENT_ID is required/);

  setValidProdEnv();
  delete process.env.EXPO_PUBLIC_AUTH_LINK_HOST;
  assert.throws(() => factory({ config: base() }), /EXPO_PUBLIC_AUTH_LINK_HOST is required/);
});

test('[2차 6번] production 빌드: redirect 호스트 불일치·커스텀 스킴·정확하지 않은 callback 경로 시 빌드를 실패시킨다', () => {
  setValidProdEnv();
  process.env.EXPO_PUBLIC_GOOGLE_REDIRECT_URI = 'https://other.example.com/oauth/google/callback';
  assert.throws(() => factory({ config: base() }), /must match EXPO_PUBLIC_AUTH_LINK_HOST/);

  setValidProdEnv();
  process.env.EXPO_PUBLIC_GOOGLE_REDIRECT_URI = 'bottleuniverse://oauth/google/callback';
  assert.throws(() => factory({ config: base() }), /must use https:\/\//);

  setValidProdEnv();
  process.env.EXPO_PUBLIC_GOOGLE_REDIRECT_URI = 'https://auth.bottleuniverse.app/oauth/kakao/callback';
  assert.throws(() => factory({ config: base() }), /must be exactly "\/oauth\/google\/callback"/);

  setValidProdEnv();
  process.env.EXPO_PUBLIC_KAKAO_REDIRECT_URI = 'https://auth.bottleuniverse.app/oauth/other';
  assert.throws(() => factory({ config: base() }), /must be exactly "\/oauth\/kakao\/callback"/);
});

test('[2차 6번] production 빌드: PKCE 비활성화 또는 ?mode=developer 포함 시 빌드를 실패시킨다', () => {
  setValidProdEnv();
  process.env.EXPO_PUBLIC_KAKAO_USE_PKCE = 'false';
  assert.throws(() => factory({ config: base() }), /PKCE must stay enabled/);

  setValidProdEnv();
  const cfg = { ...base(), ios: { associatedDomains: ['applinks:auth.bottleuniverse.app?mode=developer'] } };
  assert.throws(() => factory({ config: cfg }), /\?mode=developer/);
});
