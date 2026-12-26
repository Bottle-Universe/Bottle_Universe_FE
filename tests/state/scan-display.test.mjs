// 스캔 결과 표시 정리(recognizer.cleanField·categoryLabel)와 우주 화면 검색(BU.search).
// 실행: npm run test:state
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { cleanField, categoryLabel } = await import('../../src/scan/label.ts');
const { BU } = await import('../../src/data/bottles.ts');
const { productToCandidate } = await import('../../src/scan/recognizer.ts');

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

test('서버가 위스키라고 한 상품은 위스키 계열로만 — 소개 글의 낱말 때문에 진·럼·리큐르가 되지 않는다', () => {
  const cl = (over) => productToCandidate({ id: 'x', name: 'X', category: '위스키', country: 'Scotland', ...over }, 1, '826').cl;
  assert.equal(cl({ name: 'Glenmorangie 10 Original', variety: '싱글몰트 스카치' }), 'light', '"Original" 속 gin');
  assert.equal(cl({ variety: '싱글몰트 스카치', description: 'Rum cask finish, creamy and tropical.' }), 'light');
  assert.equal(cl({ variety: '버번', description: 'Creamy, with a hint of gin botanicals.' }), 'bourbon');
  assert.equal(cl({ variety: '싱글몰트 스카치', description: 'Heavily peated, smoky.' }), 'peat', '위스키 안의 계열은 그대로');
});

test('맥주의 계열은 서버의 스타일 이름이 먼저 — 소개 글에 hop 이 나온다고 라거가 호피가 되지 않는다', () => {
  const cl = (variety, description = 'Brewed with noble hops, coffee and Belgian yeast.') => productToCandidate({ id: 'x', name: 'X', category: '맥주', variety, description }, 1, '').cl;
  assert.equal(cl('저먼 필스너'), 'lager');
  assert.equal(cl('라거 - 유러피안 페일'), 'lager');
  assert.equal(cl('러시안 임페리얼 스타우트'), 'stout');
  assert.equal(cl('벨지안 세종'), 'belgian');
  assert.equal(cl('아메리칸 임페리얼 IPA'), 'hoppy');
  assert.equal(cl('프루트 비어', 'A sour ale with raspberries.'), 'belgian', '스타일만으로 모르면 소개 글로');
});

test('앱이 아는 술은 적어 둔 계열을 쓴다 — 첫 별, 추천 카드, 자세히, 서버에서 받은 기록이 서로 같게', () => {
  const cl = (id, category, description) => productToCandidate({ id, name: 'X', category, description }, 1, '').cl;
  assert.equal(cl('beer_1185', '맥주', 'mild hop bitterness'), 'lager', '하이네켄');
  assert.equal(cl('whisky_0777', '위스키', 'a hint of smoke'), 'light', '조니워커 블랙 라벨');
  assert.equal(cl('sake_0209', '사케', ''), 'ginjo', '핫카이산');
  assert.equal(cl('whisky_wp_0124', '위스키', 'sherry'), 'peat', '쿨일라 — 앱의 기본 바틀');
});
