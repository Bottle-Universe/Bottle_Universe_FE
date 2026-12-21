// 바틀 상세 문구 정리 — 부제 겹침 제거, 기본 정보 스타일 숨김 규칙.
// 실행: npm run test:state
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dedupeParts, styleShown } from '../../src/lib/detailText.ts';

test('dedupeParts: 빈 칸·같은 칸·다른 칸에 들어 있는 칸을 뺀다', () => {
  assert.deepEqual(dedupeParts(['잉글리시 스타우트', '스타우트', '배럴 숙성']), ['잉글리시 스타우트', '배럴 숙성']);
  assert.deepEqual(dedupeParts(['스타우트', '잉글리시 스타우트']), ['잉글리시 스타우트'], '순서와 상관없이 긴 쪽을 남김');
  assert.deepEqual(dedupeParts(['IPA', 'ipa', ' ', false, null, undefined, 'Hazy IPA']), ['Hazy IPA']);
  assert.deepEqual(dedupeParts(['준마이 다이긴조', '야마다니시키']), ['준마이 다이긴조', '야마다니시키'], '겹치지 않으면 그대로');
  assert.deepEqual(dedupeParts(['라이트', '라이트']), ['라이트'], '같은 칸은 하나만');
  // 서버 부제가 한 줄로 이어져 와도 칸으로 나눠 넘기면 정리된다(상세의 실제 데이터 모양)
  const en = '잉글리시 스타우트 · 스타우트 · 배럴 숙성';
  assert.deepEqual(dedupeParts([...en.split(' · '), ...'맥주 · 스타우트 · 배럴 숙성'.split(' · ')]).filter((v) => v !== '맥주'), ['잉글리시 스타우트', '배럴 숙성']);
});

test('styleShown: 화면 언어와 다른 글자만 있는 스타일, 위에 이미 나온 스타일은 숨긴다', () => {
  assert.equal(styleShown('Japanese Whisky', 'ko', []), '');
  assert.equal(styleShown('Japanese Whisky', 'en', []), 'Japanese Whisky');
  assert.equal(styleShown('재패니즈 위스키', 'en', []), '');
  assert.equal(styleShown('벨지안 트리펠', 'ko', ['벨지안 에일']), '벨지안 트리펠');
  assert.equal(styleShown('스타우트', 'ko', ['잉글리시 스타우트', '배럴 숙성']), '', '부제에 이미 있음');
  assert.equal(styleShown('', 'ko', []), '');
  assert.equal(styleShown(null, 'en', []), '');
});
