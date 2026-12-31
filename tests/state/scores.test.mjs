// 향미 점수(src/data/scores.ts) — 앱에 담은 점수표가 온전한지, 마신 술의 맛을 어디서 가져오는지, 두 술이 닮았다는 것이 무엇인지.
// 점수가 쌓여 표를 다시 만들었을 때(scripts/build-scores.js) 추천이 이상해지지 않았는지도 여기와 alike.test.mjs 에서 확인한다. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { BU } from '../../src/data/bottles.ts';
import { styleOf } from '../../src/data/drinkStyle.ts';
import { nameKey } from '../../src/data/localNames.ts';
import { displayName } from '../../src/data/names.ts';
import { CLEAR, drinkFrom, flavorOf, likeness, meets, sameIn, scored, scoredOf, startling, strong, traits, warmScores } from '../../src/data/scores.ts';
import { FAMILIAR } from '../../src/data/starter.ts';
import { TASTES } from '../../src/data/tastes.ts';
import { FLAVOR_AXES, emptyScores } from '../../src/reviews/axes.ts';
import { setLang } from '../../src/i18n/index.ts';

beforeEach(() => setLang('ko'));
afterEach(() => setLang('en'));

const all = scored(), name = (x) => displayName((x.names ? x : drinkFrom(x)).names), of = (f, axis) => f.v[FLAVOR_AXES.indexOf(axis)];
const drink = (ko) => { const d = FAMILIAR.find((x) => name(x) === ko); assert.ok(d, ko); return d; }, score = (ko) => scoredOf(drink(ko).id);
const record = (d, over) => ({ id: d.id, ...d.names, cat: d.cat, cl: d.cl, abv: d.abv, iso: d.iso, at: 1, ...over });
const other = (n, cat, sub = '') => ({ id: `srv ${n}`, n, nk: null, ne: null, sub, cat, cl: 'light', abv: 40, iso: null, at: 1 }); // 표에 없는 술

// ── 점수표 ──
test('표의 술은 저마다 점수 열다섯 개와 이름, 앱에 있는 계열이 있다. 앱이 이름을 아는 술은 모두 들어 있다', () => {
  assert.equal(new Set(all.map((s) => s.id)).size, all.length);
  const count = Object.groupBy(all, (s) => s.cat);
  assert.ok(count.whisky.length > 1400 && count.wine.length > 1400 && count.beer.length >= 60 && count.sake.length >= 32, JSON.stringify(Object.entries(count).map(([c, l]) => [c, l.length])));
  for (const s of all) {
    const d = drinkFrom(s);
    assert.ok(s.v.length === FLAVOR_AXES.length && s.v.every((v) => v >= 0 && v <= 10) && Number.isInteger(s.lead), s.id);
    assert.ok(name(s) && d.cat === s.cat && BU.clusters[d.cl] && (d.abv === null || (d.abv > 0 && d.abv < 90)), `${s.id} ${d.cl} ${d.abv}`);
    assert.equal(drinkFrom(s), d, '다시 그려도 같은 물건이다');
  }
  assert.deepEqual(FAMILIAR.filter((d) => !scoredOf(d.id)).map(name), []);
});

test('리뷰에 이야기가 없던 연기 향과 탄산은 없는 것으로 채운다 — 스모키하지 않은 위스키, 거품 없는 와인', () => {
  for (const ko of ['글렌피딕 12년', '맥캘란 12년 셰리 오크', '메이커스 마크', '애버펠디 12년']) assert.ok(of(score(ko), 'peat_smoky') < 2.5, ko);
  for (const ko of ['라가불린 16년', '아드벡 10년', '탈리스커 10년']) assert.ok(of(score(ko), 'peat_smoky') >= 5, ko);
  const still = all.filter((s) => s.cat === 'wine' && drinkFrom(s).cl !== 'spark' && !['spark', 'sweet'].includes(styleOf({ cat: 'wine', ...drinkFrom(s).names })));
  assert.ok(still.length > 1000 && still.filter((s) => of(s, 'carbonation') >= 3).length < still.length * 0.03);
  const plain = all.filter((s) => s.cat === 'whisky' && of(s, 'peat_smoky') < 3);
  assert.ok(plain.length > 800, `연기 향이 없는 위스키 ${plain.length}`);
});

