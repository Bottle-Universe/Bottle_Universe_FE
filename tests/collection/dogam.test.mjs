// 나라별 도감 읽기(data/dogam.ts) — 앱에 든 파일을 조각으로 잘라 읽어도 통째로 읽은 것과 같은지, 찾을 만큼 찾으면 그치는지. 실행: npm run test:collection
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contents, handles } from '../auth/stubs/expo-file-system.mjs';
import { bundled } from '../auth/stubs/expo-asset.mjs';

globalThis.require = (file) => file; // 앱에서는 Metro 가 번호를 주는 나라 파일
const { bottlesById, dogamIndex, eachBottle } = await import('../../src/data/dogam.ts');
const { loadNames } = await import('../../src/data/nameFiles.ts');

const file = (iso) => `../../assets/dogam/shards/${iso}.dogam`;
const put = (iso, bytes) => contents.set(bundled(file(iso)), Buffer.from(bytes));
const real = (iso) => { const bytes = readFileSync(new URL(file(iso), import.meta.url)); put(iso, bytes); return JSON.parse(bytes); };
const all = async (iso) => { const out = []; return [await eachBottle(iso, (b) => { out.push(b); }), out]; };
const drink = (id, n = id) => ({ id, n, cat: 'wine' });

afterEach(() => { assert.equal(handles.open, 0, '연 파일은 모두 닫는다'); contents.clear(); handles.reads = 0; });

test('모든 나라 파일을 조각으로 읽어도 빠지거나 겹치는 술이 없고, 개수가 요약과 같다', async () => {
  const wrong = [];
  for (const [iso, { total, cats }] of Object.entries(dogamIndex.countries)) {
    const ids = real(iso).map((b) => b.id), n = {};
    let i = 0, same = true;
    const read = await eachBottle(iso, (b) => { same &&= b.id === ids[i++]; n[b.cat] = (n[b.cat] ?? 0) + 1; });
    if (!read || !same || i !== ids.length || i !== total || Object.keys(cats).some((c) => cats[c] !== n[c])) wrong.push(iso);
    contents.clear();
  }
  assert.deepEqual(wrong, []);
});

test('조각의 끝이 글자나 술의 한가운데여도 내용이 그대로다', async () => {
  const rows = real('392');
  assert.deepEqual(await all('392'), [true, rows]);
  assert.ok(handles.reads > 5, '여러 조각으로 읽었다');
  // 앞의 글자 수를 하나씩 밀어, 세 바이트짜리 글자와 술 사이의 어느 자리에서 잘려도 같은지 본다
  for (let shift = 0; shift < 12; shift++) {
    const made = [drink('a', 'x'.repeat(65536 - 40 + shift)), drink('b', '獺祭 "二割" \\ },{"id":"가짜"'), drink('c', '닷사이')];
    put('392', JSON.stringify(made));
    assert.deepEqual(await all('392'), [true, made], `${shift}`);
  }
});

test('찾을 만큼 찾으면 더 읽지 않는다', async () => {
  const rows = real('840'), first = [];
  assert.equal(await eachBottle('840', (b) => first.push(b) < 600), true);
  assert.deepEqual([first.map((b) => b.id), handles.reads < 12], [rows.slice(0, 600).map((b) => b.id), true], `${handles.reads}`);
});

test('id 로 찾는다 — 없는 id 는 빼고, 파일이 없거나 깨졌으면 null', async () => {
  const rows = real('392'), last = rows.at(-1), mid = rows[700];
  assert.deepEqual(await bottlesById('392', [last.id]), new Map([[last.id, last]]));
  assert.deepEqual(await bottlesById('392', [last.id, mid.id, 'nope']), new Map([[mid.id, mid], [last.id, last]]));
  assert.deepEqual(await bottlesById('392', ['nope']), new Map());
  put('392', JSON.stringify([drink('a'), drink('b')]).slice(0, -9));
  assert.equal(await bottlesById('392', ['b']), null);
  contents.clear();
  assert.deepEqual([await bottlesById('392', ['a']), await bottlesById('999', ['a'])], [null, null]);
  assert.deepEqual([await all('999'), handles.reads > 0], [[false, []], true]);
});

test('이름 목록도 조각으로 읽어 그대로 이어 붙인다. 읽지 못했으면 다음에 다시 읽는다', async () => {
  await assert.rejects(loadNames());
  const files = ['named', 'rest'].map((f) => `../../assets/dogam/search/${f}.dogam`), bytes = files.map((f) => readFileSync(new URL(f, import.meta.url)));
  files.forEach((f, i) => contents.set(bundled(f), bytes[i]));
  const texts = await loadNames();
  assert.deepEqual(texts.map((text, i) => text === bytes[i].toString()), [true, true]);
  const { reads } = handles;
  assert.equal(await loadNames(), texts);
  assert.equal(handles.reads, reads, '읽어 둔 것을 그대로 쓴다');
});
