// 좋아하는 맛 — 술마다 적어 둔 맛과, 맛 별자리가 놓이는 자리. 무엇을 추천하는지는 bottle-guide.test.mjs. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { nameKey, sameDrink } from '../../src/data/localNames.ts';
import { displayName } from '../../src/data/names.ts';
import { drinkOf } from '../../src/data/starter.ts';
import { GLASSES, PICKS, TASTES, catLine, plain, readTastes, tasteName } from '../../src/data/tastes.ts';
import { welcomeLayout } from '../../src/components/welcome/layout.ts';
import { gather, tasteLayout } from '../../src/components/welcome/tasteLayout.ts';
import { seatOf, skySpot } from '../../src/components/buddy/spots.ts';
import { glint, relink } from '../../src/components/welcome/TasteStars.tsx';
import { sway } from '../../src/components/welcome/light.tsx';
import { setLang } from '../../src/i18n/index.ts';

beforeEach(() => setLang('ko'));
afterEach(() => setLang('en'));

const TRIPLES = TASTES.flatMap((a, i) => TASTES.slice(i + 1).flatMap((b, j) => TASTES.slice(i + j + 2).map((c) => [a, b, c])));

test('맛을 적어 둔 술 63종 — 모두 앱이 아는 술이고 한글 이름이 있다', () => {
  assert.equal(GLASSES.length, 63);
  assert.equal(new Set(GLASSES.map((g) => g.id)).size, 63);
  assert.equal(new Set(GLASSES.map((g) => nameKey(g.names))).size, 63, '같은 술이 두 번 들어 있지 않다');
  for (const g of GLASSES) {
    assert.ok(drinkOf(g.id) && /[가-힣]/.test(displayName(g.names)) && catLine(g), g.id);
    assert.ok(g.tastes.length && new Set(g.tastes).size === g.tastes.length && g.tastes.every((t) => TASTES.includes(t)), g.id);
  }
});

test('주종과 도수 — 라벨에 적힌 대로, 모르면 주종만', () => {
  assert.equal(catLine({ id: 'beer_x', cat: 'beer', abv: 5.3 }), '맥주 · 5.3도');
  assert.equal(catLine(drinkOf('wine_037250')), '와인 · 13.5도');
  assert.equal(catLine({ id: 'sake_x', cat: 'sake', abv: null }), '사케');
  setLang('en');
  assert.equal(catLine({ id: 'beer_x', cat: 'beer', abv: 5.3 }), 'Beer · 5.3%');
});

test('색을 입힐 조각으로 나눈 문장도 그대로 이어 읽는다', () => {
  assert.equal(plain([{ drank: '라가불린 16년' }, '과 비슷해요']), '라가불린 16년과 비슷해요');
  assert.equal(plain([{ taste: 'honey', text: '꿀' }, ', ', '바닐라']), '꿀, 바닐라');
});

test('저장된 맛 읽기 — 셋이 온전하지 않으면 고르기 전으로', () => {
  const ok = ['nuts', 'honey', 'caramel'];
  assert.equal(ok.length, PICKS);
  assert.deepEqual(readTastes(JSON.stringify(ok)), ok, '고른 순서 그대로');
  for (const bad of [null, '', '{', '{}', '7', 'null', '"honey"', '["honey","nuts"]', '["honey","honey","nuts"]', '["honey","nuts","toString"]', JSON.stringify(TASTES)]) assert.deepEqual(readTastes(bad), [], String(bad));
});

test('맛은 대표 맛만 — 다섯 가지까지. 와인의 스모키한 향을 모닥불이라고 하지 않는다', () => {
  for (const g of GLASSES) assert.ok(g.tastes.length <= 5 && !(g.cat === 'wine' && g.tastes.includes('campfire')), `${g.id} ${g.tastes}`);
  for (const t of TASTES) assert.ok(GLASSES.filter((g) => g.tastes.includes(t)).length >= 5, `${t}: 고를 만한 술이 다섯은 된다`);
});

