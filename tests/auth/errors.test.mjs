// 백엔드 인증 계약 v0.2 §7 오류 envelope({ error: { code, message, fields? } })가 앱 오류 코드/문구로 올바르게 매핑되는지.
// 구버전({ detail: { code } }, FastAPI detail 배열)도 계속 받는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toAuthError, authErrorMessage, AuthError } from '../../src/auth/errors.ts';

const code = (status, body, ctx) => toAuthError(status, body, ctx).code;
const v02 = (c, extra = {}) => ({ error: { code: c, message: 'server message', ...extra } });

test('v0.2 오류 표 전체 — error.code 그대로 매핑', () => {
  const table = [
    [400, 'invalid_redirect_uri'],
    [400, 'invalid_or_expired_verification_token'],
    [401, 'oauth_exchange_failed'],
    [401, 'invalid_credentials'],
    [401, 'missing_access_token'],
    [401, 'invalid_access_token'],
    [401, 'invalid_refresh_token'],
    [403, 'email_not_verified'],
    [403, 'user_unavailable'],
    [409, 'email_already_registered'],
    [409, 'nickname_already_taken'],
    [409, 'social_account_conflict'],
    [422, 'nickname_required'],
    [422, 'invalid_nickname'],
    [422, 'validation_error'],
    [404, 'not_found'],
    [405, 'method_not_allowed'],
    [500, 'internal_server_error'],
    [503, 'email_delivery_failed'],
  ];
  for (const [status, c] of table) {
    assert.equal(code(status, v02(c)), c, c);
    assert.equal(code(status, v02(c), 'email'), c, `${c} (email 컨텍스트)`);
  }
});

test('validation_error 는 fields 가 있어도 같은 코드', () => {
  const body = v02('validation_error', { fields: [{ location: ['body', 'nickname'], type: 'string_too_short' }] });
  assert.equal(code(422, body), 'validation_error');
});

test('구버전 { detail: { code } } 와 FastAPI 검증 오류(detail 배열)도 처리', () => {
  assert.equal(code(422, { detail: { code: 'nickname_required' } }), 'nickname_required');
  assert.equal(code(422, { detail: [{ loc: ['body', 'code'], msg: 'field required', type: 'missing' }] }), 'validation_error');
});

test('본문이 없거나 모르는 코드는 안전한 fallback', () => {
  assert.equal(code(409, null), 'social_account_conflict');
  assert.equal(code(401, null), 'invalid_access_token');
  assert.equal(code(403, null), 'user_unavailable');
  assert.equal(code(409, null, 'email'), 'email_already_registered');
  assert.equal(code(401, null, 'email'), 'invalid_credentials');
  assert.equal(code(502, 'not json'), 'internal_server_error');
  assert.equal(code(400, { error: { code: 'something_new' } }), 'unknown');
});

test('AuthError 는 status 를 보존한다', () => {
  const e = toAuthError(409, v02('nickname_already_taken'));
  assert.ok(e instanceof AuthError);
  assert.equal(e.status, 409);
});

test('사용자 문구 — 코드별 전용 안내, 일반 문구로 뭉개지지 않는다', () => {
  const generic = '로그인 중 오류가 발생했습니다.';
  const msg = (c) => authErrorMessage(toAuthError(400, v02(c)));
  for (const c of ['nickname_already_taken', 'invalid_nickname', 'email_already_registered',
    'invalid_or_expired_verification_token', 'email_delivery_failed', 'internal_server_error']) {
    assert.notEqual(msg(c), generic, c);
  }
  assert.match(msg('invalid_nickname'), /2~20자/);
  assert.match(msg('invalid_or_expired_verification_token'), /다시 받아/);
  assert.match(msg('email_delivery_failed'), /재발송/);
});

test('백엔드 message 나 토큰/코드 원문은 사용자 문구에 섞이지 않는다', () => {
  for (const c of ['oauth_exchange_failed', 'user_unavailable', 'nickname_required', 'social_account_conflict', 'validation_error']) {
    const msg = authErrorMessage(new AuthError(c, 'SECRET-CODE-123'));
    assert.ok(!msg.includes('SECRET-CODE-123'), `${c} 사용자 문구에 원문 message 가 노출됨`);
  }
});
