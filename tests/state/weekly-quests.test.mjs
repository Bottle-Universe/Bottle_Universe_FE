// 주별 과제 — 주 경계(src/lib/week.ts)와 진행률 계산(QuestsScreen computeQuestData). 실행: npm run test:state
import { test, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';

const { weekIndex, weekStart } = await import('../../src/lib/week.ts');
const { computeQuestData } = await import('../../src/screens/QuestsScreen.tsx');
const { BU } = await import('../../src/data/bottles.ts');

const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min);
const freeze = (d) => { mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now: d.getTime() }); };
const rec = (id, d, extra = {}) => ({ id: `t_${id}`, iso: null, cat: 'whisky', cl: 'sherry', abv: 40, n: id, at: d?.getTime(), ...extra });
afterEach(() => { mock.timers.reset(); BU.resetTasted([]); });

test('주는 월요일 0시에 시작하고 일요일 밤까지 같은 번호다', () => {
  assert.deepEqual(weekStart(at(2026, 12, 21, 0)), at(2026, 12, 21, 0));
  assert.deepEqual(weekStart(at(2026, 12, 27, 23, 59)), at(2026, 12, 21, 0));
  assert.equal(weekIndex(at(2026, 12, 27, 23, 59)), weekIndex(at(2026, 12, 21, 0)));
  assert.equal(weekIndex(at(2026, 12, 28, 0)), weekIndex(at(2026, 12, 21)) + 1);
  // 해가 바뀌는 주(2026-12-28 ~ 2027-01-03)도 한 주로 이어진다
  assert.equal(weekIndex(at(2027, 1, 3)), weekIndex(at(2026, 12, 28)));
  assert.equal(weekIndex(at(2027, 1, 4)), weekIndex(at(2027, 1, 3)) + 1);
});

test('이번 주에 시음한 기록만 세고, 3병을 채워야 첫 과제가 끝난다', () => {
  freeze(at(2026, 12, 24));
  BU.resetTasted([rec('지난 일요일', at(2026, 12, 20, 23, 59)), rec('월', at(2026, 12, 21, 0)), rec('목', at(2026, 12, 24, 9)), rec('날짜 없음', null)]);
  const [tastings] = computeQuestData([]).weeklyQuests;
  assert.deepEqual([tastings.cur, tastings.max, tastings.done], [2, 3, false]);
  BU.resetTasted(['a', 'b', 'c', 'd'].map((id) => rec(id, at(2026, 12, 22))));
  assert.deepEqual([computeQuestData([]).weeklyQuests[0].cur, computeQuestData([]).weeklyQuests[0].done], [3, true]);
  assert.deepEqual(computeQuestData([]).weekEnd, at(2026, 12, 27, 0));
  freeze(at(2026, 12, 28, 0));
  assert.equal(computeQuestData([]).weeklyQuests[0].cur, 0, '월요일이 되면 새로 시작');
});

test('과제는 한 주 동안 그대로고 다음 주에 바뀌며, 한 병으로 향미·주종 과제가 함께 끝나지 않는다', () => {
  const titles = () => computeQuestData([]).weeklyQuests.map((q) => q.t);
  freeze(at(2026, 12, 21, 0)); const mon = titles();
  freeze(at(2026, 12, 27, 23)); assert.deepEqual(titles(), mon);
  freeze(at(2026, 12, 28)); assert.notDeepEqual(titles(), mon);
  const clCat = { belgian: 'beer', hoppy: 'beer', stout: 'beer', lager: 'beer', ginjo: 'sake', junmai: 'sake', white: 'wine', red: 'wine', spark: 'wine' };
  for (let w = 0; w < 60; w++) {
    const day = at(2026, 12, 21 + w * 7);
    freeze(day);
    for (const cl of Object.keys(BU.clusters)) {
      BU.resetTasted([rec(cl, day, { cl, cat: clCat[cl] ?? 'whisky' })]);
      const [, flavor, category] = computeQuestData([]).weeklyQuests;
      assert.ok(!(flavor.done && category.done), `${w}주 ${cl}`);
    }
  }
});
