// 목록 사진(catalog/photos.ts) — 상품 상세를 하나씩 물어 받는다. 한꺼번에 몇 개까지, 어떤 차례로 묻는지. 실행: npm run test:collection
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gate, mockFetch, reply, sleep } from '../auth/helpers.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';
const { knownPhoto, photoOf } = await import('../../src/catalog/photos.ts');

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
