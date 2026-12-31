// 내 기록의 계산(src/data/myLog.ts) — 숫자로 본 기록, 술병에 담기는 높이, 달력, 나다운 술과 의외인 술. 화면은 stories·calendar·me-cards.test.mjs. 실행: npm run test:state
import { test, afterEach, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { ageOf, dayName, daysOf, farOf, kmOf, monthName, monthOf, pairOf, pour, spanOf, storiesOf, vintageOf, weeksOf } from '../../src/data/myLog.ts';
import { originOf } from '../../src/three/places.ts';
import { setLang } from '../../src/i18n/index.ts';
import { FLAVOR_AXES } from '../../src/reviews/axes.ts';

globalThis.require = createRequire(new URL('../../src/three/places.ts', import.meta.url)); // 앱에서는 Metro 가 읽어 주는 지도와 지역
const day = (y, m, d, h = 20) => new Date(y, m - 1, d, h).getTime();
beforeEach(() => { setLang('ko'); mock.timers.enable({ apis: ['Date'], now: day(2026, 12, 20) }); });
afterEach(() => { setLang('en'); mock.timers.reset(); });

let made = 0;
const rec = (over = {}) => ({ id: `r${++made}`, n: `r${made}`, cat: 'whisky', cl: 'sherry', abv: 43, iso: null, at: day(2026, 12, 1), ...over });
const both = (f) => { const ko = f(); setLang('en'); const en = f(); setLang('ko'); return [ko, en]; };

test('자주 만난 주종 — 똑같이 만났으면 나란히 적고, 셋 이상이 같으면 골고루. 한 가지뿐이면 가장 자주라고 하지 않는다', () => {
  const words = (counts) => {
    const list = Object.entries(counts).flatMap(([cat, n]) => Array.from({ length: n }, (_, i) => rec({ cat, n: `${cat} ${i}` })));
    return both(() => { const s = storiesOf(list).find((x) => x.key === 'kinds'); return [s.title, s.num + s.unit, s.note]; });
  };
  assert.deepEqual(words({ whisky: 4, wine: 3, beer: 3, sake: 1 }), [['가장 자주 만난 술', '위스키', '11개 중 4개'], ['Met most often', 'Whisky', '4 of 11']]);
  assert.deepEqual(words({ wine: 2, whisky: 2, beer: 1 }), [['가장 자주 만난 술', '와인·위스키', '2개씩'], ['Met most often', 'Wine·Whisky', '2 each']]);
  assert.deepEqual(words({ sake: 2, beer: 2, wine: 2, whisky: 1 }), [['가장 자주 만난 술', '골고루', '사케·와인·맥주 2개씩'], ['Met most often', 'A mix', 'Sake·Wine·Beer 2 each']]);
  assert.deepEqual(words({ beer: 1 }), [['시작은', '맥주', 'beer 0'], ['It began with', 'Beer', 'beer 0']]);
  assert.deepEqual(words({ wine: 3 }), [['지금까지 모두', '와인', '3개'], ['All so far', 'Wine', '3 bottles']]);
});

test('술병에 담기는 높이는 병 수에 비례한다. 한두 병뿐인 주종도 이름이 들어갈 높이는 되고, 모두 더하면 병에 꼭 맞는다', () => {
  assert.deepEqual(pour([3, 2, 1], 180, 28), [90, 60, 30]);
  assert.deepEqual(pour([5], 174, 28), [174]);
  assert.deepEqual(pour([100, 1, 1, 1], 174, 28), [90, 28, 28, 28]);
  for (const counts of [[18, 9, 9, 6], [500, 40, 2], [7, 7, 6, 1], [1, 1, 1, 1]]) {
    const h = pour(counts, 174, 28);
    assert.ok(Math.abs(h.reduce((a, b) => a + b) - 174) < 1e-9 && h.every((x, i) => x >= 28 && (!i || x <= h[i - 1])), `${counts}: ${h}`);
  }
});

test('위스키의 나이는 이름에 연수로 적힌 것만 본다. 배치·캐스크 번호와 해는 나이가 아니다', () => {
  const age = (over) => ageOf(rec(over));
  for (const [n, want] of [['The Macallan 12 Year Old Sherry Oak', 12], ['Lagavulin 16yo', 16], ['Bowmore 15 Y.O.', 15], ['Glenfarclas 105', null], ['Aberlour A’bunadh Batch 63', null], ['1792 Small Batch', null], ['Glen Garioch 1995 Vintage', null], ['響 17年', 17], ['Talisker 8-year-old', 8]]) assert.equal(age({ n }), want, n);
  assert.equal(age({ n: 'Macallan Sherry Oak', nk: '맥캘란 셰리 오크 18년' }), 18, '한국어 이름에만 적혀 있어도 읽는다');
  assert.equal(age({ cat: 'wine', n: 'Tawny Port 20 Years' }), null, '위스키만 본다');
});

test('와인의 빈티지는 이름에 적힌 가장 늦은 해. NV 와 다른 주종은 보지 않는다', () => {
  const year = (n, over) => vintageOf(rec({ cat: 'wine', cl: 'red', n, ...over }));
  assert.deepEqual([year('Dom Pérignon Brut 2008'), year('Carignan Vignes de 1939 2016'), year('Barolo 2009 Riserva')], [2008, 2016, 2009]);
  assert.deepEqual([year('Champagne Brut NV 2012'), year('Côtes du Rhône'), year('Cuvée 2099'), year('Lot 120051')], [null, null, null, null]);
  assert.equal(year('Glen Garioch 1995', { cat: 'whisky' }), null);
});

test('산지에서 서울까지 잰다 — 산지를 알면 그 산지에서, 모르면 그 나라의 한가운데에서. 모르는 나라는 세지 않는다', () => {
  const far = (iso, rg) => farOf([rec({ iso, rg })]), regions = Object.entries(globalThis.require('../../assets/dogam/regions.json')), [key, spot] = regions.find(([k]) => k.startsWith('826|'));
  assert.ok(Math.abs(far('826') - 8900) < 500 && far('392') < 1500 && far('410') < 300, [far('826'), far('392'), far('410')].join());
  assert.deepEqual(originOf('826', key.split('|')[1]), spot);
  assert.notEqual(far('826', key.split('|')[1]), far('826'));
  assert.ok(originOf('036')[0] < -20, '호주는 이름이 같은 번호로 묶인 작은 섬이 아니라 본토에서 잰다');
  assert.deepEqual([far(null), far('999'), farOf([])], [0, 0, 0]);
  const two = [rec({ iso: '826' }), rec({ iso: '250' })];
  assert.ok(Math.abs(farOf(two) - farOf([two[0]]) - farOf([two[1]])) < 1e-6, '모두 더한다');
});

test('거리는 큰 수일수록 큰 단위로 줄여 적는다', () => {
  const say = (km) => both(() => kmOf(km).join(''));
  assert.deepEqual([say(8743), say(25_960), say(302_851), say(1_234_567)], [['8,700 km', '8,700 km'], ['2.6만 km', '26K km'], ['30만 km', '303K km'], ['123만 km', '1.2M km']]);
});

test('숫자로 본 기록은 할 말이 있는 것만, 늘 같은 차례로', () => {
  const keys = (list) => storiesOf(list).map((s) => s.key), story = (list, key) => storiesOf(list).find((s) => s.key === key), scotch = (n) => Array.from({ length: n }, () => rec({ iso: '826' }));
  const aged = [rec({ n: 'A 12 Year Old' }), rec({ n: 'B 18 Year Old' }), rec({ n: 'C' })], wines = [rec({ cat: 'wine', n: 'Barolo 2015' }), rec({ cat: 'wine', n: 'Rioja 1998' }), rec({ cat: 'wine', n: 'House red' })];
  assert.deepEqual([keys([]), keys([rec({ iso: '410' })]), keys([...wines, ...aged, ...scotch(2)])], [[], ['kinds'], ['oak', 'far', 'old', 'kinds']], '가까운 곳의 한 병은 거리로 할 말이 없다');
  assert.deepEqual([story(aged, 'oak').num, story(aged, 'oak').unit, story(aged, 'oak').note], ['30', '년', '내 위스키 2병의 나이를 더하면']);
  assert.equal(story(aged.slice(0, 1), 'oak').note, 'A 12 Year Old', '한 병뿐이면 그 이름을 적는다');
  assert.deepEqual([story(wines, 'old').num, story(wines, 'old').of, keys(wines.slice(0, 1))], ['1998', wines[1], ['kinds']], '견줄 와인이 없으면 가장 오래됐다고 하지 않는다');
  const notes = [scotch(4), scotch(50), scotch(100)].map((l) => story(l, 'far')); // 달까지 38만 4,400 km, 영국에서 서울까지 약 8,900 km
  assert.match(notes[0].note, /^달까지 가는 길의 9%$/);
  assert.ok(Math.abs(notes[0].part - farOf(scotch(4)) / 384_400) < 1e-9);
  assert.deepEqual(notes.slice(1).map((s) => [s.note, s.part]), [['달까지 가고도 남는 거리', 1], ['달까지 2번 갈 거리', 1]]);
});

test('달력 — 일요일부터 이레씩 줄을 짓고, 올해가 아니면 해도 적는다', () => {
  const weeks = (y, m) => weeksOf(monthOf(day(y, m, 1)));
  assert.deepEqual([weeks(2026, 2).length, weeks(2026, 12).length, weeks(2026, 8).length], [4, 5, 6]);
  assert.deepEqual([weeks(2026, 8)[0], weeks(2026, 8)[5]], [[null, null, null, null, null, null, 1], [30, 31, null, null, null, null, null]]);
  assert.deepEqual(weeks(2028, 2).flat().filter(Boolean), Array.from({ length: 29 }, (_, i) => i + 1));
  const now = monthOf(day(2026, 12, 20));
  assert.deepEqual([monthOf(day(2027, 1, 1)) - now, both(() => monthName(now)), both(() => monthName(now - 12)), both(() => dayName(now, 9))], [1, ['12월', 'December'], ['2025년 12월', 'December 2025'], ['12월 9일', 'December 9']]);
});

test('첫 기록부터 이번 달까지 넘겨 본다. 날짜를 모르는 기록은 달력에 놓지 않는다', () => {
  const list = [rec({ at: day(2026, 10, 3) }), rec({ at: day(2026, 3, 30) }), rec({ at: undefined })], m = (n) => monthOf(day(2026, n, 1));
  assert.deepEqual([spanOf(list), spanOf(list.slice(2)), spanOf([])], [{ from: m(3), till: m(12), last: m(10) }, null, null]);
  assert.equal(spanOf([rec({ at: day(2027, 2, 1) })]).till, monthOf(day(2027, 2, 1)), '기기의 시계보다 앞선 기록도 볼 수 있다');
});

test('같은 날의 술은 한 칸에, 먼저 기록한 것부터', () => {
  const [late, early, other, before] = [rec({ at: day(2026, 12, 5, 21) }), rec({ at: day(2026, 12, 5, 19) }), rec({ at: day(2026, 12, 31, 23) }), rec({ at: day(2026, 11, 5) })], days = daysOf([late, early, other, before, rec({ at: undefined })], monthOf(day(2026, 12, 1)));
  assert.deepEqual([...days], [[5, [early, late]], [31, [other]]]);
});

test('나다운 술은 내 취향과 가장 닮은 술, 의외인 술은 좋아하는데도 뚜렷하게 다른 술', () => {
  const dev = (over) => FLAVOR_AXES.map((a) => over[a] ?? 0), size = (v) => Math.hypot(...v) || 1;
  const own = (id, over) => { const d = dev(over); return { r: rec({ id }), f: { cat: 'whisky', v: d, dev: d, size: [size(d), size(d)], bold: null } }; };
  const pair = (base, loved = true) => { const p = pairOf({ cat: null, mine: base, base, loved, dev: dev({ sweet: 2, oak_vanilla: 2 }), sides: [] }); return p && [p.like.id, p.odd?.id ?? null]; };
  const near = own('near', { sweet: 2, oak_vanilla: 1.8 }), nearly = own('nearly', { sweet: 2, oak_vanilla: 0.6 }), faint = own('faint', { acidity: 0.3 }), bold = own('bold', { acidity: 3 }), against = own('against', { sweet: -1, oak_vanilla: -1 });
  assert.deepEqual(pair([nearly, faint, near, bold]), ['near', 'bold'], '맛이 옅은 술은 다르다기보다 밋밋한 것이다');
  assert.deepEqual(pair([near, faint, against]), ['near', 'against']);
  assert.deepEqual(pair([near, nearly]), ['near', null], '다 닮았으면 의외인 술은 없다');
  assert.deepEqual([pair([bold, faint]), pair([near, bold], false), pairOf(null)], [null, null, null], '닮은 술이 없거나 좋아요가 모자라면 말하지 않는다');
});
