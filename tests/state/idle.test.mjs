// 쉬는 틈에 조금씩 하는 일(src/lib/idle.ts)과, 그렇게 미리 해 두는 취향 계산(src/data/alike.ts warmTaste). 실행: npm run test:state
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { warmTaste } from '../../src/data/alike.ts';
import { pickSections } from '../../src/data/bottleGuide.ts';
import { ownOf } from '../../src/data/myTaste.ts';
import { FAMILIAR } from '../../src/data/starter.ts';
import { littleByLittle, whenIdle } from '../../src/lib/idle.ts';

const now = Date.now;
let at, turns;
const rest = () => turns.shift()(); // 쉬는 틈 한 번
beforeEach(() => { at = 0; turns = []; Date.now = () => at; globalThis.requestIdleCallback = (run) => { turns.push(run); }; });
afterEach(() => { Date.now = now; delete globalThis.requestIdleCallback; });

test('한 번에 몇 ms 만 하고 쉬었다가 끝까지 이어서 한다. 그만두라고 하면 거기서 멈춘다', () => {
  let did = 0;
  function* job() { for (let i = 0; i < 7; i++) { did++; at += 2; yield; } }
  const each = [];
  littleByLittle(job());
  assert.equal(did, 0, '부른 자리에서 바로 하지 않는다');
  while (turns.length) { rest(); each.push(did); }
  assert.deepEqual(each, [2, 4, 6, 7]);

  did = 0;
  const stop = littleByLittle(job());
  rest(); stop(); rest();
  assert.deepEqual([did, turns.length], [2, 0]);
});

test('쉬는 틈을 알려 주지 않는 곳(웹 일부)에서도 잠시 뒤에 한다', async () => {
  delete globalThis.requestIdleCallback;
  let did = false;
  await new Promise((done) => { whenIdle(() => { did = true; done(); }); assert.equal(did, false); });
  assert.ok(did);
});

test('미리 계산해 두어도 추천과 내 취향은 그대로다. 기록이 많아도 한 걸음은 짧다', () => {
  Date.now = now;
  const tasted = FAMILIAR.filter((_, i) => i % 3 === 0).map((d, i) => ({ id: i % 2 ? d.id : `scan_${i}`, ...d.names, cat: d.cat, cl: d.cl, abv: d.abv, iso: d.iso, at: 1 + i }));
  const picks = ['sweet', 'fruity', 'body'], known = { hidden: new Set(), tasted, likes: { [tasted[0].id]: 'like', [tasted[5].id]: 'like' } }, again = tasted.map((r) => ({ ...r }));
  const first = structuredClone(pickSections(picks, known)), own = ownOf(tasted).map((x) => x.f);
  let steps = 0;
  for (const _ of warmTaste(again, known)) steps++;
  assert.ok(steps > again.length, `${steps}`); // 술 하나가 한 걸음
  assert.deepEqual(pickSections(picks, { ...known, tasted: again }), first);
  assert.deepEqual(ownOf(again).map((x) => x.f), own);
});
