// 도수 보여 주기 — 와인의 추정 도수에는 "약"을 붙이고, 라벨의 도수를 아는 와인과 다른 술은 그대로. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { abvOf, abvText, averageAbv } from '../../src/data/abv.ts';
import { catLine } from '../../src/data/tastes.ts';
import { FAMILIAR, starterOf } from '../../src/data/starter.ts';
import { basicSections } from '../../src/data/bottleGuide.ts';
import { skyFilters } from '../../src/three/skyFilters.ts';
import { tasteProfile } from '../../src/analytics/taste.ts';
import { setLang } from '../../src/i18n/index.ts';

beforeEach(() => setLang('ko'));
afterEach(() => setLang('en'));

const wine = (abv, id = 'wine_000100') => ({ id, cat: 'wine', cl: 'red', abv, n: id, iso: null, at: 1 });

test('도감 와인의 추정 도수는 정수로 어림하고 "약"을 붙인다', () => {
  assert.deepEqual([13.8, 13.5, 12.5, 8].map((v) => abvText(wine(v))), ['약 14%', '약 14%', '약 13%', '약 8%']);
  assert.equal(catLine(wine(13.8)), '와인 · 약 14도');
  setLang('en');
  assert.deepEqual([abvText(wine(13.8)), catLine(wine(13.8))], ['~14%', 'Wine · ~14%']);
});

test('라벨의 도수를 아는 와인은 어디서 온 기록이든 그 값으로 보여 준다', () => {
  assert.equal(abvText(wine(8, 'wine_124788')), '5.5%', '간치아 — 도감에는 8로 들어 있다');
  assert.equal(abvText(wine(14.5, 'wine_072420')), '13.5%', '옐로 테일 말벡');
  assert.equal(abvText(wine(null, 'wine_037440')), '20%', '도수가 빠진 기록도');
  // 앱에 이름을 적어 둔 와인은 모두 라벨 값이라 "약"이 붙지 않는다
  const shown = [...FAMILIAR.filter((d) => starterOf(d.id)), ...basicSections({ hidden: new Set(), tasted: [] }).flatMap((s) => s.rows.map((r) => r.drink))].filter((d) => d.cat === 'wine');
  assert.ok(new Set(shown.map((d) => d.id)).size >= 25);
  for (const d of shown) assert.equal(abvOf(d)?.about, false, d.id);
});

test('실제 도수로 볼 수 있는 값은 그대로 — 맥주·위스키, 라벨을 읽어 직접 등록한 와인, 나중에 채워진 와인 도수', () => {
  assert.deepEqual([abvText({ id: 'beer_3101', cat: 'beer', abv: 4.9 }), abvText({ id: 'beer_x', cat: 'beer', abv: 12 }), abvText({ id: 'whisky_wp_0395', cat: 'whisky', abv: 45.8 })], ['4.9%', '12%', '45.8%']);
  assert.equal(abvText(wine(13.5, 'user:wine:1')), '13.5%');
  assert.equal(abvText(wine(14.1)), '14.1%');
  for (const none of [null, undefined, 0]) assert.deepEqual([abvOf(wine(none)), abvText(wine(none)), catLine(wine(none))], [null, '', '와인'], String(none));
});

test('평균 도수 — 추정치가 섞이면 어림값, 아니면 소수 한 자리. 취향 리포트도 같다', () => {
  const beer = { ...wine(5, 'beer_1'), cat: 'beer', cl: 'lager' }, whisky = { ...wine(40, 'whisky_1'), cat: 'whisky', cl: 'light' };
  assert.equal(averageAbv([beer, whisky, wine(null)]), '22.5%', '모르는 술은 빼고');
  assert.equal(averageAbv([beer, wine(13.8)]), '약 10%');
  assert.equal(averageAbv([beer, wine(8, 'wine_124788')]), '5.3%', '라벨을 아는 와인은 어림하지 않는다');
  assert.equal(averageAbv([]), '—');
  assert.equal(tasteProfile([beer, wine(13.8)]).avgAbv, '약 10%');
});

test('도수로 별을 거를 때도 라벨의 도수를 쓴다', () => {
  const cats = { sake: true, wine: true, beer: true, whisky: true }, only = (abvMin, abvMax) => skyFilters([wine(8, 'wine_124788'), wine(13.8)], cats, { cl: null, abvMin, abvMax }).onlyIds;
  assert.equal(only(0, 6), 'wine_124788');
  assert.equal(only(7, 20), 'wine_000100');
});
