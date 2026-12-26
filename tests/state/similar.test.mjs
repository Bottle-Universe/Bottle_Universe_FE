// 상세 화면의 '비슷한 바틀' 고르기(서버 추천이 없을 때). 실행: npm run test:state
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { BU } from '../../src/data/bottles.ts';
import { similarBottles, styleCluster } from '../../src/data/similar.ts';

const bottle = (over) => ({ id: 'x_test', cat: 'beer', cl: 'belgian', en: '', abv: 0, ...over });
const names = (r) => r.bottles.map((b) => b.ko);
afterEach(() => BU.resetTasted([]));

test('계열은 스타일 이름이 먼저: 소개 글 때문에 IPA 로 분류된 벨지안 블론드를 바로잡는다', () => {
  assert.equal(styleCluster('beer', 'hoppy', '블론드 에일 - 벨지안'), 'belgian');
  assert.equal(styleCluster('beer', 'lager', 'Belgian Tripel'), 'belgian');
  assert.equal(styleCluster('beer', 'belgian', 'Belgian IPA'), 'hoppy');
  assert.equal(styleCluster('beer', 'belgian', 'Belgian Pale Ale'), 'belgian');
  assert.equal(styleCluster('beer', 'hoppy', '임페리얼 스타우트'), 'stout');
  assert.equal(styleCluster('beer', 'belgian', '비에르 드 샴페인'), 'belgian', '모르는 이름이면 원래 계열');
  assert.equal(styleCluster('whisky', 'peat', 'stout cask'), 'peat', '맥주만');
});

test('같은 스타일에서 도수가 가까운 순으로 3개, 자기 자신은 빼고', () => {
  const deus = similarBottles(bottle({ id: 'beer_0178', abv: 11.5 }));
  assert.equal(deus.sameStyle, true);
  assert.deepEqual(names(deus), ['Chimay Grande Réserve (Blue)', 'Delirium Tremens', 'Duvel']);
  const affligem = similarBottles(bottle({ id: 'beer_0218', cl: 'hoppy', en: '블론드 에일 - 벨지안', abv: 6.8 }));
  assert.equal(names(affligem)[0], 'Westmalle Trappist Dubbel');
  assert.ok(affligem.bottles.every((b) => b.cl === 'belgian'));
  assert.ok(!similarBottles(bottle({ id: 'beer_2817', abv: 8.5 })).bottles.some((b) => b.id === 'beer_2817'));
});

test('내가 시음한 도감 바틀도 후보. 미시음 도감 바틀은 이름이 가려지므로 나오지 않는다', () => {
  const rec = { id: 'whisky_gin_1', iso: '826', cat: 'whisky', cl: 'gin', abv: 41, n: 'My Gin', at: 1 };
  BU.resetTasted([rec]);
  assert.deepEqual(names(similarBottles(bottle({ id: 'whisky_gin_2', cat: 'whisky', cl: 'gin' }))), ['My Gin']);
});

test('모든 계열에서 같은 주종 바틀이 나온다. 같은 스타일이 없으면 sameStyle=false', () => {
  const CATS = { sake: ['ginjo', 'junmai'], wine: ['white', 'red', 'spark'], beer: ['belgian', 'hoppy', 'stout', 'lager'], whisky: ['sherry', 'peat', 'light', 'bourbon', 'rum', 'gin', 'agave', 'vodka', 'liqueur', 'brandy'] };
  const none = new Set(['lager', 'rum', 'gin', 'agave', 'vodka', 'liqueur', 'brandy']);
  for (const [cat, cls] of Object.entries(CATS)) for (const cl of cls) {
    const r = similarBottles(bottle({ cat, cl, abv: 40 }));
    assert.ok(r.bottles.length > 0, `${cat}/${cl}`);
    assert.ok(r.bottles.every((b) => b.cat === cat), `${cat}/${cl} 주종`);
    assert.equal(r.sameStyle, !none.has(cl), `${cat}/${cl}`);
  }
});
