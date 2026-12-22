import test from 'node:test';
import assert from 'node:assert/strict';
import { skyFilters } from '../../src/three/skyFilters.ts';

const cats = { sake: true, wine: true, beer: true, whisky: true };
const all = { cl: null, abvMin: 0, abvMax: 70 };
const records = [
  { id: 'a', cat: 'sake', cl: 'ginjo', abv: null },
  { id: 'b', cat: 'sake', cl: 'ginjo', abv: 15 },
  { id: 'c', cat: 'beer', cl: 'ipa', abv: 5 },
];

test('주종을 모두 꺼도 전체 선택으로 해석되지 않는다', () => {
  const off = skyFilters(records, { sake: false, wine: false, beer: false, whisky: false }, all);
  assert.equal(off.catsCsv, 'none');
  assert.equal(off.visCount, 0);
  assert.equal(off.canConnect, false);
  assert.equal(skyFilters(records, cats, all).onlyIds, '');
});

test('같은 주종에 보이는 별이 두 개 이상일 때만 연결할 수 있다', () => {
  const flt = { ...all, cl: { ginjo: true } };
  assert.equal(skyFilters(records, cats, flt).canConnect, true);
  assert.equal(skyFilters(records, cats, { ...flt, abvMax: 15 }).onlyIds, 'b');
  assert.equal(skyFilters(records, cats, { ...all, abvMin: 5 }).canConnect, false);
  assert.equal(skyFilters(records, cats, { ...all, abvMin: 20 }).onlyIds, 'none');
});
