// 좋아요한 술과 닮은 술(src/data/alike.ts) — 무엇을 권하고 무엇을 권하지 않는지, 술이 여럿이면 어떻게 나누는지, 내 답(관심·추천에서 빼기·리뷰 점수)이 어떻게 반영되는지.
// 두 술이 닮은 정도는 scores.test.mjs, 화면의 두 묶음으로 나오는 모습은 bottle-guide.test.mjs. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { basesOf, brandOf, deal, nearTo } from '../../src/data/alike.ts';
import { displayName } from '../../src/data/names.ts';
import { drinkFrom, scored, scoredOf, traits } from '../../src/data/scores.ts';
import { FAMILIAR } from '../../src/data/starter.ts';
import { FLAVOR_AXES, emptyScores } from '../../src/reviews/axes.ts';
import { setLang } from '../../src/i18n/index.ts';

beforeEach(() => setLang('ko'));
afterEach(() => setLang('en'));

const name = (d) => displayName(d.names), none = () => false, of = (f, axis) => f.v[FLAVOR_AXES.indexOf(axis)];
const drink = (ko) => { const d = FAMILIAR.find((x) => name(x) === ko); assert.ok(d, ko); return d; };
const record = (d, over) => ({ id: d.id, ...d.names, cat: d.cat, cl: d.cl, abv: d.abv, iso: d.iso, at: 1, ...over });
const other = (n, cat, sub = '', over) => ({ id: `srv ${n}`, n, nk: null, ne: null, sub, cat, cl: 'light', abv: 40, iso: null, at: 1, ...over }); // 표에 없는 술
const taken = (...kos) => kos.map((ko, i) => record(drink(ko), { at: 9 - i })), said = (o) => Object.fromEntries(Object.entries(o).map(([ko, v]) => [drink(ko).id, v]));
const offOf = (tasted) => (d) => tasted.some((r) => r.id === d.id);
// 그 기록과 내 답으로 고른 목록
const picks = (tasted, opts, max = 10) => deal(nearTo(basesOf(tasted, opts), opts), max, offOf(tasted));
const from = (rows) => rows.map((x) => displayName(x.base.names));

// ── 무엇을 권하는지 ──
test('앱이 아는 술마다 — 열 병을 채우고, 자신이나 놀랄 술은 권하지 않고, 다른 주종은 함께 나는 맛을 짚을 수 있을 때만', () => {
  for (const d of FAMILIAR) {
    const rows = picks([record(d)]), base = scoredOf(d.id);
    assert.equal(rows.length, 10, name(d));
    assert.equal(new Set(rows.map((x) => brandOf(x.drink.names))).size, 10, `${name(d)} 한 브랜드는 한 병만`);
    for (const { drink: o, taste } of rows) {
      const at = `${name(d)} → ${name(o)}`;
      assert.ok(o.id !== d.id, at);
      if (of(base, 'peat_smoky') < 3) assert.ok(of(taste, 'peat_smoky') < 5, `${at} 뜻밖의 연기 향`);
      if (base.bold !== 'hop') assert.notEqual(taste.bold, 'hop', `${at} 뜻밖의 강한 홉`);
      if (o.cat !== d.cat) assert.ok(traits(base, taste).some((t) => !t.low), `${at} 왜 닮았는지`);
    }
  }
});

test('널리 마시는 술의 닮은 술 — 성격이 같은 술이 앞에 온다', () => {
  const same = (ko) => { const d = drink(ko); return nearTo(basesOf([record(d)]))[0].near.filter((x) => x.s.cat === d.cat && x.s.id !== d.id).slice(0, 5).map((x) => x.s); }; // 같은 주종에서 가장 가까운 다섯
  for (const s of same('라가불린 16년')) assert.ok(of(s, 'peat_smoky') >= 3.5, name(drinkFrom(s)));
  for (const s of same('클라우디 베이 소비뇽 블랑')) assert.ok(of(s, 'acidity') >= 6 && drinkFrom(s).cl !== 'red', name(drinkFrom(s)));
  for (const s of same('기네스 엑스트라 스타우트')) assert.ok(of(s, 'nutty_roasted') >= 5, name(drinkFrom(s)));
  assert.ok(same('메이커스 마크').filter((s) => of(s, 'oak_vanilla') >= 6).length >= 4);
  assert.ok(same('하이네켄').every((s) => drinkFrom(s).cl === 'lager' || of(s, 'body') < 4), same('하이네켄').map((s) => name(drinkFrom(s))).join());
});

