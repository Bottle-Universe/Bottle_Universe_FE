// 간단 리뷰 화면 규칙 — 주종별 주요 항목, 누른 위치 → 첫 점수, 닫기 전 확인 여부.
// 실행: npm run test:reviews
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLAVOR_AXES, emptyScores } from '../../src/reviews/axes.ts';
import { FOCUS_AXES, SHORT_MIN_RATED, orderedAxes, scoreAt, splitAxes } from '../../src/reviews/focus.ts';

test('주종별 주요 항목은 6개이고 모두 서버가 아는 축이다', () => {
  for (const [cat, axes] of Object.entries(FOCUS_AXES)) {
    assert.equal(axes.length, 6, cat);
    assert.equal(new Set(axes).size, 6, `${cat} 중복 없음`);
    for (const ax of axes) assert.ok(FLAVOR_AXES.includes(ax), `${cat}: ${ax}`);
  }
});

test('splitAxes 는 15개를 빠짐없이 나누고 서버 축 순서를 지킨다', () => {
  for (const cat of Object.keys(FOCUS_AXES)) {
    const { primary, rest } = splitAxes(cat);
    assert.equal(primary.length, 6);
    assert.equal(rest.length, 9);
    assert.deepEqual([...primary, ...rest].sort(), [...FLAVOR_AXES].sort());
    const order = (list) => list.map((ax) => FLAVOR_AXES.indexOf(ax));
    assert.deepEqual(order(primary), [...order(primary)].sort((a, b) => a - b));
    assert.deepEqual(order(rest), [...order(rest)].sort((a, b) => a - b));
  }
  assert.deepEqual(splitAxes('sake').primary, ['sweet', 'acidity', 'umami', 'body', 'finish', 'fruity']);
});

test('주종을 모르면 나누지 않고 15개를 전부 보여 준다', () => {
  for (const cat of [null, undefined, 'soju']) {
    const { primary, rest } = splitAxes(cat);
    assert.deepEqual(primary, [...FLAVOR_AXES]);
    assert.deepEqual(rest, []);
  }
});

test('orderedAxes: 15개 전부, 주요 6개가 앞에', () => {
  const all = orderedAxes('sake');
  assert.equal(all.length, 15);
  assert.equal(new Set(all).size, 15);
  assert.deepEqual(all.slice(0, 6), splitAxes('sake').primary);
  assert.deepEqual(orderedAxes(null), [...FLAVOR_AXES]);
  assert.equal(SHORT_MIN_RATED, 3);
});

test('scoreAt: 누른 위치를 0~10 정수로, 폭을 모르면 null', () => {
  assert.equal(scoreAt(0, 200), 0);
  assert.equal(scoreAt(200, 200), 10);
  assert.equal(scoreAt(100, 200), 5);
  assert.equal(scoreAt(29, 200), 1); // 1.45 → 1
  assert.equal(scoreAt(31, 200), 2); // 1.55 → 2
  assert.equal(scoreAt(-20, 200), 0); // 막대 밖(여백)은 끝 값으로
  assert.equal(scoreAt(260, 200), 10);
  assert.equal(scoreAt(50, 0), null);
  assert.equal(scoreAt(50, -10), null);
  assert.equal(scoreAt(NaN, 200), null);
});

test('intensityWord: 0·10은 양 끝 표현, 그 사이는 세 구간으로 바뀐다(한/영)', async () => {
  const { intensityWord } = await import('../../src/reviews/focus.ts');
  const { AXIS_INFO } = await import('../../src/reviews/axes.ts');
  const { setLang } = await import('../../src/i18n/index.ts');
  for (const lang of ['ko', 'en']) {
    setLang(lang);
    for (const ax of FLAVOR_AXES) {
      assert.equal(intensityWord(ax, 0), AXIS_INFO[ax].lo, `${lang} ${ax} 0`);
      assert.equal(intensityWord(ax, 10), AXIS_INFO[ax].hi, `${lang} ${ax} 10`);
      const words = [0, 1, 3, 4, 6, 7, 9, 10].map((v) => intensityWord(ax, v));
      for (const w of words) assert.ok(w && w.length > 0, `${lang} ${ax} 빈 표현 없음`);
      assert.equal(words[1], words[2], `${lang} ${ax} 1–3 같은 구간`);
      assert.equal(words[3], words[4], `${lang} ${ax} 4–6 같은 구간`);
      assert.equal(words[5], words[6], `${lang} ${ax} 7–9 같은 구간`);
      assert.equal(new Set([words[0], words[1], words[3], words[5], words[7]]).size, 5, `${lang} ${ax} 다섯 단계가 모두 다름: ${words}`);
    }
  }
  setLang('ko');
  assert.equal(intensityWord('sweet', 3), '살짝 달콤');
  assert.equal(intensityWord('sweet', 7), '꽤 달콤');
});

