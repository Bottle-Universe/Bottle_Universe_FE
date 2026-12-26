// 길잡이 별 — 어떤 술을 띄우고, 왜 비슷한지 어떻게 말하는지. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { BU } from '../../src/data/bottles.ts';
import { nameKey, withKoName } from '../../src/data/localNames.ts';
import { displayName } from '../../src/data/names.ts';
import { STARTERS, firstGlasses, searchStarters, starterOf, starterRecord } from '../../src/data/starter.ts';
import { forgetGuides, guideReason, guidesFor, kindGuides, kindOf, serverPool, skipOf, smokeClash } from '../../src/data/guides.ts';
import { setLang } from '../../src/i18n/index.ts';

const realFetch = globalThis.fetch;
beforeEach(() => setLang('ko'));
afterEach(() => { globalThis.fetch = realFetch; BU.resetTasted([]); forgetGuides(); setLang('en'); });

const base = (id, over = {}) => ({ id, names: { n: id }, en: '', cat: 'whisky', cl: 'light', abv: 0, ...over });
const reco = (id, name, over = {}) => ({
  product: { id, name, brand: '', category: '위스키', country: '', region: '', abv: null, image_url: 'https://x/' + id + '.jpg', ...(over.product || {}) },
  similarity: 0.9, common_axes: 12, cross_category: false, reasons: [], ...over, ...(over.product ? { product: { id, name, brand: '', category: '위스키', image_url: null, ...over.product } } : {}),
});
// 가짜 서버 — 추천 목록과 술마다의 스모키 점수
function server(items, smoke = {}, calls = []) {
  globalThis.fetch = async (url) => {
    const path = new URL(String(url)).pathname; calls.push(path);
    const id = decodeURIComponent(path.split('/')[3] || '');
    if (path.endsWith('/recommendations')) return new Response(JSON.stringify({ status: 'ok', base: {}, items }), { status: 200 });
    if (path.endsWith('/flavor')) return new Response(JSON.stringify({ axes: id in smoke ? [{ axis: 'peat_smoky', average: smoke[id], count: 1 }] : [] }), { status: 200 });
    return new Response('{}', { status: 404 });
  };
  return calls;
}

test('서버 추천에서 같은 주종만, 사진 있는 술 먼저, 최대 3개', async () => {
  server([
    reco('wine_1', 'Red', { cross_category: true }),
    reco('w_nophoto', 'No Photo', { product: { image_url: null } }),
    reco('w_a', 'Alpha'), reco('w_b', 'Beta'), reco('w_c', 'Gamma'), reco('w_d', 'Delta'),
  ]);
  assert.deepEqual((await guidesFor(base('w_base'))).map((g) => g.id), ['w_a', 'w_b', 'w_c']);
});

test('한쪽만 아주 스모키한 위스키는 빼고, 둘 다 스모키하면 남긴다', async () => {
  assert.equal(smokeClash(7.3, 1), true);
  assert.equal(smokeClash(null, 6), true, '점수가 없으면 스모키하지 않은 술로 본다');
  assert.equal(smokeClash(8.7, 7.2), false);
  assert.equal(smokeClash(4, 1), false, '은은한 정도는 거르지 않는다');
  const items = [reco('w_peat', 'Peat'), reco('w_a', 'Alpha'), reco('w_b', 'Beta'), reco('w_c', 'Gamma')];
  server(items, { w_base: 1, w_peat: 7.3, w_a: 2 });
  assert.deepEqual((await guidesFor(base('w_base'))).map((g) => g.id), ['w_a', 'w_b', 'w_c']);
  forgetGuides(); server(items, { w_base: 8, w_peat: 7.3, w_a: 6, w_b: 0, w_c: 1 });
  assert.deepEqual((await guidesFor(base('w_base'))).map((g) => g.id), ['w_peat', 'w_a']);
});