test('스타일은 세부 종류로 읽는다 — 양조장·통·재료 이름에 속지 않고, 서버가 한국어로 적은 종류도 같게. 홉이 강한 맥주는 IPA 와 미국식 페일 에일뿐', () => {
  const bold = (ko) => all.find((s) => name(s) === ko).bold;
  for (const ko of ['러시안 리버 플라이니 디 엘더', '시에라 네바다 페일 에일', '브루독 펑크 IPA']) assert.equal(bold(ko), 'hop', ko);
  for (const ko of ['라 쇼페', '듀벨', '오르발', '풀러스 런던 프라이드', '필스너 우르켈']) assert.equal(bold(ko), null, ko);
  const of = (cat, sub, n = 'x') => styleOf({ cat, sub, n });
  for (const [en, ko, style] of [
    ['American Pale Ale (APA)', '아메리칸 페일 에일', 'ipa'], ['Belgian IPA', '벨지안 IPA', 'ipa'], ['Belgian Strong Pale Ale', '벨지안 Strong 페일 에일', 'golden'], ['Pale Ale - Belgian', '페일 에일 - 벨지안', 'golden'], ['Blonde Ale - Belgian', '블론드 에일 - 벨지안', 'golden'],
    ['English Pale Ale', '잉글리시 페일 에일', 'bitter'], ['Belgian Strong Dark Ale', '벨지안 스트롱 다크 에일', 'dubbel'], ['Stout - American Imperial', '스타우트 - 아메리칸 임페리얼', 'imperial'], ['Irish Dry Stout', '아이리시 Dry 스타우트', 'stout'], ['Flanders Red Ale', '플랜더스 레드 에일', 'sour'],
    ['Smoke Porter', 'Smoke 포터', 'smoked'], ['Belgian Witbier', '벨지안 비트비어', 'wit'], ['European Dark Lager', '유러피안 Dark 라거', 'dark'], ['German Kölsch', '저먼 쾰쉬', 'lager'], ['American Brown Ale', '아메리칸 브라운 에일', null],
  ]) assert.deepEqual([of('beer', en), of('beer', ko)], [style, style], en);
  assert.equal(of('beer', 'American Pale Ale (APA)', 'Russian Imperial Porter Brewing With Oats'), 'ipa', '이름보다 종류가 먼저');
  assert.deepEqual([of('beer', '', 'Some Hazy IPA'), of('beer', 'Fruit and Field Beer', 'Cherry Lambic')], ['ipa', 'sour'], '종류로 모르면 이름으로');
  assert.deepEqual([of('whisky', 'Single Malt Scotch', 'Glenfiddich 21 Caribbean Rum Finish'), of('whisky', 'Single Malt Scotch', 'Glenlivet Bourbon Cask'), of('whisky', 'Bourbon', 'Barrell Craft Spirits'), of('whisky', 'Aged Rum', 'Zacapa 23')], ['light', 'light', 'bourbon', null]);
  assert.deepEqual([of('wine', 'Rosé'), of('wine', '로제'), of('wine', 'Pinot Noir', 'Some Pinot Noir Rosé')], ['rose', 'rose', 'rose']);
});

// ── 마신 술의 맛 ──
test('같은 술이면 id 나 적힌 이름이 조금 달라도 표의 점수로 본다', () => {
  for (const d of FAMILIAR) assert.equal(flavorOf(record(d)), scoredOf(d.id), name(d));
  assert.deepEqual(flavorOf(record(drink('라가불린 16년'), { id: 'scan_1', nk: null, cl: 'light' })).v, score('라가불린 16년').v);
  assert.deepEqual(flavorOf(other('Cloudy Bay 2019 Sauvignon Blanc (Marlborough)', 'wine', 'Sauvignon Blanc')).v, score('클라우디 베이 소비뇽 블랑').v, '빈티지와 산지가 더 적혀 있어도');
  // 앱이 이름을 따로 적어 두지 않은 술도 이름으로 찾는다
  const known = new Set(FAMILIAR.map((d) => d.id)), rest = all.filter((s) => !known.has(s.id) && s.lead >= 0);
  const lost = rest.filter((s) => { const d = drinkFrom(s), hit = flavorOf(record(d, { id: 'scan_2' })); return !hit || name(hit.id ? hit : s) !== name(s); });
  assert.ok(rest.length > 150 && lost.length <= rest.length * 0.05, `${rest.length}병 가운데 못 찾은 ${lost.map(name)}`);
});

