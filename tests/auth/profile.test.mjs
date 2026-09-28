// 인증 user → 앱 Profile 매핑, 계정 식별자(시음 기록 키).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { toProfile } = await import('../../src/auth/index.ts');
const { accountId } = await import('../../src/data/db.ts');

const user = (over = {}) => ({ id: 'uuid-1', email: 'a@b.com', display_name: 'Prov Name', nickname: 'BottleFriend', is_email_verified: true, ...over });

test('표시 이름은 nickname 우선, 없으면 display_name → email → Explorer', () => {
  assert.equal(toProfile(user()).name, 'BottleFriend');
  assert.equal(toProfile(user({ nickname: undefined })).name, 'Prov Name');
  assert.equal(toProfile(user({ nickname: undefined, display_name: null })).name, 'a@b.com');
  assert.equal(toProfile(user({ nickname: undefined, display_name: null, email: null })).name, 'Explorer');
});

test('이메일 미제공(Kakao) 사용자도 오류 없이 매핑 — email 은 undefined', () => {
  const p = toProfile(user({ email: null, is_email_verified: false }));
  assert.equal(p.email, undefined);
  assert.equal(p.name, 'BottleFriend');
  assert.equal(p.sub, 'uuid-1');
});

test('같은 sub 면 가입일(joined) 유지, 다른 계정이면 새로', () => {
  const prev = { name: 'x', joined: 12345, sub: 'uuid-1' };
  assert.equal(toProfile(user(), prev).joined, 12345);
  const other = toProfile(user({ id: 'uuid-2' }), prev);
  assert.notEqual(other.joined, 12345);
  assert.ok(Math.abs(other.joined - Date.now()) < 5000);
  assert.ok(Math.abs(toProfile(user()).joined - Date.now()) < 5000);
});

test('accountId: sub(UUID) 최우선 → 이메일 → 이름, 고스트/비로그인 특수값', () => {
  assert.equal(accountId({ name: 'n', email: 'e@x.com', joined: 1, sub: 'uuid-1' }), 'uuid-1');
  assert.equal(accountId({ name: 'n', email: 'e@x.com', joined: 1 }), 'e@x.com');
  assert.equal(accountId({ name: 'n', joined: 1 }), 'n');
  assert.equal(accountId({ name: 'n', email: 'e@x.com', joined: 1, sub: '  ' }), 'e@x.com');
  assert.equal(accountId({ name: 'g', joined: 1, ghost: true, sub: 'uuid-1' }), 'ghost');
  assert.equal(accountId(null), 'anon');
});

test('이메일이 바뀌어도 소셜 계정의 기록 키(sub)는 그대로', () => {
  const a = accountId(toProfile(user({ email: 'old@x.com' })));
  const b = accountId(toProfile(user({ email: null })));
  assert.equal(a, b);
});