test('같은 술인지 — id 가 달라도 이름이 같으면, 와인은 빈티지·지역이 더 적혀 있어도', () => {
  const got = (n, id = 'x') => ({ id, n });
  assert.ok(sameDrink(drinkOf('wine_094598'), got('무엇이든', 'wine_094598')));
  assert.ok(sameDrink({ id: 'w', names: { n: 'Josh Cellars Chardonnay' }, cat: 'wine' }, got('Josh Cellars 2018 Chardonnay (California)')));
  assert.ok(sameDrink(drinkOf('wine_037250'), got('Concha y Toro 2012 Casillero del Diablo Reserva Cabernet Sauvignon (Central Valley)')), '생산자가 더 적혀 있어도');
  assert.ok(sameDrink(drinkOf('wine_063758'), got('Chateau Dereszla 2009 Aszú 5 Puttonyos  (Tokaji)')), '산지에 적힌 말도 이름으로 본다');
  assert.ok(!sameDrink(drinkOf('wine_092651'), got('Josh Cellars 2015 Pinot Noir (Central Coast)')));
  const bin = { id: 'w', names: { n: 'Penfolds 2009 South Australia Bin 389 Cabernet-Shiraz (South Australia)' }, cat: 'wine' };
  assert.ok(sameDrink(bin, got('Penfolds 2006 Bin 389 Cabernet-Shiraz (Barossa)')), '추천하려는 술의 이름에 산지가 더 적혀 있어도');
  assert.ok(!sameDrink(bin, got('Penfolds (South Australia)')) && !sameDrink(bin, got('Penfolds 2006 Bin 407 Cabernet Sauvignon (South Australia)')), '이름의 일부만 겹치면 다른 술');
  assert.ok(!sameDrink({ id: 'w', names: { n: 'Jameson' }, cat: 'whisky' }, got('Jameson Black Barrel')), '이름이 더 긴 위스키는 다른 술');
  for (const g of GLASSES) for (const n of [g.names.n, g.names.ne ?? g.names.n]) assert.ok(sameDrink(g, { ...got(n), ne: g.names.ne }), `${n}: 도감의 id 가 달라도`);
});

// ── 자리 ──
const PHONES = [[320, 568, 48, 14], [360, 640, 48, 14], [375, 667, 48, 14], [360, 780, 48, 24], [402, 874, 69, 34], [430, 932, 69, 34], [440, 956, 72, 34]];
const LABEL = 28; // 점 아래의 이름까지

test('맛 열두 가지는 안내 글과 버튼 사이에서 서로 겹치지 않는다', () => {
  for (const [w, h, top, bottom] of PHONES) {
    const L = welcomeLayout(w, h, top, bottom), T = tasteLayout(L), at = `${w}×${h}`, button = h - L.bottom - 52;
    assert.ok(T.horizon > L.sea.horizon && T.horizon <= button - 20, `${at} 바다는 아래로 물러나고, 버튼은 물 위에`);
    const spots = TASTES.map((t) => T.spots[t]);
    for (const [x, y] of spots) {
      assert.ok(x - 32 >= 0 && x + 32 <= w, `${at} 좌우`);
      assert.ok(y - 14 >= T.note + 23 && y + LABEL <= button, `${at} 위아래`);
    }
    spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => {
      assert.ok(Math.abs(a[0] - b[0]) >= 66 || Math.abs(a[1] - b[1]) >= 34, `${at} ${a} ${b}`);
      assert.ok(Math.abs(a[0] - b[0]) >= 44 || Math.abs(a[1] - b[1]) >= 44, `${at} 손가락이 닿는 자리`);
    }));
  }
});

