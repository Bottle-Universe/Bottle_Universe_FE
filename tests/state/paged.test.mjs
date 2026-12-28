// 서버 목록을 쪽 단위로 이어 받기(lib/usePaged.ts) — 관심 바틀과 내 리뷰가 쓴다. 실행: npm run test:state
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { gate } from '../auth/helpers.mjs';

const { mount, settle, unmount } = await import('./mount.mjs');
const { usePaged } = await import('../../src/lib/usePaged.ts');
afterEach(unmount);

const RELOAD = 850; // 다시 받기까지 기다리는 시간
let made = 0;
// 목록 하나를 화면에 띄우고 이름·찍은 때를 바꿔 가며 본다. answer 는 쪽을 달라는 요청에 답한다
async function open(answer, name = 'list' + ++made) {
  const asked = [], ui = {};
  function Host() {
    const [args, setArgs] = React.useState({ name, stamp: 0 });
    ui.set = (next) => act(async () => { setArgs((a) => ({ ...a, ...next })); });
    ui.list = usePaged(args.name, args.stamp, (cursor) => { asked.push(cursor); return answer(cursor, args.name); }, (x) => x);
    return null;
  }
  await mount(Host);
  return { name, asked, set: (next) => ui.set(next), now: () => ui.list, more: () => act(async () => { ui.list.loadMore(); }), retry: () => act(async () => { ui.list.retry(); }) };
}
const PAGES = { null: { items: ['a', 'b'], nextCursor: '2' }, 2: { items: ['b', 'c'], nextCursor: null } };
const view = ({ items, loaded, loading, error, more }) => [items.join(''), loaded, loading, !!error, more];

test('첫 쪽을 받고, 더 보기로 이어 받는다. 겹치는 것은 한 번만 넣는다', async () => {
  const p = await open(async (c) => PAGES[c]);
  assert.deepEqual([view(p.now()), p.asked], [['ab', true, false, false, true], [null]]);
  await p.more();
  assert.deepEqual([view(p.now()), p.asked], [['abc', true, false, false, false], [null, '2']]);
});

test('이름이 없으면 받지 않는다. 계정이 바뀌면 앞의 목록을 바로 비우고, 늦게 온 앞의 답은 버린다', async () => {
  const late = gate(), p = await open((_c, name) => (name === 'mine' ? late.promise.then(() => ({ items: ['old'], nextCursor: null })) : Promise.resolve({ items: ['new'], nextCursor: null })), null);
  assert.deepEqual([view(p.now()), p.asked.length], [['', false, false, false, false], 0]);
  await p.set({ name: 'mine' });
  await settle();
  assert.deepEqual(view(p.now()), ['', false, true, false, false], '받는 중');
  await p.set({ name: 'yours' });
  await settle();
  assert.deepEqual(view(p.now()), ['new', true, false, false, false]);
  late.open();
  await settle();
  assert.deepEqual(p.now().items, ['new']);
  await p.set({ name: null });
  await settle();
  assert.deepEqual(p.now().items, [], '로그아웃');
});

test('기록이 바뀌면 처음부터 다시 받되, 받는 동안 보던 목록을 남겨 두고, 연달아 바뀌면 한 번만 받는다', async () => {
  let items = ['a'];
  const p = await open(async () => ({ items, nextCursor: null }));
  items = ['a', 'z'];
  for (const stamp of [1, 2, 3]) await p.set({ stamp });
  assert.deepEqual([view(p.now()), p.asked.length], [['a', true, false, false, false], 1]);
  await settle(RELOAD);
  assert.deepEqual([view(p.now()), p.asked.length], [['az', true, false, false, false], 2]);
});

test('화면을 다시 열면 받아 둔 것을 바로 보여 주고 조용히 새로 받는다', async () => {
  const p = await open(async (c) => PAGES[c]);
  await p.more();
  await unmount();
  const slow = gate(), again = await open(() => slow.promise.then(() => ({ items: ['x'], nextCursor: null })), p.name);
  assert.deepEqual(view(again.now()), ['abc', true, true, false, false], '받아 둔 것');
  slow.open();
  await settle();
  assert.deepEqual(view(again.now()), ['x', true, false, false, false]);
});

test('받지 못하면 오류를 알리고, 다시 시도하면 하던 데서 이어 받는다', async () => {
  let ok = false;
  const p = await open(async (c) => { if (!ok) throw new Error('x'); return PAGES[c]; });
  assert.deepEqual(view(p.now()), ['', false, false, true, false]);
  ok = true;
  await p.retry();
  assert.deepEqual(view(p.now()), ['ab', true, false, false, true]);
  ok = false;
  await p.more();
  assert.deepEqual(view(p.now()), ['ab', true, false, true, false], '받아 둔 것은 남는다');
  ok = true;
  await p.retry();
  assert.deepEqual([view(p.now()), p.asked], [['abc', true, false, false, false], [null, null, '2', '2']]);
});
