// 서버 목록을 쪽 단위로 이어 받기(lib/usePaged.ts) — 관심 바틀과 내 리뷰가 쓴다. 실행: npm run test:state
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { gate } from '../auth/helpers.mjs';

const { mount, settle, unmount } = await import('./mount.mjs');
const { forgetPages, usePaged } = await import('../../src/lib/usePaged.ts');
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

test('받기 시작하기 전에 기록이 바뀌어도, 처음 목록은 기다리지 않고 받는다', async () => {
  const asked = []; let list;
  await mount(() => {
    const [stamp, set] = React.useState(0);
    React.useEffect(() => { set(1); }, []);
    list = usePaged('quick', stamp, async (c) => { asked.push(c); return PAGES[c]; }, (x) => x);
    return null;
  });
  assert.deepEqual([view(list), asked], [['ab', true, false, false, true], [null]]);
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

// 두 개씩 네 쪽. gone 은 그새 지워진 것
const LONG = (c, gone = '') => { const from = Number(c ?? 0); return { items: ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].slice(from, from + 2).filter((x) => x !== gone), nextCursor: from < 6 ? String(from + 2) : null }; };

test('여러 쪽을 펼쳐 둔 목록은 새로 받아도 보던 만큼 남는다. 지운 것만 빠지고, 받는 동안에는 보던 그대로다', async () => {
  let gone = '';
  const p = await open(async (c) => LONG(c, gone)), seen = new Set();
  await p.more(); await p.more();
  assert.equal(p.now().items.join(''), 'abcdef');
  gone = 'b';
  await p.set({ stamp: 1 });
  const watch = setInterval(() => seen.add(p.now().items.join('')), 1);
  await settle(RELOAD); clearInterval(watch);
  assert.deepEqual([view(p.now()), p.asked.slice(3)], [['acdefgh', true, false, false, false], [null, '2', '4', '6']]);
  seen.delete('acdefgh');
  assert.deepEqual([...seen], ['abcdef'], '한 쪽씩 늘어나 보이지 않는다');
});

test('처음부터 새로 받다가 실패했으면, 다시 시도할 때도 처음부터 받는다', async () => {
  let ok = true;
  const p = await open(async (c) => { if (!ok) throw new Error('x'); return LONG(c); });
  await p.more();
  ok = false;
  await p.set({ stamp: 1 }); await settle(RELOAD);
  assert.deepEqual(view(p.now()), ['abcd', true, false, true, false], '보던 것은 남는다');
  ok = true;
  const before = p.asked.length;
  await p.retry();
  assert.deepEqual([view(p.now()), p.asked.slice(before)], [['abcd', true, false, false, true], [null, '2']]);
});

test('더 보기를 누른 사이에 처음부터 다시 받게 되어도 한 쪽 더 보인다', async () => {
  const slow = gate(); let hold = true;
  const p = await open(async (c) => { if (c === '2' && hold) { hold = false; await slow.promise; } return LONG(c); });
  await p.more();
  await p.set({ stamp: 1 }); await settle(RELOAD);
  slow.open(); await settle();
  assert.deepEqual([view(p.now()), p.asked], [['abcd', true, false, false, true], [null, '2', null, '2']]);
});

test('떠난 계정의 목록만 잊는다 — 같은 계정으로 다시 로그인해도 예전 것이 스치지 않는다', async () => {
  const names = ['saved:7', 'reviews:7', 'saved:17'], slow = gate(), left = {};
  for (const name of names) { await open(async () => ({ items: ['x'], nextCursor: null }), name); await unmount(); }
  forgetPages('7');
  for (const name of names) { left[name] = (await open(() => slow.promise, name)).now().items.join(); await unmount(); }
  assert.deepEqual(left, { 'saved:7': '', 'reviews:7': '', 'saved:17': 'x' });
});

test('로그아웃한 뒤에 온 앞 계정의 답은 버린다', async () => {
  const late = gate(), p = await open(() => late.promise.then(() => ({ items: ['old'], nextCursor: null })));
  await p.set({ name: null });
  late.open(); await settle();
  assert.deepEqual(view(p.now()), ['', false, false, false, false]);
});