test('쉬는 틈에 조금씩 만든 이름표도 표를 처음부터 하나씩 견준 것과 같은 술을 찾는다', () => {
  for (const _ of warmScores());
  const slow = (r) => all.find((s) => s.cat === r.cat && nameKey(drinkFrom(s).names) === nameKey(r));
  for (let i = 0; i < all.length; i += 60) {
    const s = all[i], names = drinkFrom(s).names, r = { id: 'scan_3', cat: s.cat, ...names }, hit = sameIn(r);
    assert.ok(hit && (hit === slow(r) || FAMILIAR.some((d) => d.id === hit.id)), s.id); // 앱이 이름을 아는 술이 먼저다
  }
  for (const r of [other('Nobody Knows This One', 'whisky'), other('Cloudy Bay Sauvignon Blanc', 'beer')]) assert.equal(sameIn(r), undefined, '이름이 같아도 주종이 다르면 다른 술이다');
});

test('한 번 찾은 맛은 기억해 두지만, 기록의 이름을 고치면 그 이름으로 다시 찾는다', () => {
  const { nk, ne, n } = drink('라가불린 16년').names;
  BU.resetTasted([{ ...other('Mystery Spirit', 'whisky'), id: 'scan_7' }]);
  const seen = () => flavorOf(BU.getTasted('scan_7'));
  assert.deepEqual([seen(), seen()], [null, null]);
  BU.renameTasted([{ id: 'scan_7', n, nk, ne }]);
  assert.equal(seen(), score('라가불린 16년'));
  BU.resetTasted([]);
});

test('표에 없는 술은 같은 스타일의 평균으로 본다. 무슨 스타일인지 모르면 모른다고 한다', () => {
  const bourbon = flavorOf(other('Some New Bourbon', 'whisky', 'Bourbon')), islay = flavorOf(other('Kilchoman Something New', 'whisky', 'Single Malt Scotch'));
  assert.deepEqual(bourbon.v, flavorOf(other('Another Bourbon', 'whisky', 'Bourbon')).v);
  assert.ok(of(bourbon, 'oak_vanilla') > of(islay, 'oak_vanilla') && of(islay, 'peat_smoky') >= 5 && of(bourbon, 'peat_smoky') < 2);
  assert.equal(flavorOf(other('Hop Bomb IPA', 'beer', 'American IPA')).bold, 'hop');
  for (const r of [other('Some Distillery 10', 'whisky', 'Single Malt Scotch'), other('Mystery Spirit', 'whisky'), other('山田錦', 'sake')]) assert.equal(flavorOf(r), null, r.n);
});

test('내가 리뷰에 매긴 점수가 먼저다 — 매긴 항목만 그 점수로 바꾼다. 표에 없는 술은 세 항목부터 그 점수로 안다', () => {
  const r = record(drink('라가불린 16년')), base = scoredOf(r.id), mine = { ...emptyScores(), peat_smoky: 1, sweet: 9 }, got = flavorOf(r, mine);
  assert.deepEqual(got.v, base.v.map((v, i) => mine[FLAVOR_AXES[i]] ?? v));
  assert.equal(flavorOf(r, emptyScores()), base, '매긴 항목이 없으면(분석을 기다리는 글 리뷰) 그대로');
  const odd = other('Mystery Spirit', 'whisky');
  assert.equal(flavorOf(odd, { ...emptyScores(), sweet: 8, fruity: 7 }), null);
  const said = flavorOf(odd, { ...emptyScores(), sweet: 8, fruity: 7, spicy: 0 });
  assert.deepEqual([of(said, 'sweet'), of(said, 'fruity'), of(said, 'spicy')], [8, 7, 0]);
  assert.ok(said.dev[FLAVOR_AXES.indexOf('body')] === 0, '답하지 않은 맛은 보통으로');
});

