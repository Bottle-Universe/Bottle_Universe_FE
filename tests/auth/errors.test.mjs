// 백엔드가 확정한 오류 계약(detail.code)과 향후 envelope(error.code)가 앱 오류 코드/문구로 올바르게 매핑되는지.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toAuthError, authErrorMessage, AuthError } from '../../src/auth/errors.ts';

const code = (status, body, ctx) => toAuthError(status, body, ctx).code;

test('소셜 로그인 오류 표(백엔드 확정) — detail.code 그대로 매핑', () => {
  assert.equal(code(401, { detail: { code: 'oauth_exchange_failed', message: 'OAuth token exchange failed' } }), 'oauth_exchange_failed');
  assert.equal(code(403, { detail: { code: 'user_unavailable' } }), 'user_unavailable');
  assert.equal(code(409, { detail: { code: 'nickname_already_taken' } }), 'nickname_already_taken');
  assert.equal(code(409, { detail: { code: 'social_account_conflict' } }), 'social_account_conflict');
  assert.equal(code(422, { detail: { code: 'nickname_required' } }), 'nickname_required');
  assert.equal(code(422, { detail: { code: 'invalid_nickname' } }), 'invalid_nickname');
});

test('FastAPI 검증 오류(detail 이 배열)는 validation_error', () => {
  assert.equal(code(422, { detail: [{ loc: ['body', 'code'], msg: 'field required', type: 'missing' }] }), 'validation_error');
});

test('향후 { error: { code } } envelope 도 같은 코드로 매핑', () => {
  assert.equal(code(422, { error: { code: 'nickname_required', message: 'm' } }), 'nickname_required');
  assert.equal(code(409, { error: { code: 'nickname_already_taken' } }), 'nickname_already_taken');
});

test('닉네임 코드는 email 컨텍스트의 status fallback(409→email_conflict)보다 우선', () => {
  assert.equal(code(409, { detail: { code: 'nickname_already_taken' } }, 'email'), 'nickname_already_taken');
  assert.equal(code(409, null, 'email'), 'email_conflict');
});

test('본문이 없거나 모르는 코드는 안전한 fallback', () => {
  assert.equal(code(409, null), 'social_account_conflict');
  assert.equal(code(401, null), 'invalid_access_token');
  assert.equal(code(403, null), 'user_unavailable');
  assert.equal(code(500, { detail: { code: 'something_new' } }), 'unknown');
  assert.equal(code(500, 'not json'), 'unknown');
});

test('AuthError 는 status 를 보존한다', () => {
  const e = toAuthError(409, { detail: { code: 'nickname_already_taken' } });
  assert.ok(e instanceof AuthError);
  assert.equal(e.status, 409);
});

test('사용자 문구 — 닉네임 오류는 일반 문구가 아니라 전용 안내', () => {
  const generic = '로그인 중 오류가 발생했습니다.';
  const taken = authErrorMessage(toAuthError(409, { detail: { code: 'nickname_already_taken' } }));
  const invalid = authErrorMessage(toAuthError(422, { detail: { code: 'invalid_nickname' } }));
  assert.notEqual(taken, generic);
  assert.notEqual(invalid, generic);
  assert.match(taken, /닉네임/);
  assert.match(invalid, /2~20자/);
});

test('오류 메시지에 토큰/코드가 섞이지 않는다(백엔드가 준 message 외에는 상수 문구)', () => {
  for (const c of ['oauth_exchange_failed', 'user_unavailable', 'nickname_required', 'social_account_conflict']) {
    const msg = authErrorMessage(new AuthError(c, 'SECRET-CODE-123'));
    assert.ok(!msg.includes('SECRET-CODE-123'), `${c} 사용자 문구에 원문 message 가 노출됨`);
  }
});
