// 상품 하나에 대한 서버의 답(catalog/useAnswer.ts) — 하나씩 차례로 묻고, 전에 받은 답은 바로 보여 주고, 달라졌을 때만 바꾼다. 실행: npm run test:state
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { act, memo, useLayoutEffect, useState } from 'react';
import { gate } from '../auth/helpers.mjs';

const { mount, settle, unmount } = await import('./mount.mjs');
const { answers, clearKept, photoBook } = await import('../../src/catalog/kept.ts');
const { usePhoto } = await import('../../src/catalog/photos.ts');
const { useAnswer } = await import('../../src/catalog/useAnswer.ts');

const now = Date.now, later = (min) => { Date.now = () => now() + min * 60_000; };
let asked, doors, shown, eased, draws;
// 묻는 일마다 문을 하나 달아, 여는 차례대로 답이 온다
const ask = (kind) => (id) => { const door = gate(); asked.push(kind + id); doors.set(kind + id, door); return door.promise.then((v) => { if (v instanceof Error) throw v; return v; }); };
const askers = { p: ask('p'), f: ask('f'), r: ask('r') };
// 스토어가 바뀌어 다시 그리는 것은 세지 않게 memo 로 감싼다
const Detail = (id) => memo(function Detail() { draws++; shown = Object.fromEntries(['p', 'f', 'r'].map((k) => [k, useAnswer(k, id, askers[k], () => { eased++; })])); return null; });
const answer = async (what, v) => { await act(async () => { doors.get(what).open(v); }); await settle(5); };
const see = () => ['p', 'f', 'r'].map((k) => shown[k].data?.v ?? (shown[k].error ? '오류' : shown[k].loading ? '…' : '-'));

beforeEach(async () => { Date.now = now; asked = []; doors = new Map(); shown = null; eased = draws = 0; await clearKept(); });
afterEach(async () => { await unmount(); });

test('셋을 하나씩 차례로 묻는다. 하나를 받지 못해도 다음 것을 묻는다', async () => {
  await mount(Detail('1'));
  assert.deepEqual([asked, see()], [['p1'], ['…', '…', '…']]);
  await answer('p1', { v: '정보' });
  assert.deepEqual([asked, see(), eased], [['p1', 'f1'], ['정보', '…', '…'], 1]);
  await answer('f1', new Error('x'));
  assert.deepEqual([asked, see()], [['p1', 'f1', 'r1'], ['정보', '오류', '…']]);
  await answer('r1', { v: '비슷' });
  assert.deepEqual(see(), ['정보', '오류', '비슷']);
});

test('다시 열면 처음부터 보이고, 얼마 지나지 않았으면 묻지 않는다. 오래됐으면 뒤에서 받아 달라졌을 때만 바꾼다', async () => {
  for (const k of ['p', 'f', 'r']) answers.put(`${k}:2`, { v: `옛 ${k}` });
  await mount(Detail('2'));
  assert.deepEqual([asked, see(), eased, draws], [[], ['옛 p', '옛 f', '옛 r'], 0, 1]);
  await unmount(); later(11); draws = 0;
  await mount(Detail('2'));
  assert.deepEqual([see(), shown.p.loading], [['옛 p', '옛 f', '옛 r'], false]);
  await answer('p2', { v: '옛 p' });
  assert.deepEqual([see()[0], eased, draws], ['옛 p', 0, 1], '같은 답이면 다시 그리지 않는다');
  await answer('f2', { v: '새 f' }); await answer('r2', new Error('x'));
  assert.deepEqual([see(), eased, shown.r.error], [['옛 p', '새 f', '옛 r'], 1, null], '받지 못했으면 있던 것을 둔다');
  await unmount(); asked = [];
  await mount(Detail('2'));
  assert.deepEqual([see()[1], asked], ['새 f', ['r2']], '못 받은 것만 다시 묻는다');
  await answer('r2', { v: '새 r' });
});

test('화면을 닫으면 아직 묻지 않은 것은 묻지 않고, 묻던 답은 적어 둔다', async () => {
  await mount(Detail('3'));
  await unmount();
  await answer('p3', { v: '정보' });
  assert.deepEqual([asked, answers.get('p:3')?.data, answers.get('f:3')], [['p3'], { v: '정보' }, null]);
});

test('앞의 답이 너무 늦으면 기다리지 않고 다음 것을 묻는다', async () => {
  await mount(Detail('4'));
  await settle(2100);
  assert.deepEqual(asked, ['p4', 'f4']);
  await answer('f4', { v: '향미' }); await answer('r4', { v: '비슷' }); await answer('p4', { v: '정보' });
  assert.deepEqual(see(), ['정보', '향미', '비슷']);
});

test('화면을 그리고 나서 묻기 전에 답이 들어왔으면 그것을 보여 준다 — 목록이 사진을 묻다 함께 받은 답', async () => {
  let uri;
  const List = memo(function List() { useLayoutEffect(() => { answers.put('p:7', { v: '함께 받은 정보' }); photoBook.put('7', 'https://img/7.jpg'); }, []); return null; });
  const Photo = memo(function Photo() { uri = usePhoto('7'); return null; });
  await mount(List, Detail('7'), Photo);
  assert.deepEqual([asked, see(), uri], [['f7'], ['함께 받은 정보', '…', '…'], 'https://img/7.jpg']);
  await answer('f7', { v: '향미' }); await answer('r7', { v: '비슷' });
});

test('같은 자리에서 다른 상품으로 바뀌면 앞의 답은 바로 사라지고, 상품이 없으면 묻지 않는다', async () => {
  let go;
  await mount(memo(function Detail() { const [id, set] = useState(null); go = (v) => act(async () => { set(v); }); shown = { p: useAnswer('p', id, askers.p) }; return null; }));
  const now = () => [shown.p.data?.v ?? null, shown.p.loading];
  assert.deepEqual([now(), asked], [[null, false], []]);
  await go('5'); await answer('p5', { v: '정보 5' });
  assert.deepEqual(now(), ['정보 5', false]);
  await go('6');
  assert.deepEqual(now(), [null, true]);
  await answer('p6', { v: '정보 6' });
  assert.deepEqual(now(), ['정보 6', false]);
  await go('5');
  assert.deepEqual([now(), asked], [['정보 5', false], ['p5', 'p6']], '받아 둔 답이면 바로 보인다');
});