// ── 닮은 정도 ──
test('닮은 정도 — 자신과는 1, 어느 쪽에서 재도 같다. 스모키한 술, 홉이 강한 맥주, 신 맥주는 그런 술을 좋아할 때만', () => {
  const list = FAMILIAR.map((d) => scoredOf(d.id));
  for (const a of list) {
    assert.ok(Math.abs(likeness(a, a) - 1) < 1e-9, name(a));
    for (const b of list) {
      const one = likeness(a, b), two = likeness(b, a), at = `${name(a)} → ${name(b)}`;
      assert.ok(one >= 0 && one <= 1 + 1e-9 && (!one || !two || Math.abs(one - two) < 1e-9), at);
      if (of(b, 'peat_smoky') >= 5 && of(a, 'peat_smoky') < 3) assert.equal(one, 0, at);
      if (b.bold === 'hop' && a.bold !== 'hop') assert.equal(one, 0, at);
    }
  }
  const like = (a, b) => likeness(score(a), score(b));
  assert.ok(like('라가불린 16년', '아드벡 10년') > 0.6 && like('메이커스 마크', '버팔로 트레이스') > 0.6 && like('클라우디 베이 소비뇽 블랑', '킴 크로포드 소비뇽 블랑') > 0.6);
  assert.deepEqual([like('맥캘란 12년 셰리 오크', '라가불린 16년'), like('라가불린 16년', '맥캘란 12년 셰리 오크'), like('하이네켄', '구스 IPA'), like('호가든', '린데만스 페슈')], [0, 0, 0, 0]);
});

test('닮은 점은 둘까지 짚는다 — 향은 둘 다 뚜렷할 때만, 단맛과 바디는 둘 다 약한 것도', () => {
  const list = FAMILIAR.map((d) => scoredOf(d.id)), at = (f, t) => f.dev[FLAVOR_AXES.indexOf(t.axis)];
  assert.ok(traits(score('라가불린 16년'), score('아드벡 10년')).some((t) => t.axis === 'peat_smoky' && !t.low));
  for (const a of list) for (const b of list) {
    const said = traits(a, b);
    assert.ok(said.length <= 2 && new Set(said.map((t) => t.axis)).size === said.length);
    for (const t of said) {
      assert.ok(t.low ? at(a, t) < 0 && at(b, t) < 0 && ['sweet', 'body'].includes(t.axis) : at(a, t) > 0 && at(b, t) > 0, `${name(a)} ${name(b)} ${t.axis}`);
      assert.ok(!['tannin', 'alcohol', 'finish', 'carbonation'].includes(t.axis), '주종이 정해 주는 맛은 닮은 점으로 치지 않는다');
    }
  }
});

test('고른 맛에 맞는 정도 — 고루 뚜렷한 술이 한 가지만 센 술보다 앞. 고르지 않은 연기 향·신맛·강한 홉은 놀랄 술로 본다', () => {
  const lagavulin = score('라가불린 16년');
  for (const picks of [['peat_smoky', 'body', 'sweet'], ['carbonation', 'fruity', 'umami']]) assert.equal(meets(lagavulin, picks).count, picks.filter((t) => of(lagavulin, t) >= CLEAR).length);
  assert.ok(meets(lagavulin, ['peat_smoky', 'body', 'nutty_roasted']).score > meets(lagavulin, ['fruity', 'floral_herbal', 'carbonation']).score);
  assert.deepEqual([startling(lagavulin, ['sweet', 'fruity', 'body']), startling(lagavulin, ['sweet', 'peat_smoky', 'body'])], [true, false]);
  assert.deepEqual([startling(score('린데만스 페슈'), ['sweet', 'fruity', 'body']), startling(score('린데만스 페슈'), ['sweet', 'fruity', 'acidity'])], [true, false]);
  for (const s of all) {
    const said = strong(s, TASTES, ['fruity', 'sweet', 'body']);
    assert.ok(said.length <= 4 && said.every((t) => of(s, t) >= CLEAR), name(s));
    const mine = said.map((t) => ['fruity', 'sweet', 'body'].includes(t));
    assert.deepEqual(mine, [...mine].sort((a, b) => b - a), '고른 맛이 앞에');
  }
});
