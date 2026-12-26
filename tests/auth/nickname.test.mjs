// 닉네임 형식(백엔드 v0.2: 2~20자, 한글 완성형·영문·숫자·밑줄만, NFKC 정규화).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isValidNickname, nicknameHint } from '../../src/auth/nickname.ts';
import { setLang } from '../../src/i18n/index.ts';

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

test('한글은 완성형만 — 자모 단독(ㄱㄴ, ㅏㅓ)은 거부 (백엔드 v0.2)', () => {
  for (const v of ['ㄱㄴ', 'ㅏㅓ', '가ㄱ']) assert.equal(isValidNickname(v), false, v);
});

test('NFKC 정규화 후 판정 — 전각 영문·숫자는 허용 (서버와 같은 기준)', () => {
  assert.equal(isValidNickname('ＡＢ１２'), true);
});

test('안내 한 줄은 형식 판정과 늘 같은 편이고, 무엇을 고쳐야 하는지 말한다', () => {
  setLang('ko');
  const cases = { '': '2~20자', '밤': '한 글자만 더', '밤 산책': '띄어쓰기', '밤산ㅊ': '완성', '밤산책!': '한글, 영문, 숫자', [`${'가'.repeat(21)}`]: '20자까지', '밤산책': '좋은 이름', ' ab ': '좋은 이름', 'ＡＢ１２': '좋은 이름' };
  for (const [name, says] of Object.entries(cases)) {
    const h = nicknameHint(name);
    assert.ok(h.text.includes(says), `${name}: ${h.text}`);
    assert.equal(h.tone === 'ok', isValidNickname(name), name);
  }
  assert.equal(nicknameHint('').tone, 'idle', '아직 쓰지 않았을 때는 잘못이라고 하지 않는다');
  setLang('en');
});
