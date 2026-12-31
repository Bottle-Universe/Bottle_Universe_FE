// 탐색 탭의 목록 — 내 취향 맞춤 추천과 좋아하는 맛으로 찾은 술을 무엇으로, 왜 추천하는지, 길잡이가 이번 주에 권하는 술, 입문 바틀에 무엇이 있는지.
// 무엇을 닮았다고 하는지는 alike.test.mjs, 점수표는 scores.test.mjs. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { nameKey } from '../../src/data/localNames.ts';
import { displayName } from '../../src/data/names.ts';
import { BASIC_CATS, SHOW, basicSections, pickSections, tasteRows, weekRows } from '../../src/data/bottleGuide.ts';
import { WEEK_FAMILIES } from '../../src/data/quests.ts';
import { brandOf } from '../../src/data/alike.ts';
import { CLEAR, meets, scored, scoredOf, startling } from '../../src/data/scores.ts';
import { FAMILIAR } from '../../src/data/starter.ts';
import { TASTES, plain, tasteName } from '../../src/data/tastes.ts';
import { FLAVOR_AXES } from '../../src/reviews/axes.ts';
import { josa, setLang } from '../../src/i18n/index.ts';

beforeEach(() => setLang('ko'));
afterEach(() => setLang('en'));

const TRIPLES = TASTES.flatMap((a, i) => TASTES.slice(i + 1).flatMap((b, j) => TASTES.slice(i + j + 2).map((c) => [a, b, c])));
const NEW = { hidden: new Set(), tasted: [] }; // 기록도 숨긴 술도 없는 사람
const PICKS = ['sweet', 'fruity', 'floral_herbal'];
const drinks = new Map(FAMILIAR.map((d) => [d.id, d])), clear = (id, t) => scoredOf(id).v[FLAVOR_AXES.indexOf(t)] >= CLEAR;
const idsOf = (sections) => sections.flatMap((s) => s.rows.map((r) => r.drink.id));
const record = (d, id = d.id, at = 1) => ({ id, ...d.names, cat: d.cat, cl: d.cl, abv: d.abv, iso: d.iso, at });
const after = (...ids) => ({ hidden: new Set(), tasted: ids.map((id, i) => record(drinks.get(id), id, 100 - i)) }); // 앞에 적은 술을 가장 최근에 마셨다
const LAGAVULIN = 'whisky_wp_0293', HEINEKEN = 'beer_1185', MAKERS = 'whisky_wp_0329';

// ── 좋아하는 맛으로 찾은 술 ──
test('어떤 셋을 골라도 고른 맛이 둘은 뚜렷한 술 열 병 — 고른 맛은 저마다 접힌 세 줄 안에 나오고, 한 주종이나 한 브랜드로 쏠리지 않고, 놀랄 술은 없다', () => {
  assert.equal(TRIPLES.length, 220);
  let easy = 0;
  for (const picks of TRIPLES) {
    const rows = tasteRows(picks), at = picks.join(), top = rows.slice(0, SHOW);
    assert.equal(new Set(rows.map((r) => r.drink.id)).size, 10, at);
    assert.equal(new Set(rows.map((r) => brandOf(r.drink.names))).size, 10, `${at} 브랜드`);
    for (const r of rows) assert.ok(meets(scoredOf(r.drink.id), picks).count >= 2 && !startling(scoredOf(r.drink.id), picks), `${at} ${displayName(r.drink.names)}`);
    assert.ok(new Set(rows.map((r) => r.drink.cat)).size >= 2, `${at} 주종`);
    for (const t of picks) assert.ok(top.some((r) => clear(r.drink.id, t)), `${at} 에서 ${t}`);
    easy += top.filter((r) => scoredOf(r.drink.id).lead >= 3).length;
  }
  assert.ok(easy >= TRIPLES.length * SHOW * 0.9, `접힌 세 줄은 대개 구하기 쉬운 술 ${easy}`);
  // 고른 맛이 나는 이름난 술을 이미 마셨어도
  const picks = ['sweet', 'nutty_roasted', 'peat_smoky'], had = new Set(tasteRows(picks).map((r) => r.drink.id)), next = tasteRows(picks, (d) => had.has(d.id));
  assert.ok(next.length === 10 && picks.every((t) => next.slice(0, SHOW).some((r) => clear(r.drink.id, t))), next.map((r) => displayName(r.drink.names)).join());
});

