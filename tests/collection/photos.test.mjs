// 목록 사진(catalog/photos.ts)과 기기에 적어 두는 답(catalog/kept.ts) — 한꺼번에 몇 개까지 어떤 차례로 묻는지, 언제 다시 묻는지. 실행: npm run test:collection
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { gate, loginBody, mockFetch, reply, sleep } from '../auth/helpers.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';
const { knownPhoto, lostPhoto, photoOf } = await import('../../src/catalog/photos.ts');
const { answers, clearKept, keep, loadKept } = await import('../../src/catalog/kept.ts');
const { listProducts } = await import('../../src/collection/api.ts');
const { getCountryProducts } = await import('../../src/catalog/api.ts');
const { clearSession, setSession } = await import('../../src/auth/session.ts');

const now = Date.now, HOUR = 3_600_000;
const later = (hours) => { Date.now = () => now() + hours * HOUR; };
beforeEach(async () => { Date.now = now; await clearSession(); asyncStore.__reset(); await clearKept(); });

// 응답을 하나씩 열어 주는 서버. asked 는 물은 차례, answer 는 그 술의 답을 내보낸다
function slowServer() {
  const asked = [], doors = new Map();
  mockFetch(async (req) => {
    const id = req.path.split('/').pop(), door = gate();
    asked.push(id); doors.set(id, door);
    return (await door.promise) ?? reply(200, { id, name: id, category: '위스키', image_url: `https://img/${id}.jpg`, is_active: true });
  });
  return { asked, answer: async (id, res) => { doors.get(id).open(res); await sleep(5); } };
}

test('한꺼번에 셋까지만 묻고, 자리가 나면 나중에 물은 것부터 묻는다', async () => {
  const { asked, answer } = slowServer(), all = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => photoOf(id));
  await sleep(5);
  assert.deepEqual(asked, ['a', 'b', 'c']);
  await answer('b');
  assert.deepEqual(asked, ['a', 'b', 'c', 'f']);
  assert.equal(knownPhoto('b'), 'https://img/b.jpg');
  await answer('a'); await answer('c');
  assert.deepEqual(asked, ['a', 'b', 'c', 'f', 'e', 'd']);
  for (const id of ['d', 'e', 'f']) await answer(id);
  assert.deepEqual(await Promise.all(all), ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => `https://img/${id}.jpg`));
});

test('같은 술은 한 번만 묻는다. 받지 못한 것은 자리를 비우고, 다음에 다시 묻는다', async () => {
  const { asked, answer } = slowServer(), twice = [photoOf('g'), photoOf('g')], rest = ['h', 'i', 'j'].map((id) => photoOf(id));
  await sleep(5);
  assert.deepEqual(asked, ['g', 'h', 'i']);
  await answer('g', reply(503, {}));
  assert.deepEqual([await twice[0], await twice[1], asked.at(-1)], [null, null, 'j']);
  for (const id of ['h', 'i', 'j']) await answer(id);
  await Promise.all(rest);
  const again = photoOf('g');
  await sleep(5);
  await answer('g');
  assert.equal(await again, 'https://img/g.jpg');
});

test('목록과 함께 받은 주소는 따로 묻지 않는다. 차례를 기다리는 사이에 받은 것도 그렇다', async () => {
  const product = (id, image_url) => ({ product: { id, name: id, category: '위스키', image_url, is_active: true } });
  mockFetch(async () => reply(200, { items: [product('k', 'https://img/k.jpg'), product('l', null), product('m')], next_cursor: null }));
  await setSession(loginBody());
  await listProducts('tasted');
  const { asked, answer } = slowServer(), rest = ['x1', 'x2', 'x3'].map((id) => photoOf(id)), late = photoOf('n');
  assert.deepEqual([await photoOf('k'), await photoOf('l')], ['https://img/k.jpg', null]);
  await sleep(5);
  const server = globalThis.fetch;
  mockFetch(async () => reply(200, { items: [product('n', 'https://img/n.jpg')], next_cursor: null }));
  await getCountryProducts('826');
  globalThis.fetch = server;
  for (const id of ['x1', 'x2', 'x3']) await answer(id);
  await Promise.all(rest);
  assert.equal(await late, 'https://img/n.jpg');
  assert.deepEqual(asked, ['x1', 'x2', 'x3']);
  photoOf('m'); await sleep(5);
  assert.deepEqual(asked.at(-1), 'm', '사진 칸이 없는 답으로는 사진이 없다고 하지 않는다');
  await answer('m');
});

