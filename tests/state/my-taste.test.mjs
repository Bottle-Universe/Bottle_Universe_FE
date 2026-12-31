// 내 취향의 계산(src/data/myTaste.ts) — 무엇을 보고 어떻게 말하는지. 프로필 탭의 내 취향 카드와 내 우주 영상이 함께 쓴다. 실행: npm run test:state
import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { SIDES, basisOf, kindsOf, likeOf, ownOf, reach, say, shiftOf, showing, sidesOf, strongest, tasteOf, typeOf } from '../../src/data/myTaste.ts';
import { drinkFrom, scored } from '../../src/data/scores.ts';
import { setLang } from '../../src/i18n/index.ts';
import { FLAVOR_AXES, emptyScores } from '../../src/reviews/axes.ts';

beforeEach(() => setLang('ko'));
afterEach(() => setLang('en'));

const at = (a) => FLAVOR_AXES.indexOf(a), zero = () => FLAVOR_AXES.map(() => 0);
const dev = (over) => { const v = zero(); for (const [a, x] of Object.entries(over)) v[at(a)] = x; return v; };
// 표에서 고른 술의 기록
const drink = (s, n = 1) => { const d = drinkFrom(s); return { id: d.id, ...d.names, cat: d.cat, cl: d.cl, abv: d.abv, iso: d.iso, at: n }; };
const some = (n, ok) => scored().filter(ok).slice(0, n).map((s, i) => drink(s, i + 1));
const like = (...list) => Object.fromEntries(list.map((r) => [r.id, 'like']));
const own = (id, over, cat = 'whisky', n = 1) => ({ r: { id, cat, n: id, at: n }, f: { cat, v: zero(), dev: dev(over), size: [1, 1], bold: null } });

test('여섯 갈래 — 두 맛을 묶은 갈래는 더 두드러지는 쪽을 따른다. 뻗는 길이는 보통이 꼭 절반이고 1을 넘지 않는다', () => {
  assert.equal(SIDES.length, 6);
  assert.deepEqual(sidesOf(dev({ sweet: 2, fruity: -1, floral_herbal: 3, peat_smoky: 1, spicy: -4, oak_vanilla: 0.5, nutty_roasted: 0.2, body: -2 })), [2, 3, 0, 1, 0.5, -2]);
  assert.equal(strongest([2, 3, 0, 1, 0.5, -2]), 1);
  assert.equal(reach(0), 0.5);
  for (const d of [-20, -3, 3, 20]) assert.ok(reach(d) > 0 && reach(d) < 1, String(d));
  assert.ok(reach(1) > reach(0.5) && reach(-1) < reach(-0.5));
});

test('좋아요한 술이 셋이면 그 술들로, 모자라면 마신 술 모두로 본다. 주종을 고르면 그 안에서 다시 센다', () => {
  const list = [...some(4, (s) => s.cat === 'whisky'), ...some(3, (s) => s.cat === 'sake')], all = ownOf(list);
  assert.equal(all.length, 7);
  const two = tasteOf(all, like(list[0], list[1])), three = tasteOf(all, like(list[0], list[1], list[4]));
  assert.deepEqual([two.loved, two.base.length, basisOf(two)], [false, 7, '마신 술 7개 기준']);
  assert.deepEqual([three.loved, three.base.map((x) => x.r.id), basisOf(three)], [true, [list[0].id, list[1].id, list[4].id], '좋아요한 술 3개 기준']);
  const sake = tasteOf(all, like(list[0], list[1], list[4]), 'sake');
  assert.deepEqual([sake.loved, sake.mine.length, basisOf(sake)], [false, 3, '마신 사케 3개 기준']);
  assert.equal(tasteOf(all, {}, 'wine'), null);
  assert.equal(tasteOf([], {}), null);
  setLang('en');
  assert.deepEqual([basisOf(three), basisOf(sake), basisOf(tasteOf(all.slice(0, 1), {}))], ['3 drinks you liked', '3 sakes you’ve had', '1 drink you’ve had']);
});

test('한 병이 아주 두드러져도 취향을 통째로 끌고 가지 않는다', () => {
  const plain = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => own(id, { floral_herbal: 0.4, peat_smoky: -0.8 }, 'beer')), smoky = own('smoky', { peat_smoky: 8.2 }, 'beer');
  assert.equal(say(tasteOf([...plain, smoky], {})).full, '꽃·허브 향이 나는 술');
  assert.equal(say(tasteOf([plain[0], smoky, own('s2', { peat_smoky: 6 }, 'beer')], {})).full, '피트·스모크 향이 나는 술', '여러 병이면 말한다');
});

