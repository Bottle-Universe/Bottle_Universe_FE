// 취향 리포트 동점 표기(analytics/taste.ts)·추천 피드백 저장(data/db.ts). 무엇을 추천하는지는 tests/state/bottle-guide.test.mjs.
// 실행: npm run test:analytics
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const { BU } = await import('../../src/data/bottles.ts');
const { topLabel, tasteProfile } = await import('../../src/analytics/taste.ts');
const { db } = await import('../../src/data/db.ts');

const rec = (id, at) => {
  const b = BU.get(id);
  assert.ok(b, `seed ${id}`);
  return { id, iso: null, cat: b.cat, cl: b.cl, abv: b.abv, n: b.ko, at };
};
const use = (records) => { BU.resetTasted(records); return records; };

beforeEach(() => use([]));

test('추천 피드백은 계정별로 저장·복원되고 잘못된 값은 버린다', async () => {
  await db.setRecoFeedback('user-a', { whisky_wd_0695: 'dislike', whisky_wp_0297: 'like' });
  await db.setRecoFeedback('user-b', { whisky_wp_0197: 'like' });
  assert.deepEqual(await db.getRecoFeedback('user-a'), { whisky_wd_0695: 'dislike', whisky_wp_0297: 'like' });
  assert.deepEqual(await db.getRecoFeedback('user-b'), { whisky_wp_0197: 'like' });
  assert.deepEqual(await db.getRecoFeedback('nobody'), {});
  const { storage } = await import('../../src/data/storage.ts');
  await storage.setItem('bu:recofb:broken', JSON.stringify({ a: 'love', b: 'dislike' }));
  assert.deepEqual(await db.getRecoFeedback('broken'), { b: 'dislike' });
});

test('옛 시드 id(mc12 등)로 저장된 시음 기록·추천 피드백은 서버 상품 id로 읽힌다', async () => {
  const { storage } = await import('../../src/data/storage.ts');
  await storage.setItem('bu:recofb:legacy', JSON.stringify({ mc12: 'dislike', 'dl-tremens': 'like' }));
  assert.deepEqual(await db.getRecoFeedback('legacy'), { whisky_wd_0695: 'dislike', beer_2818: 'like' });
  const r = (id) => ({ id, iso: '826', cat: 'whisky', cl: 'sherry', abv: 43, n: id });
  // 옛 id·새 id 가 같이 있으면 하나로 합치고, 서버에 없는 옛 바틀(rochefort)은 그대로 둔다
  await storage.setItem('bu:tasted:legacy', JSON.stringify([r('mc12'), r('whisky_wd_0695'), r('rochefort')]));
  assert.deepEqual((await db.getTasted('legacy')).map((x) => x.id), ['whisky_wd_0695', 'rochefort']);
  // 이전 시드의 2자리 국가 코드('56' 벨기에)는 3자리로 읽는다 — 지구본·도감 키와 같게
  await storage.setItem('bu:tasted:legacy-iso', JSON.stringify([{ ...r('dl-tremens'), iso: '56' }, { ...r('x1'), iso: '826' }]));
  assert.deepEqual((await db.getTasted('legacy-iso')).map((x) => [x.id, x.iso]), [['beer_2818', '056'], ['x1', '826']]);
  // 시드 바틀은 모두 서버 상품 id 형식이고 옛 id 표의 대상과 일치한다
  const { LEGACY_IDS } = await import('../../src/data/legacyIds.ts');
  const seed = new Set(BU.list.map((b) => b.id));
  assert.equal(seed.size, 55);
  assert.ok(Object.values(LEGACY_IDS).every((id) => seed.has(id)));
});

// ── 동점 표기 ──

test('topLabel: 단독 1위 / 2개 동점 / 3개 이상 동점 / 개수 표기', () => {
  const L = (k) => k.toUpperCase();
  assert.equal(topLabel({ a: 3, b: 1 }, L), 'A');
  assert.equal(topLabel({ a: 2, b: 2, c: 1 }, L), 'A & B');
  assert.equal(topLabel({ a: 1, b: 1, c: 1, d: 1 }, L), 'A +3 tied');
  assert.equal(topLabel({ a: 2, b: 1 }, L, true), 'A · 2 bottles');
  assert.equal(topLabel({ a: 1, b: 1 }, L, true), 'A & B · 1 bottle each');
  assert.equal(topLabel({}, L), '—');
});

test('취향 리포트: 계열 4개 동점이면 한 계열로 단정하지 않는다', () => {
  const r = use([rec('whisky_wd_0695', 1), rec('whisky_wp_0297', 2), rec('sake_0474', 3), rec('wine_028151', 4)]);
  const tp = tasteProfile(r);
  assert.match(tp.topClKo, /\+3 tied$/);
  assert.equal(tp.topCatKo, 'Whisky · 2 bottles');
});