// 전문 매체가 "이 술을 좋아하면 이 술"이라고 이은 다른 주종의 짝(Whisky Advocate·Chowhound·Unicorn Auctions·The Whisky Club·Flaviar·Time Out·Decanter). [좋아하는 술, 권할 주종, 맞는 술]
const PEAT = ['whisky_wp_0293', 'whisky_wd_0162', 'whisky_wd_0163', 'whisky_wp_0395'], BOURBON = ['whisky_wp_0329', 'whisky_wp_0113', 'whisky_wp_0429', 'whisky_wp_0152'];
const SHERRY = ['whisky_wd_0695', 'whisky_wp_0198', 'whisky_0396', 'whisky_wp_0204', 'whisky_wd_0547'], FORTIFIED = ['wine_037440', 'wine_087743', 'wine_038911', 'wine_005240'];
const PAIRS = [
  [PEAT, 'beer', ['beer_1492']], [BOURBON, 'beer', ['beer_2491', 'beer_2490', 'beer_24288', 'beer_0290']], [SHERRY, 'wine', FORTIFIED],
  [FORTIFIED, 'whisky', [...SHERRY, 'whisky_wd_0230', 'whisky_wd_0084', 'whisky_wp_0280', 'whisky_wd_0472', 'whisky_0984', 'whisky_wd_0582', 'whisky_1023', 'whisky_1264']],
  [['wine_092651', 'wine_094598', 'wine_035118', 'wine_049252'], 'whisky', [...BOURBON, 'whisky_wp_0438', 'whisky_wd_0697']],
  [['sake_0474', 'sake_0074', 'sake_0081', 'sake_0015'], 'wine', ['wine_124788', 'wine_107715', 'wine_030728', 'wine_020171', 'wine_095069', 'wine_088077', 'wine_064192', 'wine_016172', 'wine_098238']],
];
test('전문가가 이은 다른 주종의 짝을 셋에 둘은 찾는다', () => {
  const all = PAIRS.flatMap(([likes, cat, ok]) => likes.map((id) => [id, cat, ok]));
  const hit = all.filter(([id, cat, ok]) => nearTo(basesOf([record(drinkFrom(scoredOf(id)))]))[0].near.filter((x) => x.s.cat === cat).slice(0, 3).some((x) => ok.includes(x.s.id)));
  assert.ok(hit.length >= (all.length * 2) / 3, `${hit.length}/${all.length}`);
});

test('표에 없는 술도 스타일을 알면 그 스타일로 고른다. 짐작할 길이 없는 술로는 권하지 않는다', () => {
  const smoky = picks([other('Kilchoman Something New', 'whisky', 'Single Malt Scotch')]);
  assert.ok(smoky.length === 10 && smoky.filter((x) => of(x.taste, 'peat_smoky') >= 3.5).length === 10);
  assert.ok(picks([other('Hop Bomb IPA', 'beer', 'American IPA')]).filter((x) => x.drink.cat === 'beer').every((x) => x.taste.bold !== 'sour'));
  assert.deepEqual(basesOf([other('Mystery Spirit', 'whisky'), other('山田錦', 'sake')]), []);
  assert.deepEqual([nearTo([]), deal([], 10, none)], [[], []]);
});

// ── 술이 여럿일 때 ──
test('좋아요한 술부터, 그 안에서는 최근에 마신 술부터. 같은 술을 두 번 기록했으면 한 번만, 스무 병까지', () => {
  const [lagavulin, makers, heineken] = ['라가불린 16년', '메이커스 마크', '하이네켄'].map(drink);
  const tasted = [record(lagavulin, { at: 1 }), record(makers, { at: 3 }), record(heineken, { at: 2 }), record(makers, { id: 'scan_2', at: 4, nk: null }), other('Mystery Spirit', 'whisky', '', { at: 9 })], names = (o) => basesOf(tasted, o).map((b) => displayName(b.names));
  assert.deepEqual(names(), ['메이커스 마크', '하이네켄', '라가불린 16년'], '이름은 아는 만큼 채워서');
  assert.deepEqual(names({ likes: said({ '라가불린 16년': 'like' }) }), ['라가불린 16년', '메이커스 마크', '하이네켄']);
  assert.deepEqual(basesOf(tasted, { likes: said({ '하이네켄': 'like' }) }).map((b) => b.loved), [true, false, false]);
  assert.equal(basesOf(FAMILIAR.map((d, i) => record(d, { at: i }))).length, 20);
});

test('술마다 돌아가며 하나씩. 좋아요한 술과 드신 술을 함께 볼 때는 좋아요한 술을 두 번씩', () => {
  const kos = ['라가불린 16년', '하이네켄', '닷사이', '클라우디 베이 소비뇽 블랑'], rows = from(picks(taken(...kos)));
  assert.deepEqual(rows.slice(0, 4), kos, '최근에 마신 술부터 하나씩');
  const count = Object.groupBy(rows, (x) => x);
  for (const ko of kos) assert.ok(count[ko].length >= 2 && count[ko].length <= 3, `${ko} ${count[ko].length}`);
  assert.deepEqual(from(picks(taken(...kos), { likes: said({ '닷사이': 'like' }) })).slice(0, 5), ['닷사이', '닷사이', '라가불린 16년', '하이네켄', '클라우디 베이 소비뇽 블랑']);
});

