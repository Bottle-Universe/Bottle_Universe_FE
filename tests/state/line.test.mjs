// 서버에 하나씩 묻는 줄(lib/line.ts) — 상세 화면의 답 셋과 기록 탭의 목록 둘이 쓴다. 실행: npm run test:state
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gate } from '../auth/helpers.mjs';

const { makeLine } = await import('../../src/lib/line.ts');
const soon = async () => { for (let i = 0; i < 12; i++) await null; }; // 밀린 약속들이 이어질 만큼

test('물은 차례대로 하나씩 묻는다. 앞의 것을 받지 못해도 다음 것을 묻고, 답과 오류는 물은 쪽이 받는다', async () => {
  const inLine = makeLine(), doors = [gate(), gate(), gate()], asked = [], got = [];
  doors.forEach((door, i) => { inLine(() => { asked.push(i); return door.promise.then((v) => { if (v instanceof Error) throw v; return v; }); }).then((v) => got.push(v), (e) => got.push(e.message)); });
  await soon();
  assert.deepEqual(asked, [0]);
  doors[1].open('둘'); await soon();
  assert.deepEqual([asked, got], [[0], []], '아직 묻지 않은 것이라 답이 있어도 기다린다');
  doors[0].open(new Error('오류')); await soon();
  assert.deepEqual([asked, got], [[0, 1, 2], ['오류', '둘']]);
  doors[2].open('셋'); await soon();
  assert.deepEqual(got, ['오류', '둘', '셋']);
});

test('앞의 답이 너무 늦으면 기다리지 않는다. 늦게 온 답도 물은 쪽이 받는다. 줄은 저마다 따로다', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const inLine = makeLine(), late = gate(), asked = [];
  const first = inLine(() => { asked.push('앞'); return late.promise; });
  void inLine(async () => { asked.push('뒤'); });
  await soon();
  t.mock.timers.tick(1900); await soon();
  assert.deepEqual(asked, ['앞']);
  void makeLine()(async () => { asked.push('다른 줄'); }); await soon();
  assert.deepEqual(asked, ['앞', '다른 줄']);
  t.mock.timers.tick(200); await soon();
  assert.deepEqual(asked, ['앞', '다른 줄', '뒤']);
  late.open('늦은 답');
  assert.equal(await first, '늦은 답');
});
