// 가입 화면 이메일 형식 사전 검사 — 명백한 오류만 거르고 최종 판정은 서버(이메일 v0.2 §1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidEmail } from '../../src/auth/email.ts';

test('정상 형식 허용(앞뒤 공백은 trim)', () => {
  for (const v of ['a@b.co', 'user.name+tag@example.com', '  me@site.kr  ']) assert.equal(isValidEmail(v), true, v);
});

test('명백히 틀린 형식 거부', () => {
  for (const v of ['', 'abc', 'a@b', '@b.com', 'a b@c.com', 'a@b .com']) assert.equal(isValidEmail(v), false, v);
});