test('이미 마신 술·숨긴 술은 다음 후보로 바뀐다. id 가 달라도 같은 술이면 뺀다', async () => {
  const calls = server([reco('whisky_1260', 'Glenfiddich 12 year old'), reco('w_a', 'Alpha'), reco('w_b', 'Beta'), reco('w_c', 'Gamma'), reco('w_d', 'Delta')]);
  BU.resetTasted([{ id: 'whisky_wp_0212', iso: '826', cat: 'whisky', cl: 'light', abv: 40, n: 'Glenfiddich 12', at: 1 }, { id: 'w_a', iso: null, cat: 'whisky', cl: 'light', abv: null, n: 'Alpha', at: 2 }]);
  assert.deepEqual((await guidesFor(base('w_base'), skipOf(['w_c']))).map((g) => g.id), ['w_b', 'w_d']);
  const n = calls.length;
  await guidesFor(base('w_base'), skipOf(['w_c']));
  assert.equal(calls.length, n, '같은 술을 다시 골라도 서버에 또 묻지 않는다');
  const same = (a, b) => nameKey(a) === nameKey(b);
  assert.ok(same({ n: 'Cloudy Bay 2015 Sauvignon Blanc (Marlborough)' }, { n: 'Cloudy Bay Sauvignon Blanc' }), '빈티지와 산지는 보지 않는다');
  assert.ok(same({ n: 'The Macallan Double Cask 12 year old', ne: 'Macallan 12 Year Old Double Cask' }, { n: 'Macallan 12 Double Cask' }));
  assert.ok(!same({ n: 'Macallan 12 year old' }, { n: 'The Macallan 18 year old' }));
  for (const [a, b] of [['whisky_0777', 'whisky_wp_0274'], ['whisky_wp_0198', 'whisky_wp_0197']]) assert.equal(nameKey(starterOf(a).names), nameKey(BU.get(b).names), '도감에 두 이름으로 들어 있는 같은 술');
});

test('앞의 후보가 모두 빠져도 뒤에서 찾아 셋을 채운다', async () => {
  const items = Array.from({ length: 14 }, (_, i) => reco(`w_${i}`, String.fromCharCode(65 + i).repeat(4)));
  const pick = async (skip) => (await guidesFor(base('w_base'), skip)).map((g) => g.id);
  server(items);
  assert.deepEqual(await pick(skipOf(items.slice(0, 10).map((r) => r.product.id))), ['w_10', 'w_11', 'w_12'], '마셨거나 숨긴 술');
  forgetGuides(); server(items, { w_base: 8, w_2: 7, w_9: 6, w_12: 9, w_13: 8 });
  assert.deepEqual(await pick(), ['w_2', 'w_9', 'w_12'], '스모키한 술에는 스모키한 술이 나올 때까지');
  forgetGuides(); const calls = server(items);
  assert.deepEqual(await pick(), ['w_0', 'w_1', 'w_2']);
  assert.ok(calls.length <= 8, `앞에서 셋이 차면 더 묻지 않는다: ${calls.length}번`);
});

test('향미를 못 받은 술은 거르지 않고, 다음에 고르면 그 술만 다시 묻는다', async () => {
  const calls = server([reco('w_a', 'Alpha'), reco('w_b', 'Beta')], { w_base: 1, w_a: 8, w_b: 1 }), good = globalThis.fetch;
  globalThis.fetch = async (url) => (String(url).includes('/w_a/flavor') ? new Response('{}', { status: 503 }) : good(url));
  assert.deepEqual((await guidesFor(base('w_base'))).map((g) => g.id), ['w_a', 'w_b']);
  const n = calls.length;
  globalThis.fetch = good;
  assert.deepEqual((await guidesFor(base('w_base'))).map((g) => g.id), ['w_b']);
  assert.deepEqual(calls.slice(n), ['/v1/products/w_a/flavor']);
});

test('서버에 점수가 없으면 같은 종류에서 도수가 가까운 술로', async () => {
  server([]);
  const heineken = await guidesFor(base('beer_1185', { cat: 'beer', abv: 5 }));
  assert.deepEqual(heineken.map((g) => g.id), ['beer_1308', 'beer_1098', 'beer_1017']);
  assert.equal(guideReason(heineken[0]), '같은 라거예요.');
  assert.deepEqual([heineken[0], heineken[0].product].map((x) => displayName(x.names)), ['아사히 슈퍼 드라이', '아사히 슈퍼 드라이']);
  // 점수가 아직 없는 도감 바틀 — 종류는 스타일 이름에서만 읽는다
  assert.ok((await guidesFor(base('beer_x', { cat: 'beer', cl: 'hoppy', en: '블론드 에일 - 벨지안', abv: 7 }))).every((g) => kindOf(BU.get(g.id) ?? base(g.id, { cat: 'beer' })) === 'belgian'));
  // 와인은 추정 도수로 줄을 세우지 않는다 — 널리 알려진 술이 먼저
  for (const abv of [13.8, 14.5]) assert.deepEqual((await guidesFor(base('wine_x', { cat: 'wine', cl: 'white', en: '카베르네 소비뇽', abv }))).map((g) => g.id), ['wine_037250', 'wine_072420', 'wine_076698']);
  // 같은 와인의 다른 빈티지는 한 번만
  const sb = await guidesFor(base('wine_y', { cat: 'wine', en: '소비뇽 블랑', abv: 12.5 }));
  assert.equal(new Set(sb.map((g) => nameKey(g.names))).size, 3);
});

