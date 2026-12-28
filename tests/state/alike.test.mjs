// 드신 술과 비슷한 술(src/data/alike.ts) — 무엇을 비슷하다고 하는지, 모르는 술은 어떻게 하는지, 기록이 여럿이면 어떻게 나누는지.
// 화면의 두 묶음으로 나오는 모습은 bottle-guide.test.mjs. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { deal, nearTo } from '../../src/data/alike.ts';
import { displayName } from '../../src/data/names.ts';
import { FAMILIAR, familiar } from '../../src/data/starter.ts';
import { setLang } from '../../src/i18n/index.ts';

beforeEach(() => setLang('ko'));
afterEach(() => setLang('en'));

const name = (d) => displayName(d.names), none = () => false;
const drink = (ko) => { const d = FAMILIAR.find((x) => name(x) === ko); assert.ok(d, ko); return d; };
const record = (d, over) => ({ id: d.id, ...d.names, cat: d.cat, cl: d.cl, abv: d.abv, iso: d.iso, at: 1, ...over });
// 앱이 모르는 술 — 도감에서 온 이름과 세부 종류(sub)만 있다
const other = (n, cat, sub = '', over) => ({ id: `srv ${n}`, n, nk: null, ne: null, sub, cat, cl: 'light', abv: { whisky: 43, wine: 13.5, beer: 5, sake: 15 }[cat], iso: null, at: 1, ...over });
const near = (r) => nearTo([r], (d) => d.id === r.id)[0]?.near ?? [];

test('앱이 아는 술마다 — 같은 주종과 계열에서만 고르고, 자신과 빈티지까지 적힌 옛 와인은 권하지 않는다', () => {
  let empty = 0;
  for (const d of FAMILIAR) {
    const list = near(record(d));
    if (!list.length) empty++;
    for (const o of list) {
      const at = `${name(d)} → ${name(o)}`;
      assert.ok(o.id !== d.id && o.cat === d.cat, at);
      if (d.kind === 'dessert' || o.kind === 'dessert') continue; // 달콤한 와인은 색과 상관없이 서로 견준다
      assert.ok(o.cl === d.cl || /모스카토|아이스바인|아수/.test(at), at);
    }
    assert.ok(list.every((o) => o.cat !== 'wine' || !/\d{4}/.test(name(o))), name(d));
  }
  assert.ok(empty <= 6, `비슷한 술을 찾지 못한 술 ${empty}`);
});

test('널리 마시는 술의 비슷한 술 — 맨 앞 셋', () => {
  const top = (ko) => near(record(drink(ko))).slice(0, 3).map(name);
  assert.deepEqual(top('라가불린 16년'), ['탈리스커 10년', '아드벡 10년', '보모어 12년']);
  assert.deepEqual(top('메이커스 마크'), ['버팔로 트레이스', '이글레어 10년', '우드포드 리저브']);
  assert.deepEqual(top('하이네켄'), ['아사히 슈퍼 드라이', '기린 이치방', '버드와이저'], '훈제 맥주나 흑맥주가 아니라');
  assert.deepEqual(top('클라우디 베이 소비뇽 블랑').slice(0, 2), ['킴 크로포드 소비뇽 블랑', '오이스터 베이 소비뇽 블랑']);
  assert.deepEqual(top('다우 20년 토니 포트')[0], '테일러 10년 토니 포트', '셰리보다 포트 먼저');
  assert.deepEqual(top('모엣 샹동 임페리얼'), ['뵈브 클리코 옐로우 라벨'], '거품이 없는 샤르도네와는 견주지 않는다');
  // 이름난 술끼리라도 성격이 다르면 비슷하다고 하지 않는다
  for (const [a, b] of [['구스 IPA', '오가닉 허니듀'], ['기네스 엑스트라 스타우트', '올드 라스푸틴'], ['호가든', '린데만스 페슈'], ['글렌피딕 12년', '메이커스 마크'], ['라가불린 16년', '맥캘란 12년 셰리 오크']]) {
    assert.ok(!near(record(drink(a))).some((o) => name(o) === b), `${a} → ${b}`);
  }
});

test('도감에 계열이 잘못 적혀 있거나 id 가 달라도, 아는 술이면 바르게 고른다', () => {
  for (const ko of ['메이커스 마크', '조니워커 블랙 라벨 12년', '하이네켄']) {
    const d = drink(ko), ids = near(record(d)).map((o) => o.id);
    assert.deepEqual(near(record(d, { cl: 'liqueur' })).map((o) => o.id), ids, ko);
    assert.deepEqual(near(record(d, { id: 'scan_1', cl: 'peat', nk: null })).filter((o) => o.id !== d.id).map((o) => o.id), ids, `${ko} 다른 id`);
  }
});