test('적어 둔 주소는 사흘, 사진이 없던 술과 서버에 없는 술은 하루가 지나야 다시 묻는다. 다시 묻는 동안에도 알던 사진을 보여 준다', async () => {
  let found = true;
  const calls = mockFetch(async (req) => { const id = req.path.split('/').pop(); return id === 'gone' ? reply(404, { error: { code: 'product_not_found' } }) : reply(200, { id, name: id, image_url: id === 'bare' ? null : `https://img/${id}${found ? '' : '-new'}.jpg` }); });
  const ask = async () => { const from = calls.length, out = []; for (const id of ['o', 'bare', 'gone']) out.push(await photoOf(id)); return [out, calls.slice(from).map((c) => c.path.split('/').pop())]; };
  assert.deepEqual(await ask(), [['https://img/o.jpg', null, null], ['o', 'bare', 'gone']]);
  later(23); found = false;
  assert.deepEqual(await ask(), [['https://img/o.jpg', null, null], []]);
  later(25);
  assert.deepEqual(await ask(), [['https://img/o.jpg', null, null], ['bare', 'gone']]);
  later(73);
  const p = photoOf('o');
  assert.equal(knownPhoto('o'), 'https://img/o.jpg');
  assert.equal(await p, 'https://img/o-new.jpg');
  mockFetch(async () => reply(503, {})); later(200);
  assert.equal(await photoOf('o'), 'https://img/o-new.jpg', '받지 못하면 알던 것을 쓴다');
});

test('사진을 받지 못하면 다음에 주소를 다시 묻는다. 방금 받은 주소면 다시 물어도 같으니 묻지 않는다', async () => {
  const calls = mockFetch(async (req) => reply(200, { id: req.path.split('/').pop(), name: 'x', image_url: 'https://img/q.jpg' }));
  await photoOf('q'); lostPhoto('https://img/q.jpg'); await photoOf('q');
  assert.equal(calls.length, 1);
  later(2); lostPhoto('https://img/q.jpg'); await photoOf('q');
  assert.equal(calls.length, 2);
});

test('적어 둔 답은 앱을 다시 켜도 남는다 — 읽는 동안 받은 답이 더 새것이고, 많아지면 먼저 받은 것부터 버리고, 못 읽으면 빈 채로 시작한다', async () => {
  mockFetch(async (req) => reply(200, { id: req.path.split('/').pop(), name: 'x', image_url: 'https://img/r.jpg' }));
  await photoOf('r'); await sleep(1100);
  assert.ok(answers.get('p:r'), '사진을 물으며 받은 상품 정보는 상세를 열 때 쓴다');
  const saved = asyncStore.store.get('bu:photos');
  assert.match(saved, /img\/r\.jpg/);
  await clearKept();
  assert.deepEqual([knownPhoto('r'), asyncStore.store.has('bu:photos'), asyncStore.store.has('bu:answers')], [null, false, false]);
  asyncStore.store.set('bu:photos', saved); await loadKept();
  assert.equal(knownPhoto('r'), 'https://img/r.jpg');

  asyncStore.store.set('few', JSON.stringify([['a', 1, now()], ['b', 2, now()], ['c', 3, now()]]));
  const few = keep('few', 3), reading = few.load();
  few.put('b', 9); await reading;
  assert.deepEqual(['a', 'b', 'c'].map((id) => few.get(id)?.data), [1, 9, 3]);
  few.put('d', 4);
  assert.deepEqual(['a', 'b', 'c', 'd'].map((id) => few.get(id)?.data), [undefined, 9, 3, 4]);
  asyncStore.store.set('few', '{깨짐'); const broken = keep('few', 3); await broken.load();
  assert.equal(broken.get('a'), null);
  await few.clear(); await broken.clear();
});