test('종류를 자신 있게 말할 수 없으면 억지로 띄우지 않는다', async () => {
  server([]);
  assert.deepEqual(await guidesFor(base('sake_9999', { cat: 'sake', en: '사케' })), []);
  assert.deepEqual(await guidesFor(base('wine_rose', { cat: 'wine', en: 'Rosé' })), []);
  assert.deepEqual(await guidesFor(base('w_gin', { en: 'London Dry Gin' })), []);
  assert.equal(kindOf(base('w1', { en: '버번' })), 'american');
  assert.equal(kindOf(base('w2', { en: '싱글몰트 스카치' })), 'malt');
  assert.equal(kindOf(base('w3', { en: 'Blended Malt Scotch Whisky' })), null, '블렌디드 몰트는 블렌디드 스카치가 아니다');
  assert.equal(kindOf(base('v1', { cat: 'wine', en: '소비뇽 블랑' })), 'white');
});

test('서버에 못 닿으면 같은 종류로 보여 주고, 다음에 고르면 다시 묻는다', async () => {
  globalThis.fetch = async () => { throw new TypeError('offline'); };
  const b = base('whisky_1260', { abv: 40 });
  assert.equal(guideReason((await guidesFor(b))[0]), '같은 싱글몰트 스카치예요.');
  server([reco('w_a', 'Alpha')]);
  assert.deepEqual((await guidesFor(b)).map((g) => g.id), ['w_a']);
  // 직접 추가한 바틀은 서버에 묻지 않는다
  const calls = server([reco('w_a', 'Alpha')]);
  assert.deepEqual(await guidesFor(base('user:1', { en: '' })), []);
  assert.equal(calls.length, 0);
});

test('이유 한 줄 — 둘 다 또렷한 맛만, 조사까지 맞게', () => {
  const why = (reasons) => guideReason(serverPool(base('b'), [{ product: { id: 'x', names: { n: 'X' }, imageUrl: null }, similarity: 0.9, crossCategory: false, reasons: reasons.map(([axis, baseLevel, candidateLevel]) => ({ axis, baseLevel, candidateLevel })) }])[0]);
  assert.equal(why([['acidity', 'medium', 'medium'], ['floral_herbal', 'high', 'high'], ['fruity', 'medium', 'medium']]), '꽃·허브향과 산미가 비슷해요.');
  assert.equal(why([['peat_smoky', 'high', 'high'], ['finish', 'high', 'high']]), '스모키함과 여운이 비슷해요.');
  assert.equal(why([['umami', 'low', 'low'], ['body', 'medium', 'medium']]), '바디감이 비슷해요.');
  assert.equal(why([['umami', 'low', 'low']]), '전체적인 맛의 균형이 비슷해요.');
  setLang('en');
  assert.equal(why([['acidity', 'medium', 'medium'], ['floral_herbal', 'high', 'high']]), 'Similar floral notes and acidity.');
});

test('가까울수록 별 곁에 — 거리는 0~1', () => {
  const near = (similarity) => serverPool(base('b'), [{ product: { id: 'x', names: { n: 'X' }, imageUrl: null }, similarity, crossCategory: false, reasons: [] }])[0].near;
  assert.ok(near(0.94) > near(0.85));
  assert.equal(near(0.99), 1); assert.equal(near(0.5), 0);
});

test('첫 잔 카드 — 주종마다 넷. 모두 한글 이름이 있는 술', () => {
  for (const cat of ['whisky', 'wine', 'beer', 'sake']) assert.equal(firstGlasses(cat).length, 4, cat);
  assert.equal(new Set(STARTERS.map((s) => s.id)).size, STARTERS.length);
  for (const s of STARTERS) assert.match(displayName(s.names), /[가-힣]/, s.id);
});

