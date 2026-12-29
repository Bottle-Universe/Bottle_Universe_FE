// 이름으로 찾기 — 앱에 든 이름 파일(assets/dogam/search)이 도감 데이터와 같은지, 17만 종에서 어떤 술을 어떤 순서로 찾는지. 실행: npm run test:collection
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { OUT, build } from '../../scripts/dogam-search.mjs';
import { findNames } from '../../src/data/nameIndex.ts';
import { displayName, squash } from '../../src/data/names.ts';
import { starterOf } from '../../src/data/starter.ts';
import { setLang } from '../../src/i18n/index.ts';

beforeEach(() => setLang('ko'));
afterEach(() => setLang('en'));

const files = ['named', 'rest'].map((f) => readFileSync(new URL(f + '.dogam', OUT), 'utf8'));
const lines = files.map((f) => f.split('\n').length - 1);
const names = (q, ...more) => findNames(files, q, ...more).map((d) => displayName(d.names));

test('이름 파일은 지금의 도감 데이터로 만든 것과 같다 — 다르면 scripts/dogam-search.mjs 를 다시 실행한다', () => {
  const fresh = build();
  assert.deepEqual(['named', 'rest'].filter((f, i) => fresh[f] !== files[i]), []);
  const total = JSON.parse(readFileSync(new URL('../index.json', OUT), 'utf8')).meta.total;
  assert.equal(lines[0] + lines[1], total, '빠진 술이 없다');
  assert.ok(lines[0] > 30000 && total > 170000, `${lines}`);
});

test('한 줄에 한 병 — 칸 수가 맞고 비어 있으면 안 되는 칸이 채워져 있다. 찾는 말은 이름이 문장부호뿐일 때만 빈다', () => {
  for (const [i, f] of files.entries()) for (const line of f.split('\n').slice(0, -1)) {
    const [keys, id, iso, kind, abv, n, nk, ne, ...more] = line.split('\t');
    if ((!keys && squash(n)) || !id || !/^\d{3}$/.test(iso) || !/^(sake|wine|beer|whisky)\/\w+$/.test(kind) || !n || ne === undefined || more.length || Number.isNaN(Number(abv)) || !(nk || ne) !== !!i) assert.fail(line);
  }
});

test('한글·영어·라벨 이름 어느 것으로도, 띄어쓰기나 소리가 같은 다른 표기로도 찾는다', () => {
  for (const [q, name] of [['맥캘란 12', /맥캘란 12년/], ['맥켈란12', /맥캘란 12년/], ['macallan 12', /맥캘란 12년/], ['야마자키12', /야마자키 12년/], ['dassai', /닷사이/], ['獺祭', /닷사이/], ['잭다니엘', /잭 다니엘스/], ['글렌피딕', /글렌피딕/], ['더블우드 발베니', /발베니.*더블우드/], ['라프로익', /라프로익/]]) {
    const found = names(q);
    assert.ok(found.length && name.test(found[0]), `${q} → ${found.slice(0, 3)}`);
  }
  assert.ok(findNames(files, 'Château Margaux').some((d) => /margaux/i.test(d.names.n)), '붙임표가 달린 라벨 이름');
  for (const q of ['', '   ', '???', '🥃', '없는술이름입니다']) assert.deepEqual(names(q), [], `“${q}”`);
});