test('앱이 모르는 술 — 이름이나 세부 종류에서 분명할 때만 비슷하다고 한다', () => {
  const kinds = (r) => [...new Set(near(r).map((d) => d.cl))];
  assert.deepEqual(kinds(other('Four Roses Single Barrel', 'whisky', 'Bourbon')), ['bourbon']);
  assert.deepEqual(kinds(other('Kilchoman Machir Bay', 'whisky', 'Single Malt Scotch')), ['peat']);
  assert.deepEqual(kinds(other('Glengoyne 18 year old', 'whisky', 'Single Malt Scotch')), ['sherry']);
  assert.deepEqual(kinds(other('Bladnoch 10 Sherry Cask', 'whisky', 'Single Malt Scotch')), ['sherry'], '증류소보다 이름에 적힌 캐스크가 먼저');
  assert.deepEqual(near(other('Dog Point 2015 Sauvignon Blanc (Marlborough)', 'wine', 'Sauvignon Blanc', { cl: 'white' })).slice(0, 1).map(name), ['클라우디 베이 소비뇽 블랑']);
  assert.ok(near(other('Taittinger NV Brut (Champagne)', 'wine', 'Champagne Blend', { cl: 'spark' })).length);
  // 짐작할 길이 없으면 그 술로는 추천하지 않는다
  for (const r of [other('Some Distillery 10', 'whisky', 'Single Malt Scotch'), other('Mystery Spirit', 'whisky'), other('山田錦', 'sake'), other('Domaine X 2015 (Rhône)', 'wine', 'Grenache', { cl: 'red' }), other('Domaine Y Rosé', 'wine', 'Rosé', { cl: 'red' })]) {
    assert.deepEqual(near(r), [], r.n);
  }
});

test('최근에 마신 술부터. 같은 술을 두 번 기록했으면 한 번만, 이름은 아는 만큼 채워서', () => {
  const [lagavulin, makers, heineken] = ['라가불린 16년', '메이커스 마크', '하이네켄'].map(drink);
  const tasted = [record(lagavulin, { at: 1 }), record(makers, { at: 3 }), record(heineken, { at: 2 }), record(makers, { id: 'scan_2', at: 4, nk: null }), other('Mystery Spirit', 'whisky', '', { at: 9 })];
  const list = nearTo(tasted, none);
  assert.deepEqual(list.map((x) => displayName(x.like)), ['메이커스 마크', '하이네켄', '라가불린 16년']);
  assert.ok(nearTo(tasted, (d) => d.cl === 'lager').every((x) => displayName(x.like) !== '하이네켄'), '남은 술이 없으면 그 술은 뺀다');
  assert.equal(familiar(tasted[4]), undefined);
  assert.deepEqual(nearTo([], none), []);
});

test('여러 술을 마셨으면 돌아가며 하나씩 고른다. 같은 술은 한 번만, 다른 묶음에 있는 술은 빼고', () => {
  const list = nearTo(['라가불린 16년', '아드벡 10년', '하이네켄'].map((ko, i) => record(drink(ko), { at: 9 - i })), (d) => ['라가불린 16년', '아드벡 10년', '하이네켄'].includes(name(d)));
  const all = deal(list, 10), likes = all.map((x) => displayName(x.like));
  assert.deepEqual(likes.slice(0, 3), ['라가불린 16년', '아드벡 10년', '하이네켄']);
  assert.equal(new Set(all.map((x) => x.drink.id)).size, all.length);
  assert.ok(likes.filter((x) => x === '하이네켄').length <= 5, '한 술과 비슷한 것은 다섯까지');
  assert.deepEqual(deal(list, 2), all.slice(0, 2));
  const [first] = all, next = deal(list, 10, new Set([first.drink.id]));
  assert.ok(!next.some((x) => x.drink.id === first.drink.id) && displayName(next[0].like) === '라가불린 16년', '빈자리는 그다음으로 비슷한 술');
  assert.deepEqual(deal([], 10), []);
});

// ── 마시고 나서 한 답 ──
const taken = (...kos) => kos.map((ko, i) => record(drink(ko), { at: 9 - i })), said = (o) => Object.fromEntries(Object.entries(o).map(([ko, v]) => [drink(ko).id, v]));
const list = (tasted, opts) => nearTo(tasted, (d) => tasted.some((r) => r.id === d.id), opts), likesOf = (x) => x.map((n) => displayName(n.like));

test('좋다고 한 술이 먼저, 두 번씩 — 오래전에 마셨어도. 답하지 않은 술은 전처럼 최근 것부터', () => {
  const tasted = taken('하이네켄', '메이커스 마크', '라가불린 16년'), likes = said({ '라가불린 16년': 'like' });
  assert.deepEqual(likesOf(list(tasted)), ['하이네켄', '메이커스 마크', '라가불린 16년']);
  assert.deepEqual(likesOf(list(tasted, { likes })), ['라가불린 16년', '하이네켄', '메이커스 마크']);
  const from = deal(list(tasted, { likes }), 10).map((x) => displayName(x.like));
  assert.deepEqual(from.slice(0, 4), ['라가불린 16년', '라가불린 16년', '하이네켄', '메이커스 마크']);
  const both = deal(list(tasted, { likes: { ...likes, ...said({ '메이커스 마크': 'like' }) } }), 3).map((x) => displayName(x.like));
  assert.deepEqual(both, ['메이커스 마크', '라가불린 16년', '메이커스 마크'], '좋아하는 술끼리는 번갈아');
});

test('관심에 담은 술과 비슷하면 앞으로, 추천에서 뺀 술과 비슷하면 뒤로 — 무엇이 비슷한지는 바뀌지 않는다', () => {
  for (const ko of ['글렌피딕 12년', '하이네켄', '메이커스 마크']) {
    const tasted = taken(ko), near = (opts) => list(tasted, opts)[0].near.map((d) => d.id), base = near(), sorted = (x) => [...x].sort();
    for (const id of base) for (const opts of [{ wanted: new Set([id]) }, { hidden: new Set([id]) }]) assert.deepEqual(sorted(near(opts)), sorted(base), ko);
  }
});