test('이름 찾기 — 한글·영어, 띄어쓰기 무시', () => {
  assert.equal(searchStarters('글렌 피딕')[0].id, 'whisky_1260');
  assert.equal(searchStarters('dassai')[0].id, 'sake_0474');
  assert.equal(searchStarters('모엣')[0].id, 'wine_030728');
  assert.equal(searchStarters('moet')[0].id, 'wine_030728');
  assert.deepEqual(searchStarters('  '), []);
  // 첫 잔 카드에 없는 바틀도 앱이 아는 술이면 바로 찾는다
  for (const [q, id] of [['라프로익', 'whisky_wp_0297'], ['보모어', 'whisky_wd_0273'], ['돔 페리뇽', 'wine_095065'], ['dom perignon', 'wine_095065'], ['듀벨', 'beer_2817'],
    ['獺祭', 'sake_0474'], ['맥켈란 셰리', 'whisky_wd_0695'], ['맥캘란 쉐리오크', 'whisky_wd_0695'], ['기네스', 'beer_2618']]) assert.equal(searchStarters(q)[0]?.id, id, q);
  assert.deepEqual(starterRecord(searchStarters('듀벨')[0], 7), { id: 'beer_2817', iso: '056', cat: 'beer', cl: 'belgian', abv: 8.5, n: 'Duvel', nk: '듀벨', ne: 'Duvel', at: 7 });
  // 같은 술이 두 번 나오지 않고, 그 이름으로 시작하는 술이 먼저
  assert.equal(searchStarters('글렌피딕').length, 1);
  assert.equal(searchStarters('발').at(-1).id, 'whisky_wp_0280', '카발란은 발렌타인·발베니 뒤에');
});

test('첫 별과 추천 별의 이름은 앱 언어를 따른다. 기록에는 라벨의 원래 이름이 함께 남는다', async () => {
  const dassai = starterRecord(starterOf('sake_0474'), 1), hoegaarden = starterRecord(starterOf('beer_3101'), 1);
  assert.deepEqual([dassai.n, displayName(dassai), hoegaarden.n, displayName(hoegaarden)], ['獺祭', '닷사이', 'Hoegaarden Original White Ale', '호가든']);
  server([reco('beer_2982', 'Erdinger Weissbier Dunkel'), reco('beer_x', 'Alpha'), reco('beer_y', 'Beta', { product: { name_ko: '서버 이름' } })]);
  const picks = await guidesFor(base('beer_3101', { cat: 'beer' }));
  assert.deepEqual(new Set(picks.map((g) => displayName(g.names))), new Set(['에딩거 둔켈', 'Alpha', '서버 이름']), '서버에 이름이 없으면 앱이 아는 이름, 그것도 없으면 원래 이름');
  assert.ok(picks.every((g) => g.product.names === g.names && g.product.name === g.names.n), '상세와 기록에도 같은 이름을 넘긴다');
  setLang('en');
  assert.deepEqual([displayName(dassai), displayName(hoegaarden)], ['Dassai', 'Hoegaarden Original White Ale']);
});

test('앱이 한국어 이름을 아는 맥주·와인은 어디서 기록해도 별 이름이 같다. 서버에 이름이 생기면 그 이름을 쓴다', () => {
  const rec = (id, cat, names) => ({ id, iso: null, cat, cl: 'lager', abv: 5, at: 1, ...names });
  BU.resetTasted([
    rec('beer_1185', 'beer', { n: 'Heineken Lager Beer', nk: null, ne: null }), // 라벨 스캔이나 다른 기기에서
    rec('beer_2618', 'beer', { n: 'Guinness Extra Stout (Original)' }), // 시드
    rec('beer_1308', 'beer', { n: 'Asahi Super Dry', nk: '서버 이름', ne: null }),
    rec('beer_x', 'beer', { n: 'Unknown', nk: null, ne: null }),
  ]);
  assert.deepEqual(BU.tastedList().map(displayName), ['하이네켄', '기네스 엑스트라 스타우트', '서버 이름', 'Unknown']);
  assert.deepEqual(BU.search('기네스').map((b) => b.id), ['beer_2618']);
  for (const b of BU.list) assert.match(displayName(b.names), /[가-힣]/, b.id);
  assert.deepEqual(withKoName('beer_x', { n: 'Unknown' }), { n: 'Unknown' });
});

test('kindGuides 는 고른 술과 같은 술을 다시 권하지 않는다', () => {
  const g = kindGuides(base('whisky_wp_0212', { names: BU.get('whisky_wp_0212').names, abv: 40 }), skipOf());
  assert.ok(g.length === 3 && !g.some((x) => x.id === 'whisky_1260'));
});