test('이름이 똑같은 술, 그 이름으로 시작하는 술, 한국어 이름이 있는 술부터. 같은 이름은 한 번만 보여 준다', () => {
  const rows = (...all) => all.map((r) => r.join('\t')).join('\n') + '\n';
  const row = (key, id, n, nk = '', ne = '') => [key, id, '826', 'whisky/light', '40', n, nk, ne];
  const small = [
    rows(row('oldglen|올드글렌', 'w3', 'Old Glen', '올드 글렌', 'Old Glen'), row('glen|글렌', 'w1', 'Glen', '글렌', 'Glen'), row('glen12|글렌12년', 'w2', 'Glen 12', '글렌 12년', 'Glen 12')),
    rows(row('glenmore', 'w4', 'Glenmore'), row('glen12', 'w5', 'Glen 12'), row('glenmore', 'w6', 'GLENMORE')),
  ];
  const ids = (q, ...more) => findNames(small, q, ...more).map((d) => d.id);
  assert.deepEqual(ids('glen'), ['w1', 'w2', 'w5', 'w4', 'w3'], 'w6 은 w4 와 이름이 같다');
  assert.deepEqual(ids('glen', (id) => (id === 'w4' ? 2 : id === 'w5' ? 1 : 0)), ['w1', 'w4', 'w5', 'w2', 'w3'], '마셔 본 술, 널리 알려진 술을 앞에');
  assert.deepEqual(ids('12 글렌'), ['w2'], '낱말의 순서는 상관없다');
  assert.deepEqual(ids('w1'), [], '이름이 아닌 칸에서는 찾지 않는다');
  assert.deepEqual(ids('glen', undefined, 2), ['w1', 'w2']);
  assert.deepEqual(findNames(small, 'old glen')[0], { id: 'w3', names: { n: 'Old Glen', nk: '올드 글렌', ne: 'Old Glen' }, cat: 'whisky', cl: 'light', kind: '', abv: 40, iso: '826' });
  assert.deepEqual(findNames([small[0], rows(['x', 'w7', '392', 'sake/junmai', '', 'X', '', ''])], 'x')[0], { id: 'w7', names: { n: 'X', nk: null, ne: null }, cat: 'sake', cl: 'junmai', kind: '', abv: null, iso: '392' }, '모르는 도수');
});

test('널리 알려진 술을 앞에 두면, 흔한 이름을 쳤을 때 아는 술이 먼저 나온다', () => {
  const first = (id) => (starterOf(id) ? 1 : 0);
  for (const q of ['발베니', '글렌피딕', '조니워커', '히비키', '기네스', '아사히', '와일드 터키']) {
    const top = findNames(files, q, first);
    assert.ok(starterOf(top[0].id), `${q} → ${top.slice(0, 5).map((d) => displayName(d.names))}`);
  }
});

test('한 글자를 쳐도 금방 답하고 쉰 병까지만 보여 준다', () => {
  for (const q of ['a', '1', '와', 'e', '쿠']) {
    const t = performance.now(), found = findNames(files, q);
    assert.ok(found.length <= 50 && new Set(found.map((d) => d.id)).size === found.length, q);
    assert.ok(performance.now() - t < 400, `${q} ${performance.now() - t}ms`);
  }
});

test('이름이 꼭 그 글자인 술은 흔한 글자가 든 이름 수천 개에 묻히지 않고 맨 앞에 나온다', () => {
  const exact = (d, q) => Object.values(d.names).some((n) => n && squash(n) === squash(q));
  for (const q of ['Red', 'Rose', 'W']) assert.ok(exact(findNames(files, q)[0], q), `${q} → ${names(q).slice(0, 3).join()}`);
  const row = (key, id, kind, n, ne = '') => [key, id, '840', kind, '13', n, '', ne].join('\t') + '\n';
  const common = Array.from({ length: 3100 }, (_, i) => row(`redwood${i}`, `w${i}`, 'wine/red', `Redwood ${i}`)).join('');
  const late = row('red', 'x1', 'wine/red', 'Red') + row('other|red', 'x2', 'beer/ale', 'Other', 'Red');
  assert.deepEqual(findNames([common, late], 'red').slice(0, 2).map((d) => d.id), ['x1', 'x2'], '뒤 파일에 있거나 둘째 이름이어도');
});

test('줄바꿈 없이 끝나는 파일이나 이름 목록이 아닌 글이 들어와도 멈추지 않는다', () => {
  assert.deepEqual(findNames(['glen|글렌\tw1\t826\twhisky/light\t40\tGlen\t글렌\tGlen'], '글렌').map((d) => d.id), ['w1']);
  assert.deepEqual(findNames(['<!doctype html><title>glen</title>'], 'glen'), []);
});