test('고른 셋은 제자리에서 떠나 길잡이가 있는 한 점으로 모인다. 무엇을 골라도 모이는 동안 화면 밖으로 나가지 않는다', () => {
  const ks = Array.from({ length: 33 }, (_, i) => i / 32), far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  for (const [w, h, top, bottom] of PHONES) {
    const { spots } = tasteLayout(welcomeLayout(w, h, top, bottom)), sky = skySpot(w, h, top, bottom), seat = seatOf(top);
    for (const to of [[seat.x, seat.y], [sky.x, sky.y]]) for (const picks of TRIPLES) {
      const from = picks.map((t) => spots[t]), way = gather(from, to, w, ks), at = `${w}×${h} ${picks} → ${to.map(Math.round)}`;
      from.forEach((p, i) => { assert.ok(far(p, way[0][i]) < 1e-9, `${at} 제자리에서`); assert.ok(far(to, way.at(-1)[i]) < 1e-9, `${at} 한 점으로`); });
      way.forEach((now, k) => now.forEach(([x, y], i) => {
        assert.ok(x >= 5 && x <= w - 5 && y > 0 && y < h, `${at} ${k} 화면 안 ${Math.round(x)},${Math.round(y)}`);
        if (k) assert.ok(far([x, y], way[k - 1][i]) < 60, `${at} ${k} 건너뛰지 않는다`);
      }));
    }
  }
});

// ── 이어지는 선과 빛 ──
test('맛을 고르거나 빼도 이미 이어진 선은 그대로 있고, 새 선만 차례로 그어진다', () => {
  const show = (all) => all.map((l) => [[...l.ends].sort().join('-'), l.back ? l.ends[1] : l.ends[0], l.wait > 0, l.gone]);
  let links = relink([], ['nuts']);
  assert.deepEqual(links, [], '하나만 골랐을 때는 선이 없다');
  links = relink(links, ['nuts', 'honey']);
  assert.deepEqual(show(links), [['honey-nuts', 'nuts', false, false]], '먼저 고른 별에서 나온다');
  const [kept] = links;
  links = relink(links, ['nuts', 'honey', 'caramel']);
  assert.deepEqual(show(links), [['honey-nuts', 'nuts', false, false], ['caramel-honey', 'honey', false, false], ['caramel-nuts', 'caramel', true, false]]);
  assert.deepEqual(links[0], kept);

  links = relink(links, ['nuts', 'caramel']); // 꿀을 뺐다
  assert.deepEqual(show(links).map(([k, , , gone]) => [k, gone]), [['honey-nuts', true], ['caramel-honey', true], ['caramel-nuts', false]], '남은 둘을 잇던 선은 그대로');
  const back = relink(links, ['nuts', 'caramel', 'honey']); // 다 스러지기 전에 다시 골랐다
  assert.deepEqual(back.map((l) => [l.key, l.gone]), links.map((l) => [l.key, false]), '있던 선을 다시 밝힌다');

  for (const [a, b, c] of TRIPLES) for (const order of [[a, b, c], [b, c, a], [c, a, b], [c, b, a]]) {
    const all = relink(relink(relink([], order.slice(0, 1)), order.slice(0, 2)), order);
    assert.equal(new Set(all.map((l) => l.key)).size, 3, order.join());
    assert.deepEqual(all.map((l) => (l.back ? [...l.ends].reverse() : l.ends)), [[order[0], order[1]], [order[1], order[2]], [order[2], order[0]]], order.join());
  }
});

test('되풀이하는 움직임은 되감기는 순간에 튀지 않는다', () => {
  for (const [name, f] of [['살랑임', sway(false)], ['반대로 살랑임', sway(true)], ...TASTES.map((t, i) => [t, glint(i)])]) {
    const at = Array.from({ length: 401 }, (_, i) => f(i / 400)), steps = at.slice(1).map((v, i) => Math.abs(v - at[i]));
    assert.ok(Math.abs(at[0] - at.at(-1)) < 1e-9, `${name} 끝과 처음이 같다`);
    assert.ok(at.every((v) => v >= -1e-9 && v <= 1 + 1e-9) && Math.max(...steps) < 0.04, `${name} 부드럽게 오간다`);
  }
  assert.equal(sway(false)(0), 0.5, '가운데에서 시작해 처음에도 튀지 않는다');
});