test('취향을 말로 — 두드러지는 향 하나와 혀로 느끼는 맛 둘까지. 두드러지지 않으면 말하지 않는다', () => {
  const both = (over, cat = null) => { const t = { dev: dev(over), cat }; setLang('en'); const en = say(t); setLang('ko'); return [say(t).full, say(t).short, en.full]; };
  assert.deepEqual(both({ oak_vanilla: 1.6, sweet: 1.2, body: 0.9 }), ['오크·바닐라 향이 나는\n달콤하고 묵직한 술', '달콤하고 묵직한 술', 'Sweet, full-bodied drinks\nwith oak & vanilla']);
  assert.deepEqual(both({ fruity: 0.9, body: -2, sweet: -1.1 }, 'sake'), ['과일향이 나는\n가볍고 드라이한 사케', '가볍고 드라이한 사케', 'Light-bodied, dry sakes\nwith fruit']);
  assert.deepEqual(both({ spicy: 1, acidity: 1.4 }), ['스파이시한 향이 나는\n새콤한 술', '새콤한 술', 'Tart drinks\nwith spice']);
  assert.deepEqual(both({ peat_smoky: 3 }, 'whisky'), ['피트·스모크 향이 나는 위스키', '피트·스모크 향이 나는 위스키', 'Whiskies with peat & smoke']);
  assert.deepEqual(both({ body: 1 }, 'beer'), ['묵직한 맥주', '묵직한 맥주', 'Full-bodied beers']);
  assert.deepEqual(both({ acidity: -2, sweet: 0.4, fruity: 0.1 }), ['맛이 두루 고른 술', '맛이 두루 고른 술', 'Evenly balanced drinks'], '산미가 약한 것은 말하지 않는다');
  assert.deepEqual([likeOf(5, 'whisky'), likeOf(1, null)], ['묵직한 위스키', '과일·꽃 향이 나는 술']);
  setLang('en');
  assert.deepEqual([likeOf(5, 'whisky'), likeOf(1, null)], ['Full-bodied whiskies', 'Fruity, floral drinks']);
});

test('취향의 이름 — 두드러지는 향이 이름이 되고 맛 하나가 앞에서 꾸민다. 향이 없으면 맛이 이름이 된다', () => {
  const both = (over) => { const t = { dev: dev(over) }; setLang('en'); const en = typeOf(t); setLang('ko'); return [typeOf(t), en]; };
  assert.deepEqual(both({ oak_vanilla: 1.6, sweet: 1.2, body: 0.9 }), ['달콤한 오크파', 'Sweet & oaky']);
  assert.deepEqual(both({ fruity: 0.9, body: -2, sweet: -1.1 }), ['가벼운 과일파', 'Light-bodied & fruity']);
  assert.deepEqual(both({ peat_smoky: 3 }), ['스모키파', 'Mostly smoky']);
  assert.deepEqual(both({ body: 2, sweet: 1 }), ['달콤한 묵직파', 'Full-bodied & sweet']);
  assert.deepEqual(both({ body: -1 }), ['산뜻파', 'Mostly light-bodied']);
  assert.deepEqual(both({ fruity: 0.1, acidity: -2 }), ['골고루파', 'All-rounder']);
});

test('주종마다 몇 병인지 — 많은 것부터 세고, 마신 적 없는 주종은 뺀다', () => {
  const of = (...cats) => kindsOf(cats.map((cat, i) => ({ id: `k${i}`, cat, n: 'k' }))).map((k) => [k.cat, k.n]);
  assert.deepEqual([of('beer', 'whisky', 'whisky', 'wine', 'whisky', 'wine'), of()], [[['whisky', 3], ['wine', 2], ['beer', 1]], []]);
});

test('그 맛이 나는 내 술 — 취향을 본 술부터, 두드러지는 순서로 셋까지. 그 맛이 나지 않는 술은 놓지 않는다', () => {
  const list = [own('a', { body: 0.6 }), own('b', { body: 3 }), own('c', { body: 1 }), own('d', { body: 0.2 }), own('e', { body: 9 }), own('f', { sweet: 2 })];
  const ids = (t, k) => showing(t, k).map((r) => r.id), body = SIDES.length - 1;
  assert.deepEqual(ids(tasteOf(list, {}), body), ['e', 'b', 'c']);
  assert.deepEqual(ids(tasteOf(list, { a: 'like', d: 'like', f: 'like' }), body), ['a', 'e', 'b'], '좋아요한 술이 앞에 온다');
  assert.deepEqual([ids(tasteOf(list, {}), 0), ids(tasteOf(list, {}), 2)], [['f'], []]);
});

test('내가 리뷰에 매긴 점수를 표보다 먼저 본다. 표에 없고 매기지도 않은 술은 세지 않는다', () => {
  const [r] = some(1, (s) => s.cat === 'whisky'), rated = new Map([[r.id, { ...emptyScores(), sweet: 10 }]]);
  assert.ok(ownOf([r], rated)[0].f.dev[at('sweet')] > ownOf([r])[0].f.dev[at('sweet')]);
  const unknown = { id: 'user:x', cat: 'whisky', cl: '없는 계열', n: '아무도 모르는 술', abv: null, at: 1 };
  assert.deepEqual(ownOf([unknown]), []);
  assert.equal(ownOf([unknown], new Map([['user:x', { ...emptyScores(), sweet: 7, body: 8, fruity: 2 }]])).length, 1);
});

test('취향 변화는 날짜를 아는 기록이 여섯은 있어야, 기록한 차례로 앞뒤 절반을 견주어 말한다', () => {
  const list = [[6, 'peat_smoky'], [5, 'peat_smoky'], [4, 'peat_smoky'], [1, 'sweet'], [2, 'sweet'], [3, 'sweet']].map(([n, a]) => own(`d${n}`, { [a]: 2 }, 'whisky', n));
  assert.deepEqual(shiftOf(list), { early: 0, late: 3 });
  assert.equal(shiftOf(list.slice(1)), null);
  assert.equal(shiftOf([...list.slice(1), own('x', { sweet: 2 }, 'whisky', 0)]), null, '날짜를 모르는 기록은 세지 않는다');
});
