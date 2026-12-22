// 스캔 결과 표시 정리(recognizer.cleanField·categoryLabel)와 우주 화면 검색(BU.search).
// 실행: npm run test:state
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { cleanField, categoryLabel } = await import('../../src/scan/label.ts');
const { BU } = await import('../../src/data/bottles.ts');

test('cleanField: 서버 자리표시자(<UNKNOWN> 등)는 빈 값', () => {
  for (const v of ['<UNKNOWN>', '< unknown >', 'UNKNOWN', 'N/A', 'none', 'null', '-', '??', '  ', '', null, undefined]) {
    assert.equal(cleanField(v), null, String(v));
  }
  assert.equal(cleanField('  Long Trail '), 'Long Trail');
  assert.equal(cleanField('Unknown Mortal Orchestra Ale'), 'Unknown Mortal Orchestra Ale'); // 이름 일부는 그대로
});

test('categoryLabel: 서버 한글 주종 → 앱 영어 표기, 모르는 한글은 숨김', () => {
  assert.equal(categoryLabel('위스키'), 'Whisky');
  assert.equal(categoryLabel(' 와인 '), 'Wine');
  assert.equal(categoryLabel('맥주'), 'Beer');
  assert.equal(categoryLabel('사케'), 'Sake');
  assert.equal(categoryLabel('증류주'), 'Whisky');
  assert.equal(categoryLabel('기타'), null);
  assert.equal(categoryLabel('<UNKNOWN>'), null);
  assert.equal(categoryLabel(null), null);
  assert.equal(categoryLabel('Cider'), 'Cider');
});

test('BU.search: 스캔으로 등록한 바틀도 찾고, 시음한 것이 먼저', () => {
  const seed = BU.list[0];
  BU.resetTasted([
    { id: 'whisky_wp_0260', iso: '840', cat: 'whisky', cl: 'bourbon', abv: 40, n: "Jack Daniel's Old No. 7", sub: '테네시 위스키', rg: 'Tennessee' },
  ]);
  try {
    const r = BU.search('old no. 7');
    assert.equal(r[0]?.id, 'whisky_wp_0260');
    assert.equal(r[0].en, '', '한국어 주종 원문은 부제로 쓰지 않음');
    assert.equal(BU.search('tennessee')[0]?.id, 'whisky_wp_0260', '지역으로도 찾음');
    assert.equal(BU.search('테네시')[0]?.id, 'whisky_wp_0260', '주종 원문으로도 찾음');
    // 기본 바틀은 그대로 검색된다
    assert.ok(BU.search(seed.ko).some((b) => b.id === seed.id));
    assert.deepEqual(BU.search('   '), []);
    assert.ok(BU.search('a', 3).length <= 3);
    assert.ok(!BU.search('old no. 7', 6, 'whisky_wp_0260').some((b) => b.id === 'whisky_wp_0260'), '제외 id');
  } finally {
    BU.resetTasted([]);
  }
});
