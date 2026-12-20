// 백엔드 인증 계약 v0.2 §7 오류 envelope({ error: { code, message, fields? } })가 앱 오류 코드/문구로 올바르게 매핑되는지.
// 구버전({ detail: { code } }, FastAPI detail 배열)도 계속 받는다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toAuthError, authErrorMessage, AuthError } from '../../src/auth/errors.ts';
import { setLang } from '../../src/i18n/index.ts';

setLang('ko'); // 아래 문구 검사는 한국어 화면 기준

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
    [409, 'account_exists_with_different_method'],
    [409, 'nickname_already_taken'],
    [409, 'social_account_conflict'],
    [422, 'nickname_required'],
    [422, 'invalid_nickname'],
    [422, 'validation_error'],
    [404, 'not_found'],
    [405, 'method_not_allowed'],
    [500, 'internal_server_error'],
    [500, 'provider_revoke_misconfigured'],
    [503, 'email_delivery_failed'],
    [503, 'provider_revoke_failed'],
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

// ── validation_error 필드 안내 (v0.2 §7 "error.fields 로 필드 확인") ──

test('error.fields 를 보존하고, 틀린 필드에 맞는 안내를 준다("다시 시도" 문구 아님)', () => {
  const e = toAuthError(422, v02('validation_error', { fields: [{ location: ['body', 'email'], type: 'value_error' }] }), 'email');
  assert.equal(e.code, 'validation_error');
  assert.deepEqual(e.fields, [{ location: ['body', 'email'], type: 'value_error' }]);
  assert.match(authErrorMessage(e), /이메일 주소 형식/);
  const byField = (name) => authErrorMessage(toAuthError(422, v02('validation_error', { fields: [{ location: ['body', name], type: 'x' }] })));
  assert.match(byField('password'), /비밀번호 길이/);
  assert.match(byField('nickname'), /닉네임은 2~20자/);
  assert.match(byField('display_name'), /표시 이름/);
  assert.match(byField('token'), /인증 링크/);
});

test('알 수 없는 필드·fields 없음은 일반 안내로 떨어진다', () => {
  const unknownField = toAuthError(422, v02('validation_error', { fields: [{ location: ['body'], type: 'json_invalid' }] }));
  const noFields = toAuthError(422, v02('validation_error'));
  for (const e of [unknownField, noFields]) assert.match(authErrorMessage(e), /입력 내용을 확인/);
});

test('구버전 FastAPI detail 배열의 loc 도 필드로 읽는다', () => {
  const e = toAuthError(422, { detail: [{ loc: ['body', 'password'], type: 'string_too_short', msg: 'x' }] }, 'email');
  assert.equal(e.code, 'validation_error');
  assert.deepEqual(e.fields, [{ location: ['body', 'password'], type: 'string_too_short' }]);
});

test('모양이 다른 fields 항목은 버린다(문자열·location 누락)', () => {
  const e = toAuthError(422, v02('validation_error', { fields: ['email', { type: 'x' }, { location: ['body', 'email'], type: 'value_error' }] }));
  assert.equal(e.fields.length, 1);
});

// ── account_exists_with_different_method (409, existing_providers 안내) ──

test('account_exists_with_different_method: existing_providers 라벨·한/영 문구·알 수 없는 값 무시·백엔드 message 비노출', () => {
  try {
    setLang('ko');
    const single = toAuthError(409, v02('account_exists_with_different_method', { existing_providers: ['google'] }));
    assert.equal(single.code, 'account_exists_with_different_method');
    assert.deepEqual(single.existingProviders, ['google']);
    assert.equal(authErrorMessage(single), '이미 Google로 가입된 계정이 있어요. 기존 로그인 방식으로 다시 로그인해 주세요.');

    const multi = toAuthError(409, v02('account_exists_with_different_method', { existing_providers: ['apple', 'email', 'google', 'kakao'] }));
    assert.equal(authErrorMessage(multi), '이미 Apple, 이메일, Google, 카카오로 가입된 계정이 있어요. 기존 로그인 방식으로 다시 로그인해 주세요.');

    // 알 수 없는 값·비문자열·중복은 무시하고 알려진 값만 표시
    const mixed = toAuthError(409, v02('account_exists_with_different_method', { existing_providers: ['naver', 'kakao', 123, null, 'google', 'kakao'] }));
    assert.deepEqual(mixed.existingProviders, ['kakao', 'google']);
    assert.equal(authErrorMessage(mixed), '이미 카카오, Google로 가입된 계정이 있어요. 기존 로그인 방식으로 다시 로그인해 주세요.');

    // 비었거나 알 수 없는 값만 있으면 일반 폴백 문구
    for (const raw of [[], undefined, ['github', 'naver']]) {
      const empty = toAuthError(409, v02('account_exists_with_different_method', raw === undefined ? {} : { existing_providers: raw }));
      assert.deepEqual(empty.existingProviders, []);
      assert.equal(authErrorMessage(empty), '이미 다른 방식으로 가입된 계정이 있어요. 기존 로그인 방식으로 다시 로그인해 주세요.');
    }

    // 백엔드 message 원문 비노출
    const secret = toAuthError(409, { error: { code: 'account_exists_with_different_method', message: 'INTERNAL_SQL_SECRET', existing_providers: ['kakao'] } });
    assert.ok(!authErrorMessage(secret).includes('INTERNAL_SQL_SECRET'));

    // 영어 로케일 문구
    setLang('en');
    assert.equal(
      authErrorMessage(toAuthError(409, v02('account_exists_with_different_method', { existing_providers: ['apple', 'email', 'google', 'kakao'] }))),
      'An account already exists with Apple, Email, Google, Kakao. Please sign in using your existing login method.',
    );
    assert.equal(
      authErrorMessage(toAuthError(409, v02('account_exists_with_different_method', { existing_providers: [] }))),
      'An account already exists with a different sign-in method. Please sign in using your existing login method.',
    );
  } finally {
    setLang('ko');
  }
});
