// 닉네임 형식(백엔드 확정: 2~20자, 한글·영문·숫자·밑줄만).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidNickname } from '../../src/auth/nickname.ts';

test('허용', () => {
  for (const v of ['ab', 'BottleFriend', '한글닉네임', 'user_01', 'A_b_가_1', 'a'.repeat(20), '가'.repeat(20)]) {
    assert.equal(isValidNickname(v), true, v);
  }
});

test('길이 경계: 1자·21자는 거부', () => {
  assert.equal(isValidNickname('a'), false);
  assert.equal(isValidNickname(''), false);
  assert.equal(isValidNickname('a'.repeat(21)), false);
});

test('허용 문자 밖은 거부(공백·하이픈·점·이모지·@)', () => {
  for (const v of ['a b', 'a-b', 'a.b', 'a@b', 'nick😀name', '닉 네임']) {
    assert.equal(isValidNickname(v), false, v);
  }
});

test('앞뒤 공백은 trim 후 판정(전송 경로도 trim 한다)', () => {
  assert.equal(isValidNickname('  ab  '), true);
  assert.equal(isValidNickname('   '), false);
});

test('[미확인] 자모 단독(ㄱㄴ)은 현재 허용 — 서버가 거부하면 invalid_nickname 으로 돌아온다', () => {
  // 백엔드에 "한글" 범위를 확인하기 전까지의 현재 동작을 기록해 둔 특성화 테스트다.
  assert.equal(isValidNickname('ㄱㄴ'), true);
});
