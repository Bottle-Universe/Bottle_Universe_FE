// 추천(analytics/reco.ts)·취향 리포트 동점 표기(analytics/taste.ts)·추천 피드백 저장(data/db.ts).
// 실행: npm run test:analytics
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const { BU } = await import('../../src/data/bottles.ts');
const { recommend, TODAY_MAX } = await import('../../src/analytics/reco.ts');
const { topLabel, tasteProfile } = await import('../../src/analytics/taste.ts');
const { db } = await import('../../src/data/db.ts');

const rec = (id, at) => {
  const b = BU.get(id);
  assert.ok(b, `seed ${id}`);
  return { id, iso: null, cat: b.cat, cl: b.cl, abv: b.abv, n: b.ko, at };
};
const use = (records) => { BU.resetTasted(records); return records; };

beforeEach(() => use([]));

// ── 1. 동점일 때 한 계열로 쏠리지 않는다 ──

test('네 계열이 1병씩 동점 → 오늘의 추천이 네 계열에서 하나씩', () => {
  const r = use([rec('whisky_wd_0695', 1), rec('whisky_wp_0297', 2), rec('sake_0474', 3), rec('wine_028151', 4)]);
  const { today } = recommend(r);
  assert.equal(today.length, TODAY_MAX);
  assert.deepEqual(new Set(today.map((t) => t.cl)), new Set(['sherry', 'peat', 'ginjo', 'red']));
  assert.ok(today.every((t) => t.kind === 'taste'));
});

test('많이 마신 계열은 그만큼 더 추천된다 (셰리 3 · 피트 1 → 셰리 3 + 피트 1)', () => {
  const r = use([rec('whisky_wd_0695', 1), rec('whisky_wp_0197', 2), rec('whisky_wp_0049', 3), rec('whisky_wp_0297', 4)]);
  const counts = {};
  for (const t of recommend(r).today) counts[t.cl] = (counts[t.cl] || 0) + 1;
  assert.deepEqual(counts, { sherry: 3, peat: 1 });
});

test('동점이면 최근에 마신 계열이 먼저 온다', () => {
  const r = use([rec('whisky_wd_0695', 100), rec('whisky_wp_0297', 200)]);
  assert.equal(recommend(r).today[0].cl, 'peat');
});

test('이미 마신 바틀은 추천하지 않는다', () => {
  const r = use([rec('whisky_wd_0695', 1), rec('whisky_wp_0297', 2)]);
  const ids = recommend(r).today.map((t) => t.id);
  assert.ok(!ids.includes('whisky_wd_0695') && !ids.includes('whisky_wp_0297'));
});

// ── 2. 시음 0개 → Starter ──

test('시음 0개면 전부 starter 이고 "내 취향" 표시가 아니다', () => {
  const { today } = recommend([]);
  assert.equal(today.length, TODAY_MAX);
  assert.ok(today.every((t) => t.kind === 'starter' && !t.cross));
});

test('시음 0개면 마시기 편한 위스키만 나온다 — 고도수·피트 제외', () => {
  // 하나씩 숨겨 가며 끝까지 확인: 목록을 다 숨겨도 센 술이 "입문"으로 나오면 안 된다
  const hidden = new Set();
  for (let i = 0; i < 15; i++) {
    const { today } = recommend([], { hidden });
    assert.equal(today.length, TODAY_MAX);
    for (const t of today) {
      const b = BU.get(t.id);
      assert.ok(b.cl !== 'peat' && b.abv <= 46, `${b.names.n} ${b.abv}%`);
    }
    hidden.add(today[0].id);
  }
});

test('시음 0개의 첫 네 병은 모두 위스키이고 추천 이유가 서로 다르다', () => {
  const { today } = recommend([]);
  assert.ok(today.every((t) => t.cat === 'whisky'));
  assert.equal(new Set(today.map((t) => t.reason)).size, TODAY_MAX);
});

test('시음 0개의 탐험 추천은 위스키가 아닌 서로 다른 주종이다', () => {
  const { explore } = recommend([]);
  assert.equal(explore.length, 2);
  assert.ok(explore.every((t) => t.kind === 'explore' && t.cat !== 'whisky'));
  assert.equal(new Set(explore.map((t) => t.cat)).size, 2);
});

test('탐험 추천은 explore 로 표시된다', () => {
  const r = use([rec('whisky_wd_0695', 1)]);
  const { explore } = recommend(r);
  assert.ok(explore.length >= 1);
  assert.ok(explore.every((t) => t.kind === 'explore' && t.cross));
});

// ── 3. Not for me 반영 ──

test('Not for me(hidden) 바틀은 오늘의 추천·탐험 추천 모두에서 빠진다', () => {
  const r = use([rec('whisky_wd_0695', 1)]);
  const first = recommend(r);
  const hide = new Set([first.today[0].id, ...(first.explore[0] ? [first.explore[0].id] : [])]);
  const again = recommend(r, { hidden: hide });
  const ids = [...again.today, ...again.explore].map((t) => t.id);
  for (const id of hide) assert.ok(!ids.includes(id), id);
  assert.equal(again.today.length, TODAY_MAX); // 빈자리는 다른 바틀로 채운다
});

test('시음 0개 스타터에서도 hidden 은 빠진다', () => {
  const first = recommend([]).today[0].id;
  assert.ok(!recommend([], { hidden: new Set([first]) }).today.some((t) => t.id === first));
});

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
