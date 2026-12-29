// 길잡이가 이번 주에 권하는 술과 배지 — 주 경계(src/lib/week.ts), 권하는 향미·주종이 돌아가는 순서, 배지(data/quests.ts). 실행: npm run test:state
import { test, afterEach, mock } from 'node:test';
import assert from 'node:assert/strict';

const { weekIndex, weekStart } = await import('../../src/lib/week.ts');
const { WEEK_FAMILIES, computeQuestData, weekHint, weekPicks } = await import('../../src/data/quests.ts');
const { weekRows } = await import('../../src/data/bottleGuide.ts');
const { BU } = await import('../../src/data/bottles.ts');
const { setLang } = await import('../../src/i18n/index.ts');

const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min);
const freeze = (d) => { mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now: d.getTime() }); };
const rec = (id, d, extra = {}) => ({ id: `t_${id}`, iso: null, cat: 'whisky', cl: 'sherry', abv: 40, n: id, at: d?.getTime(), ...extra });
afterEach(() => { mock.timers.reset(); BU.resetTasted([]); setLang('en'); });

test('주는 월요일 0시에 시작하고 일요일 밤까지 같은 번호다', () => {
  assert.deepEqual(weekStart(at(2026, 12, 21, 0)), at(2026, 12, 21, 0));
  assert.deepEqual(weekStart(at(2026, 12, 27, 23, 59)), at(2026, 12, 21, 0));
  assert.equal(weekIndex(at(2026, 12, 27, 23, 59)), weekIndex(at(2026, 12, 21, 0)));
  assert.equal(weekIndex(at(2026, 12, 28, 0)), weekIndex(at(2026, 12, 21)) + 1);
  // 해가 바뀌는 주(2026-12-28 ~ 2027-01-03)도 한 주로 이어진다
  assert.equal(weekIndex(at(2027, 1, 3)), weekIndex(at(2026, 12, 28)));
  assert.equal(weekIndex(at(2027, 1, 4)), weekIndex(at(2027, 1, 3)) + 1);
});

const CL_CAT = { belgian: 'beer', hoppy: 'beer', stout: 'beer', lager: 'beer', ginjo: 'sake', junmai: 'sake', white: 'wine', red: 'wine', spark: 'wine' };
test('향미 하나와 주종 하나 — 한 주 동안 그대로고 다음 주에 바뀌며, 한 병으로 둘 다 마신 것이 되지 않는다', () => {
  const names = () => weekPicks().map((q) => q.name);
  freeze(at(2026, 12, 21, 0)); const mon = names();
  freeze(at(2026, 12, 27, 23)); assert.deepEqual(names(), mon);
  freeze(at(2026, 12, 28)); assert.notDeepEqual(names(), mon);
  for (let w = 0; w < 60; w++) {
    const day = at(2026, 12, 21 + w * 7);
    freeze(day);
    for (const cl of Object.keys(BU.clusters)) {
      BU.resetTasted([rec(cl, day, { cl, cat: CL_CAT[cl] ?? 'whisky' })]);
      const [flavor, category] = weekPicks();
      assert.ok(!(flavor.done && category.done), `${w}주 ${cl}`);
    }
  }
});

test('어느 주든 탐색 탭이 보여 줄 술이 다섯 병 넘게 있고, 그 술을 마시면 그 주에는 다시 권하지 않는다', () => {
  const known = { hidden: new Set(), tasted: [] }, families = new Set(), cats = new Set();
  for (let w = 0; w < WEEK_FAMILIES.length * 3; w++) {
    const day = at(2026, 12, 21 + w * 7);
    freeze(day);
    for (const { key, name, cl, cat } of weekPicks()) {
      const rows = weekRows({ cl, cat }, [], known);
      assert.ok(rows.length >= 5, `${w}주 ${name} ${rows.length}병`);
      cl ? families.add(cl) : cats.add(cat);
      for (const { drink: d } of rows) {
        BU.resetTasted([rec(d.id, day, { cat: d.cat, cl: d.cl })]);
        assert.ok(weekPicks().find((q) => q.key === key).done, `${name} ${d.id}`);
      }
      BU.resetTasted([]);
    }
  }
  assert.deepEqual([families.size, cats.size], [WEEK_FAMILIES.length, 4], '모든 향미와 주종이 돌아온다');
});

test('길잡이는 이번 주에 아직 마시지 않은 것을 권한다. 둘 다 마셨으면 권하지 않는다', () => {
  const day = at(2026, 12, 28);
  freeze(day);
  const [flavor, category] = weekPicks();
  assert.deepEqual([weekHint().key, weekHint().name], ['flavor', flavor.name]);
  const one = rec('a', day, { cl: flavor.cl, cat: CL_CAT[flavor.cl] ?? 'whisky' }), two = rec('b', day, { cl: 'x', cat: category.cat });
  BU.resetTasted([one]);
  assert.deepEqual([weekHint().key, weekHint().name], ['category', category.name]);
  BU.resetTasted([one, two]);
  assert.equal(weekHint(), null, '마시라고 재촉하지 않는다');
  BU.resetTasted([{ ...one, at: at(2026, 12, 27, 23, 59).getTime() }, rec('c', null, { cl: flavor.cl })]);
  assert.equal(weekHint().key, 'flavor', '지난주에 마셨거나 날짜를 모르는 기록은 세지 않는다');
});

test('배지 일곱 개 — 기록에서 계산하고, 아직 못 딴 것만 무엇을 하면 되는지 안내한다', () => {
  setLang('ko');
  const got = () => computeQuestData().quests.filter((q) => q.done).map((q) => q.name);
  assert.deepEqual([computeQuestData().quests.length, computeQuestData().questDone, got()], [7, 0, []]);
  assert.ok(computeQuestData().quests.every((q) => q.name && q.d && q.pct === 0 && q.action), '모두 이름과 설명, 안내가 있다');
  const isos = ['392', '826', '840', '056', '250', '276'], cats = ['sake', 'whisky', 'whisky', 'beer', 'wine', 'beer'];
  BU.resetTasted(isos.map((iso, i) => rec('c' + i, at(2026, 12, 1), { iso, cat: cats[i], cl: 'light' })));
  assert.deepEqual(got(), ['첫 번째 별', '세계 탐험가', '향미 스펙트럼']);
  const peat = computeQuestData().quests.find((q) => q.name === '피트 헌터');
  assert.deepEqual([peat.cur, peat.max, peat.action], [0, 3, 'globe']);
  BU.resetTasted(Array.from({ length: 12 }, (_, i) => rec('p' + i, at(2026, 12, 1), { iso: '826', cl: i < 5 ? 'sherry' : 'peat', abv: 58 })));
  assert.deepEqual(got(), ['첫 번째 별', '셰리 순례자', '피트 헌터', '하이 프루프', '지역 탐험가']);
  assert.ok(computeQuestData().quests.every((q) => q.cur <= q.max && (q.done ? q.action === null && q.pct === 100 : q.pct < 100)));
});