test('세 줄에 하나는 다른 주종에서 — 술의 수가 3의 배수여도 늘 같은 술의 차례가 되지 않는다', () => {
  let crossed = 0;
  for (const d of FAMILIAR) crossed += picks([record(d)], {}, 3).some((x) => x.drink.cat !== d.cat);
  assert.ok(crossed >= FAMILIAR.length * 0.75, `다른 주종이 섞인 술 ${crossed}/${FAMILIAR.length}`);
  const rows = picks(taken('라가불린 16년', '기네스 엑스트라 스타우트', '닷사이'));
  const own = new Set(rows.filter((x) => x.drink.cat !== x.base.cat).map((x) => displayName(x.base.names)));
  assert.ok(rows.filter((x) => x.drink.cat !== x.base.cat).length >= 3 && own.size >= 2, `${[...own]}`);
});

test('다른 묶음에 있는 술과 권하지 않을 술은 빼고, 빈자리는 그다음으로 닮은 술로 채운다', () => {
  const tasted = taken('라가불린 16년', '아드벡 10년', '하이네켄'), list = nearTo(basesOf(tasted)), all = deal(list, 10, offOf(tasted)), [first] = all;
  assert.deepEqual(deal(list, 2, offOf(tasted)).map((x) => x.drink.id), all.slice(0, 2).map((x) => x.drink.id));
  for (const next of [deal(list, 10, offOf(tasted), new Set([first.drink.id])), deal(list, 10, (d) => d.id === first.drink.id || offOf(tasted)(d))]) {
    assert.ok(next.length === 10 && !next.some((x) => x.drink.id === first.drink.id) && displayName(next[0].base.names) === '라가불린 16년');
  }
  assert.deepEqual(deal(list, 10, () => true), []);
});

test('비슷하게 닮았으면 사진이 있고 구하기 쉬운 술 먼저 — 앞의 세 병은 대개 그런 술이다', () => {
  const top = FAMILIAR.flatMap((d) => picks([record(d)], {}, 3)), easy = top.filter((x) => scoredOf(x.drink.id).lead >= 3);
  assert.ok(easy.length >= top.length * 0.8, `${easy.length}/${top.length}`);
  assert.ok(new Set(FAMILIAR.flatMap((d) => picks([record(d)]).map((x) => x.drink.id))).size > 150, '그래도 늘 같은 몇 병만 나오지는 않는다');
});

// ── 내 답 ──
test('관심에 담은 술과 비슷하면 앞으로, 추천에서 뺀 술과 비슷하면 뒤로 — 무엇이 닮았는지는 바뀌지 않는다', () => {
  for (const ko of ['글렌피딕 12년', '하이네켄', '메이커스 마크']) {
    const order = (opts) => nearTo(basesOf(taken(ko)), opts)[0].near.map((x) => x.s.id), base = order(), smoky = drink('라가불린 16년').id;
    for (const opts of [{ wanted: new Set([smoky]) }, { hidden: new Set([smoky]) }, { wanted: new Set(['모르는 id']) }]) assert.deepEqual([...order(opts)].sort(), [...base].sort(), ko);
    // 순위가 그대로인 술은 있어도(닮은 술이 몇 병뿐이면) 거꾸로 움직이는 술은 없다
    const some = base.slice(0, 40), moved = some.map((id) => order({ wanted: new Set([id]) }).indexOf(id) - order({ hidden: new Set([id]) }).indexOf(id));
    assert.ok(moved.every((x) => x <= 0) && moved.filter((x) => x < 0).length >= some.length / 3, `${ko} ${moved}`);
  }
});

test('리뷰에 매긴 점수가 있으면 그 점수로 닮은 술을 찾는다', () => {
  const [r] = taken('글렌피딕 12년'), smoke = (rows, least) => rows.filter((x) => of(x.taste, 'peat_smoky') >= least).length;
  assert.equal(smoke(picks([r]), 5), 0);
  const rated = new Map([[r.id, { ...emptyScores(), peat_smoky: 9, nutty_roasted: 7, fruity: 2 }]]);
  assert.equal(smoke(picks([r], { rated }), 3.5), 10, '스모키했다고 적었으면 스모키한 술을');
  const odd = other('Mystery Spirit', 'whisky');
  assert.equal(basesOf([odd], { rated: new Map([[odd.id, { ...emptyScores(), sweet: 8, fruity: 8, body: 3 }]]) }).length, 1, '앱이 모르는 술도 내가 매긴 점수로');
});

test('이름의 첫 낱말을 브랜드로 본다 — 여러 집이 함께 쓰는 말로 시작하면 두 낱말까지', () => {
  const brand = (n) => brandOf({ n });
  assert.equal(brand('The Macallan 12 Double Cask'), brand('Macallan 18 Sherry Oak'));
  assert.notEqual(brand('Glen Moray Classic'), brand('Glen Grant 12'));
  assert.notEqual(brand('Château Margaux'), brand('Château Latour'));
  assert.ok(scored().every((s) => brandOf(drinkFrom(s).names)));
});