test('까닭 — 뚜렷한 맛을 넷까지 적되 고른 맛을 앞에 두고 그 맛만 색을 입힌다', () => {
  for (const picks of TRIPLES.filter((_, i) => i % 5 === 0)) for (const { drink, why } of tasteRows(picks)) {
    const said = plain(why).split(', '), mine = why.filter((w) => typeof w !== 'string').map((w) => w.taste);
    assert.ok(said.length >= 2 && said.length <= 4, plain(why));
    assert.deepEqual([...mine].sort(), picks.filter((t) => clear(drink.id, t)).sort(), `${displayName(drink.names)} ${plain(why)}`);
    assert.deepEqual(said.slice(0, mine.length), mine.map(tasteName), '고른 맛이 앞에');
  }
  setLang('en');
  const [{ why }] = tasteRows(PICKS);
  assert.match(plain(why), /^[A-Z][a-z &]+(, [a-z &]+)+$/);
});

// ── 두 묶음 ──
test('기록과 고른 맛이 있으면 두 묶음 — 내 취향 맞춤 추천, 좋아하는 맛으로 찾은 술. 저마다 열 병까지, 같은 술은 한 번만', () => {
  const list = pickSections(PICKS, after(LAGAVULIN, HEINEKEN)), [drunk, taste] = list;
  assert.deepEqual(list.map((s) => [s.key, s.title, s.note]), [['drunk', '내 취향 맞춤 추천', '좋아요를 누르면 그 술을 기반으로 추천해요'], ['taste', '좋아하는 맛으로 찾은 술', '고른 맛 · 단맛, 과일향, 꽃·허브']]);
  assert.deepEqual(drunk.rows.slice(0, 2).map((r) => r.why[0]), [{ drank: '라가불린 16년' }, { drank: '하이네켄' }], '드신 술마다 하나씩, 최근에 드신 술부터. 그 이름만 색을 입힌다');
  assert.match(plain(drunk.rows[0].why), /^라가불린 16년처럼 .*스모키(하고|해요)/, '무엇이 닮았는지');
  assert.ok(drunk.rows.every((r) => /(처럼 .+요|[과와] 비슷해요)$/.test(plain(r.why))), drunk.rows.map((r) => plain(r.why)).join());
  const ids = idsOf(list);
  assert.equal(new Set(ids).size, ids.length, `${ids}`);
  assert.deepEqual([drunk.rows.length, taste.rows.length], [10, 10]);
  assert.ok(!ids.includes(LAGAVULIN) && !ids.includes(HEINEKEN), '이미 드신 술은 권하지 않는다');
  setLang('en');
  const en = pickSections(PICKS, after(MAKERS));
  assert.deepEqual(en.map((s) => [s.title, s.note]), [['Picked for your taste', 'Like a bottle and I’ll base these on it'], ['Found by flavor', 'Your flavors · Sweetness, fruit, flowers & herbs']]);
  assert.match(plain(en[0].rows[0].why), /^[A-Z][a-z-]+( and [a-z-]+)?, like Maker[’']s Mark$/);
  assert.ok(en.flatMap((s) => s.rows).every((r) => !/[가-힣]/.test(displayName(r.drink.names) + plain(r.why))));
});

test('내 취향 맞춤 추천은 좋아요한 술로만 고르고, 부제목에 그렇게 적는다. 그것만으로 보이는 줄을 못 채우면 드신 술도 함께 보고, 그것도 적는다', () => {
  const like = (...ids) => Object.fromEntries(ids.map((id) => [id, 'like'])), all = after(HEINEKEN, MAKERS, LAGAVULIN);
  const see = (known) => { const [s] = pickSections(PICKS, known); return [s.note, new Set(s.rows.map((r) => r.why[0].drank)), s.rows.length]; };
  const [none, any] = see(all);
  assert.deepEqual([none, any.size], ['좋아요를 누르면 그 술을 기반으로 추천해요', 3], '아직 없으면 드신 술 모두로');
  const [note, from, many] = see({ ...all, likes: like(LAGAVULIN) });
  assert.deepEqual([note, [...from]], ['좋아요를 누른 술을 기반으로 추천해요', ['라가불린 16년']], '가장 오래전에 드셨어도');
  assert.ok(many >= SHOW);
  assert.deepEqual([...see({ ...all, likes: like(LAGAVULIN, HEINEKEN) })[1]].sort(), ['라가불린 16년', '하이네켄']);
  // 좋아요한 술과 닮은 술이 셋보다 적게 남으면
  const smoky = scored().filter((s) => s.v[FLAVOR_AXES.indexOf('peat_smoky')] >= 3.5), hidden = new Set(smoky.slice(1).map((s) => s.id));
  const [both, mixed] = see({ ...all, hidden, likes: like(LAGAVULIN) });
  assert.equal(both, '좋아요를 누른 술과 드신 술을 기반으로 추천해요');
  assert.ok(mixed.has('라가불린 16년') && mixed.has('하이네켄'), `${[...mixed]}`);
  setLang('en');
  assert.equal(see({ ...all, likes: like(LAGAVULIN) })[0], 'Based on bottles you liked');
});

test('하나만 알면 그 묶음만. 아직 아무것도 모르거나 앱이 모르는 술만 드셨으면 두루 좋은 술을 까닭과 함께', () => {
  const keys = (picks, known) => pickSections(picks, known).map((s) => [s.key, s.rows.length]);
  assert.deepEqual(keys(PICKS, NEW), [['taste', 10]]);
  assert.deepEqual(keys([], after(LAGAVULIN)), [['drunk', 10]]);
  const odd = { hidden: new Set(), tasted: [{ id: 'x', n: 'Mystery Spirit', nk: null, ne: null, cat: 'whisky', cl: 'light', abv: 40, iso: null, at: 1 }] };
  assert.deepEqual(keys(PICKS, odd), [['taste', 10]], '비슷하다고 말할 수 없으면 묶음을 만들지 않는다');
  for (const known of [NEW, odd]) {
    const [first, more] = pickSections([], known);
    assert.deepEqual([first.key, first.title, first.rows.length, more], ['first', '이런 술은 어때요?', 10, undefined]);
    assert.equal(new Set(first.rows.map((r) => plain(r.why))).size, 10, '까닭이 저마다 다르다');
    assert.deepEqual(new Set(first.rows.map((r) => r.drink.cat)), new Set(BASIC_CATS));
  }
});

test('까닭에 적는 이름 — 산지와 빈티지는 빼고, 너무 길면 줄인다. 닮은 맛을 짚을 수 없으면 비슷하다고만 하고, 조사는 읽는 소리에 맞춘다', () => {
  const rows = (r) => pickSections([], { hidden: new Set(), tasted: [{ nk: null, ne: null, iso: null, at: 1, sub: '', abv: 13, ...r }] })[0].rows, said = (r) => rows(r)[0].why[0].drank;
  const wine = (n, sub, nk = null) => said({ id: 'w', n, nk, sub, cat: 'wine', cl: 'red' });
  assert.equal(wine('Achaval-Ferrer 2015 Malbec (Mendoza)', 'Malbec'), 'Achaval-Ferrer Malbec');
  assert.equal(said({ id: 'b', n: 'Stone IPA', sub: 'American IPA', cat: 'beer', cl: 'hoppy', abv: 6.9 }), 'Stone IPA');
  assert.equal(said({ id: 's', n: 'x', nk: '포로지스 싱글 배럴 (한정판)', sub: 'Bourbon', cat: 'whisky', cl: 'light', abv: 50 }), '포로지스 싱글 배럴');
  const long = wine('A 2012 Cabernet Sauvignon (Napa Valley)', 'Cabernet Sauvignon', '샤토 무엇이든 아주 긴 이름의 그랑 크뤼 카베르네 소비뇽 2012');
  assert.match(long, /^샤토 무엇이든 아주 긴 이름의 [가-힣 ]*…$/);
  assert.ok(long.length <= 25, long);
  const all = FAMILIAR.flatMap((d) => rows(record(d))), vague = all.filter((r) => plain(r.why).endsWith('비슷해요'));
  for (const { why: [{ drank }, rest] } of vague) assert.equal(rest, `${josa(drank, '과', '와')} 비슷해요`, drank);
  assert.ok(vague.length > 5 && vague.length < all.length * 0.15, `까닭을 짚지 못한 줄 ${vague.length}/${all.length}`);
});

test('추천에서 뺀 술과 이미 드신 술은 두 묶음 어디에도 없다 — 도감의 id 가 달라도. 빈자리는 다른 술로 채운다', () => {
  const before = pickSections(PICKS, after(LAGAVULIN)), [a, b] = [before[0].rows[0].drink, before[1].rows[0].drink];
  const known = { hidden: new Set([a.id]), tasted: [...after(LAGAVULIN).tasted, record(b, 'scan_9', 1)] }, next = pickSections(PICKS, known);
  assert.ok(![a.id, b.id, LAGAVULIN].some((id) => idsOf(next).includes(id)), `${idsOf(next)}`);
  assert.equal(next[1].rows.length, 10);
  assert.ok(next.flatMap((s) => s.rows).every((r) => !r.had));
  for (const picks of [PICKS, []]) assert.deepEqual(pickSections(picks, { hidden: new Set(scored().map((x) => x.id)), tasted: after(LAGAVULIN).tasted }), [], '모두 빼도 오류 없이 빈 목록');
});

test('접힌 채로 보이는 맨 앞 셋 — 비슷한 술 셋은 언제나 가장 가까운 술이고, 나머지 줄 때문에 고른 맛의 좋은 술이 밀려나지 않는다', () => {
  for (const id of [LAGAVULIN, HEINEKEN, MAKERS, 'wine_114347', 'sake_0474']) for (const picks of TRIPLES.filter((_, i) => i % 7 === 0)) {
    const known = after(id), [drunk, taste] = pickSections(picks, known), at = `${displayName(drinks.get(id).names)} ${picks}`;
    const front = drunk.rows.slice(0, SHOW).map((r) => r.drink.id);
    assert.deepEqual(front, pickSections([], known)[0].rows.slice(0, SHOW).map((r) => r.drink.id), `${at} 맛을 골라도 그대로`);
    assert.deepEqual(taste.rows.map((r) => r.drink.id), tasteRows(picks, (d) => d.id === id || front.includes(d.id)).map((r) => r.drink.id), at);
  }
});

test('같은 것을 다시 물으면 기억해 둔 답을 그대로 준다. 기록·좋아요·뺀 술·관심·리뷰 점수·고른 맛·언어 가운데 하나라도 바뀌면 다시 고른다', () => {
  const base = { ...after(LAGAVULIN, HEINEKEN, MAKERS), likes: { [LAGAVULIN]: 'like' }, wanted: new Set(['wine_114347']), rated: new Map() }, said = (s) => JSON.stringify(s);
  const first = pickSections(PICKS, base), was = said(first), top = first[0].rows[0].drink;
  assert.equal(pickSections([...PICKS], { ...base, tasted: base.tasted.slice(), hidden: new Set(), wanted: new Set(base.wanted) }), first, '화면이 새로 담아 와도 내용이 같으면 같은 답');
  const sweet = Object.fromEntries(FLAVOR_AXES.map((a) => [a, a === 'sweet' ? 10 : 0]));
  const changes = {
    기록: [PICKS, { ...base, tasted: [...base.tasted, record(top, 'scan_1')] }], 취소: [PICKS, { ...base, tasted: base.tasted.slice(1) }], 좋아요: [PICKS, { ...base, likes: { [HEINEKEN]: 'like' } }],
    '뺀 술': [PICKS, { ...base, hidden: new Set([top.id]) }], 관심: [PICKS, { ...base, wanted: new Set(['sake_0474', 'beer_07217', 'wine_124788']) }], '리뷰 점수': [PICKS, { ...base, rated: new Map([[LAGAVULIN, sweet]]) }],
    '고른 맛': [['peat_smoky', 'spicy', 'body'], base],
  };
  for (const [what, ask] of Object.entries(changes)) assert.notEqual(said(pickSections(...ask)), was, what);
  setLang('en');
  assert.match(pickSections(PICKS, base)[0].title, /^Picked/);
  setLang('ko');
  assert.equal(said(pickSections(PICKS, base)), was, '되돌리면 처음과 같은 답');
});

test('입문 바틀과 아무것도 모를 때 권하는 술은 모두 앱이 이름을 아는 술이다', () => {
  const ids = [...idsOf(basicSections(NEW)), ...idsOf(pickSections([], NEW))];
  assert.deepEqual(ids.filter((id) => !drinks.has(id)), []);
});

// ── 입문 ──
test('입문 바틀 — 주종마다 다섯. 이름과 까닭이 두 언어로 있고, 고른 맛과 상관없다', () => {
  for (const lang of ['ko', 'en']) {
    setLang(lang);
    const list = basicSections(NEW), rows = list.flatMap((s) => s.rows);
    assert.deepEqual(list.map((s) => [s.key, s.rows.length]), BASIC_CATS.map((c) => [c, 5]));
    assert.equal(new Set(rows.map((r) => nameKey(r.drink.names))).size, 20, '같은 술은 한 번만');
    for (const s of list) {
      assert.ok(s.title && s.note.endsWith('.'));
      for (const r of s.rows) {
        assert.equal(r.drink.cat, s.key);
        assert.match(displayName(r.drink.names), lang === 'ko' ? /[가-힣]/ : /^[^가-힣]+$/, r.drink.id);
        assert.match(plain(r.why), lang === 'ko' ? /[가-힣]요\.$/ : /^[A-Z][^가-힣]+\.$/, r.drink.id);
      }
      // 도수를 아는 주종은 약한 술부터
      if (s.key !== 'sake') s.rows.slice(1).forEach((r, i) => assert.ok(s.rows[i].drink.abv <= r.drink.abv, r.drink.id));
    }
  }
});

test('입문 바틀 — 한 주종만 골라 보고, 숨긴 술은 빼고, 마셔 본 술은 끝으로', () => {
  assert.deepEqual(basicSections(NEW, 'whisky').map((s) => s.key), ['whisky']);
  const [jameson, fiddich] = basicSections(NEW, 'whisky')[0].rows.map((r) => r.drink);
  const [s] = basicSections({ hidden: new Set([jameson.id]), tasted: [record(fiddich, 'whisky_wp_0212')] }, 'whisky');
  assert.equal(s.rows.length, 4);
  assert.deepEqual([s.rows.at(-1).drink.id, s.rows.at(-1).had], [fiddich.id, true]);
  const beers = basicSections(NEW, 'beer')[0].rows.map((r) => r.drink.id);
  assert.deepEqual(basicSections({ hidden: new Set(beers), tasted: [] }).map((x) => x.key), ['wine', 'sake', 'whisky'], '남은 술이 없는 주종은 묶음째 뺀다');
});

// ── 길잡이가 이번 주에 권하는 술 ──
test('이번 주에 권하는 술 — 그 향미나 주종만, 고른 맛이 나는 술부터. 마셔 본 술은 끝에 표시하고 추천에서 뺀 술은 빼서', () => {
  for (const [want, ok] of [...WEEK_FAMILIES.map((cl) => [{ cl }, (d) => d.cl === cl]), ...BASIC_CATS.map((cat) => [{ cat }, (d) => d.cat === cat])]) {
    const rows = weekRows(want, [], NEW), at = JSON.stringify(want);
    assert.ok(rows.length >= 5 && rows.length <= 10 && rows.every((r) => ok(r.drink)), `${at} ${rows.length}`);
    assert.equal(new Set(rows.map((r) => r.drink.id)).size, rows.length, at);
    assert.ok(rows.every((r) => /[가-힣]/.test(displayName(r.drink.names))), `${at} 이름을 아는 술만`);
  }
  const picks = ['fruity', 'nutty_roasted', 'oak_vanilla'], fit = (r) => meets(scoredOf(r.drink.id), picks).count, rows = weekRows({ cat: 'wine' }, picks, NEW);
  rows.slice(1).forEach((r, i) => assert.ok(fit(rows[i]) >= fit(r), `${r.drink.id}`));
  const [first, second] = rows.map((r) => r.drink), next = weekRows({ cat: 'wine' }, picks, { hidden: new Set([second.id]), tasted: [record(first)] });
  assert.ok(!next.some((r) => r.drink.id === second.id));
  const at = next.findIndex((r) => r.had);
  assert.ok(at < 0 || next.slice(at).every((r) => r.had), '마셔 본 술 뒤에 새로운 술이 오지 않는다');
  // 고른 맛이 셰리·포트에 더 잘 맞아도 화이트·레드 와인을 먼저
  for (const cl of ['white', 'red']) {
    const kinds = weekRows({ cl }, ['sweet', 'oak_vanilla', 'nutty_roasted'], NEW).map((r) => r.drink.kind), sweet = kinds.indexOf('dessert');
    assert.ok(kinds[0] !== 'dessert' && (sweet < 0 || kinds.slice(sweet).every((k) => k === 'dessert')), `${cl} ${kinds}`);
  }
});
