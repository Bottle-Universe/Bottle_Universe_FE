// app.config.js — App Link intentFilters 를 env 로만 주입하는지, app.json 값을 보존하는지.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const factory = createRequire(import.meta.url)('../../app.config.js');
const base = () => ({ name: 'BottleUniverse', android: { package: 'com.x.y', permissions: ['android.permission.CAMERA'] } });

afterEach(() => { delete process.env.EXPO_PUBLIC_AUTH_LINK_HOST; });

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
