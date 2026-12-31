// 내 우주 영상의 계산 — 이름 줄이기, 시간표, 지구본의 길, 술 카드와 카드의 벽, 취향 행성
import test from 'node:test';
import assert from 'node:assert/strict';
import { artOf, CARD, CROWD, dress, frame, label, MOST, seats } from '../../src/recap/cast.ts';
import { short, shortAll } from '../../src/recap/names.ts';
import { fitLines, inside } from '../../src/recap/overlay.ts';
import { CENTER, orbsOf, palateOf, shares, weigh } from '../../src/recap/palate.ts';
import { crests, LABEL, logoAt, lookAt, pairs } from '../../src/recap/shapes.ts';
import { BEAT, birthTimes, H, PACE, timeline, W } from '../../src/recap/timeline.ts';
import { gap, lonOf, makeTour, routeOf } from '../../src/recap/tour.ts';
import { build, FOOT, left, tilesAt } from '../../src/recap/wall.ts';
import { drinkFrom, scored } from '../../src/data/scores.ts';

// 글자마다 폭이 같은 가짜 자 — 크기 100 일 때 라틴 55, 한글·한자 90
const measure = (texts) => texts.map((t) => [...t].reduce((w, c) => w + (/[\u3040-\u9fff가-힣]/.test(c) ? 90 : 55), 0));
const width = (text, size) => (measure([text])[0] * size) / 100;

test('이름에서 산지·도수 괄호, 숙성 연수 표기, 와인 빈티지만 덜어 낸다', () => {
  assert.equal(short('Lagavulin 16 Year Old (Islay, Scotland)', 'whisky'), 'Lagavulin 16');
  assert.equal(short('Macallan 12 year old Sherry Oak', 'whisky'), 'Macallan 12 Sherry Oak');
  assert.equal(short('Chateau Margaux 2015', 'wine'), 'Chateau Margaux');
  assert.equal(short('Yamazaki 2015 Edition', 'whisky'), 'Yamazaki 2015 Edition');
  assert.equal(short('Port 1991 Vintage', 'wine'), 'Port 1991');
  assert.equal(short('야마자키 버번 배럴 2013 (48%)', 'whisky'), '야마자키 버번 배럴 2013');
  assert.equal(short('맥캘란 12년 셰리 오크', 'whisky'), '맥캘란 12년 셰리 오크');
  assert.equal(short('(Islay)', 'whisky'), '(Islay)');
});

test('줄이면 서로 같아지는 이름은 구별될 만큼만 덜 줄인다', () => {
  for (const [names, want] of [
    [['Agostino Bosco 2007 Neirane (Barolo)', 'Agostino Bosco 2008 Neirane (Barolo)', 'Opus One 2006 Red (Napa Valley)'], ['Agostino Bosco 2007 Neirane', 'Agostino Bosco 2008 Neirane', 'Opus One Red']], // 빈티지
    [['Margaux 2010 (Magnum)', 'Margaux 2010 (Half)', 'Margaux 2012 (Half)'], ['Margaux 2010 (Magnum)', 'Margaux 2010 (Half)', 'Margaux 2012']], // 괄호 안만 다르면 괄호까지
    [['Chablis 2019 (Burgundy)', 'Chablis 2019 (Burgundy)'], ['Chablis', 'Chablis']], // 아예 같으면 늘려도 소용없다
  ]) assert.deepEqual(shortAll(names.map((name) => ({ name, cat: 'wine' }))), want);
});

// ── 시간표 ──
const PLANS = [8, 30].flatMap((far) => [0, 0.2, 0.8, 1.5, 3.1].flatMap((globe) => [0, 1, 2, 3].flatMap((cast) => [true, false].flatMap((mix) => [true, false].map((taste) => ({ far, globe, cast, mix, taste }))))));

test('어떤 장면이 빠져도 남은 장면이 차례대로 이어지고, 영상이 36초를 넘지 않는다', () => {
  for (const plan of PLANS) {
    const T = timeline(plan), why = JSON.stringify(plan);
    const wall = plan.cast > 1 ? T.stops : []; // 카드가 한 장이면 벽 없이 바로 커진다
    const order = [T.rise, T.born, T.grow, T.grown, T.fall, T.globe, T.landed, T.dive, T.count, T.cast, ...wall, T.zoom, ...T.turns, T.bands, T.taste, T.finale, T.outro, T.end].filter((t) => t <= T.end);
    order.forEach((t, i) => assert.ok(!i || t > order[i - 1], `${why} ${order.map((x) => x.toFixed(2))}`));
    for (const [on, at] of [[plan.globe, T.globe], [plan.cast, T.cast], [plan.mix, T.bands], [plan.taste, T.taste]]) assert.equal(at < T.end, !!on, why);
    assert.equal(T.film, T.end * PACE);
    assert.ok(T.film > 15 && T.film < 36, `${why} ${T.film}`);
  }
});

test('장면은 모두 음악의 박자에 맞춰 넘어간다', () => {
  // 음악은 이 빠르기로 미리 연주해 두었다(scripts/film-sound/render.mjs 의 BEAT · BORN). 여기를 바꾸면 음악도 다시 만들어야 한다
  assert.ok(Math.abs(BEAT * PACE - 0.72) < 1e-9);
  for (const plan of PLANS) {
    const T = timeline(plan), scenes = [T.grow, T.grown, T.fall, T.globe, T.cast, ...T.stops, T.zoom, ...T.turns, T.bands, T.taste, T.finale, T.outro, T.end].filter((t) => t <= T.end);
    assert.ok(Math.abs(T.born * PACE - 1.74) < 1e-9);
    for (const t of scenes) { const beat = (t - T.born) / BEAT; assert.ok(Math.abs(beat * 4 - Math.round(beat * 4)) < 1e-6, `${JSON.stringify(plan)} ${beat}박`); }
  }
});

test('카메라가 어느 순간에도 튀지 않는다', () => {
  for (const plan of PLANS) {
    const T = timeline(plan), why = JSON.stringify(plan);
    T.before.forEach((k, i) => assert.ok(!i || k[0] > T.before[i - 1][0], why));
    const at = (t) => { const c = T.camera(t); return [Math.log(c.r), c.th, c.ph, c.first, c.shift / 1000]; };
    for (let t = 0, step = 1 / 30 / PACE; t < T.count - 2 * step; t += step) {
      const [a, b, c] = [at(t), at(t + step), at(t + 2 * step)];
      a.forEach((v, i) => assert.ok(Math.abs(c[i] - 2 * b[i] + v) < 0.004, `${why} ${t.toFixed(2)} [${i}]`)); // 한 장 사이에 빠르기가 바뀌는 정도
    }
  }
});

test('별은 기록한 차례대로, 별자리가 다 이어지기 전에 모두 켜진다', () => {
  for (const n of [1, 2, 3, 6, 7, 42, 300]) for (const globe of [0, 1.5]) {
    const T = timeline({ far: 15, globe, cast: 3, mix: n > 1, taste: n > 2 }), up = birthTimes(n, T);
    assert.equal(up[0], T.born);
    up.forEach((t, i) => assert.ok(!i || (t > up[i - 1] && t >= T.grow && t <= T.grown - 0.34), `${n} ${i} ${t}`));
  }
});

// ── 지구본 ── [경도, 위도] — 나라마다 별을 조금씩 흩어 놓는다
const LANDS = { be: [4, 51], gb: [-4, 57], it: [8, 44], fr: [2, 46], jp: [138, 36], kr: [127, 37], tw: [121, 24], us: [-85, 38], cl: [-71, -33], nz: [174, -41], in: [77, 15] };
const homesOf = (list) => list.map((iso, i) => {
  const a = ((LANDS[iso][0] + Math.sin(i * 7) * 1.5) * Math.PI) / 180, b = (LANDS[iso][1] * Math.PI) / 180;
  return { id: `${iso}${i}`, iso, globe: [Math.cos(b) * Math.cos(a), Math.sin(b), -Math.cos(b) * Math.sin(a)] };
});
const plan = (globe) => ({ far: 15, globe, cast: 3, mix: true, taste: true });

test('지구본은 첫 별의 고향에서 시작하고, 이름이 뜨는 나라는 그때 화면에 있으며, 이름마다 읽을 틈이 있다', () => {
  for (const list of [['gb'], ['be', 'it', 'tw'], ['gb', 'jp', 'us'], ['fr', 'in', 'cl'], ['jp', 'kr', 'tw', 'jp'], ['us', 'cl'], ['jp', 'cl', 'nz', 'be', 'us'], 'be gb gb gb gb gb jp jp jp jp us us us fr fr it tw kr cl'.split(' ')]) {
    const stars = homesOf(list), T = timeline(plan(routeOf(stars).stay)), tour = makeTour(stars, T), why = list.join(' ');
    const off = (iso, t) => Math.min(...stars.filter((s) => s.iso === iso).map((s) => gap(tour.view(t), lonOf(s.globe)))); // 화면 한가운데에서 벗어난 정도
    assert.ok(off(list[0], T.globe) < 0.1, why);
    assert.equal(tour.lands[0], T.globe, why);
    assert.deepEqual(tour.homes.map((h) => h.iso).sort(), [...new Set(list)].sort(), why);
    assert.equal(tour.homes[0].iso, list[0], why);
    const named = tour.homes.filter((h) => h.named);
    assert.equal(named.length, Math.min(4, new Set(list).size), why);
    named.forEach((h, i) => {
      assert.ok(off(h.iso, h.t) < 1.2 && off(h.iso, h.t + 0.2) < 1.2, `${why} · ${h.iso} ${off(h.iso, h.t).toFixed(2)}`);
      if (i) assert.ok(h.t - named[i - 1].t > 0.55, why); // 다음 이름이 뜨면 앞의 이름은 사라진다
    });
    assert.ok(routeOf(stars).stay < 3.1, why);
    tour.homes.forEach((h) => assert.ok(h.t <= T.landed, why));
    tour.lands.forEach((t) => assert.ok(t >= T.globe && t <= T.landed + 0.4, why));
    let fast = 0; for (let t = T.globe, step = 1 / 30 / PACE; t < T.dive; t += step) fast = Math.max(fast, Math.abs(tour.view(t + step) - tour.view(t)) * 30);
    assert.ok(fast < 4.2, `${why} ${fast}`); // 서로 먼 나라뿐이어도 휙 돌지 않는다 — 영상에서 1초에 도는 각도(라디안)
  }
});

test('고향을 모르는 별이 섞이거나 그런 별만 있어도 지구본 계산이 깨지지 않는다', () => {
  const lost = { id: 'a', iso: null, globe: null }, T = timeline(plan(0.8)), tour = makeTour([lost, ...homesOf(['jp', 'gb'])], T);
  assert.deepEqual(tour.homes.map((h) => h.iso), ['jp', 'gb']);
  assert.ok(Number.isNaN(tour.lands[0]));
  assert.equal(tour.lands[1], T.globe); // 고향을 아는 첫 별이 지구에 첫 불을 켠다
  const none = makeTour([lost], timeline(plan(0)));
  assert.deepEqual(none.homes, []);
  assert.ok(Number.isFinite(none.view(3)) && Number.isFinite(none.lat));
});

// ── 술 카드 ──
// 가짜 사진 — 바탕(ground)에 어두운 병(x0–x1, y0–y1)을 세운다. ground 가 없으면 배경까지 찍힌 사진처럼 얼룩덜룩하게 채운다
function shot(w, h, ground, [x0, y0, x1, y1] = [0, 0, 0, 0], px = new Uint8Array(w * h * 4)) {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, c = x >= x0 && x < x1 && y >= y0 && y < y1 ? 40 : ground ?? (x * 37 + y * 91) % 256;
    px[i] = px[i + 1] = px[i + 2] = c; px[i + 3] = 255;
  }
  return px;
}

test('바탕이 고른 사진은 병이 카드 가운데에 차게, 배경이 찍힌 사진은 카드를 가득 채운다', () => {
  const plain = frame(shot(600, 800, 255, [260, 100, 340, 700]), 600, 800), [x, y, w, h] = plain.view;
  assert.ok(plain.plate); // 흰 바탕만 주종의 색으로 물들인다
  assert.ok(Math.abs(x + w / 2 - 0.5) < 0.01 && Math.abs(y + h / 2 - 0.5) < 0.01);
  assert.ok(Math.abs((600 / 800 / h) - 0.87) < 0.01, `${600 / 800 / h}`); // 카드 높이에서 병이 차지하는 몫
  assert.equal(frame(shot(600, 800, 120, [260, 100, 340, 700]), 600, 800).plate, false);
  const scene = frame(shot(600, 800, null), 600, 800), [sx, sy, sw, sh] = scene.view;
  assert.ok(!scene.plate && sx >= 0 && sy >= 0 && sx + sw <= 1 && sy + sh <= 1);
  assert.ok(Math.abs((sw * 600) / (sh * 800) - CARD.w / CARD.h) < 0.001); // 찌그러지지 않는다
});

test('바탕이 양옆으로 갈수록 살짝 어두운 사진은 고르게 맞추고, 고른 사진은 건드리지 않는다', () => {
  const w = 200, h = 400, px = shot(w, h, 255, [70, 10, 130, 390]), bottle = (x, y) => x >= 70 && x < 130 && y >= 10 && y < 390;
  for (let y = 100; y < 300; y++) for (let x = 0; x < w; x++) if (!bottle(x, y)) px.fill(x < 100 ? 238 : 243, (y * w + x) * 4, (y * w + x) * 4 + 3);
  assert.ok(frame(px, w, h).plate);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = px[(y * w + x) * 4]; assert.ok(bottle(x, y) ? v >= 40 && v < 44 : v >= 249, `${x},${y} ${v}`); }
  const even = shot(600, 800, 253, [260, 100, 340, 700]), before = even.slice();
  frame(even, 600, 800);
  assert.deepEqual(even, before);
});

test('너무 작거나 빈 사진은 쓰지 않는다', () => {
  assert.equal(frame(shot(200, 260, null), 200, 260), null);
  assert.equal(frame(shot(120, 160, 255, [50, 20, 70, 140]), 120, 160), null);
  assert.equal(frame(shot(600, 800, 255), 600, 800), null);
});

test('라벨에는 이름이 빠짐없이 들어가고, 사케의 짧은 한자 이름은 세로로 쓴다', () => {
  for (const name of ['獺祭', 'Dassai', 'Laphroaig', 'Marchesi di Barolo Riserva', 'Penfolds Bin 389 Cabernet Sauvignon-Shiraz', '大七 純米生酛', '화요 41']) for (const art of ['whisky', 'clear', 'red', 'white', 'spark', 'beer', 'sake']) {
    const lines = label(name, art, measure), up = art === 'sake' && name === '獺祭';
    assert.equal(lines.map((l) => l.text).join(up ? '' : ' '), name);
    assert.equal(lines.length > 1 && lines.every((l) => l.text.length === 1), up, `${name} ${art}`);
    lines.forEach((l) => assert.ok(l.x === 120 && width(l.text, l.size) <= 177 && l.y - l.size / 2 > 420 && l.y + l.size / 2 < 700, `${name} ${art} ${l.y}`)); // 병 그림은 240×792
  }
  assert.deepEqual([artOf({ cat: 'wine', cl: 'white' }), artOf({ cat: 'wine', cl: 'red' }), artOf({ cat: 'whisky', cl: 'gin' }), artOf({ cat: 'whisky', cl: 'peat' }), artOf({ cat: 'sake', cl: 'ginjo' })], ['white', 'red', 'clear', 'whisky', 'sake']);
});

test('카드의 자리는 주종마다 별의 수에 맞게, 되도록 하나씩은 나눈다', () => {
  assert.deepEqual(seats([18, 9, 9, 6], 3), [1, 1, 1, 0]);
  assert.deepEqual(seats([18, 1], 3), [2, 1]);
  assert.deepEqual(seats([2], 2), [2]);
  for (const counts of [[18, 9, 9, 6], [290, 5, 3, 2], [7, 7, 7, 7], [1, 1]]) {
    const total = Math.min(CROWD, counts.reduce((a, b) => a + b, 0)), out = seats(counts, total);
    assert.equal(out.reduce((a, b) => a + b, 0), total);
    out.forEach((v, k) => assert.ok(v >= 1 && v <= counts[k], `${counts} → ${out}`));
  }
});

const CATS = ['whisky', 'beer', 'wine', 'sake'];
const starsOf = (n, sorts = 4) => Array.from({ length: n }, (_, i) => ({ id: `d${i}`, name: `술 ${i}`, label: `Drink ${i}`, cat: CATS[i % sorts], cl: 'sherry', iso: null, at: i, sky: [0, 0, 0], globe: null, taste: [1, 1, 1, 1, 1, 1] }));
const countOf = (stars) => CATS.map((cat) => ({ cat, count: stars.filter((s) => s.cat === cat).length })).filter((c) => c.count).sort((a, b) => b.count - a.count);
const props = (photo) => ({
  photo, measure, art: Object.fromEntries(['whisky', 'clear', 'red', 'white', 'spark', 'beer', 'sake'].map((k) => [k, `art-${k}`])),
  picture: (uri, texts, px) => { if (uri === 'broken') return []; shot(240, 792, 255, [80, 20, 160, 780], px); return [240, 792]; },
});

test('크게 보여 줄 술은 주종마다 돌아가며, 사진이 있는 것부터 고른다', async () => {
  for (const n of [1, 2, 3, 9, 42, 300]) {
    const stars = starsOf(n), cats = countOf(stars), has = new Set(['d5', 'd6', 'd8']), deck = await dress(stars, cats, null, props(async (id) => (has.has(id) ? id : null)));
    assert.equal(deck.main, Math.min(MOST, n), `${n}`);
    assert.equal(deck.cards.length, Math.min(CROWD, n), `${n}`);
    assert.equal(new Set(deck.cards.map((c) => c.star)).size, deck.cards.length);
    const main = deck.cards.slice(0, deck.main);
    assert.equal(new Set(main.map((c) => c.cat)).size, Math.min(MOST, cats.length), `${n}`);
    assert.equal(main.at(-1).cat, cats[0].cat); // 별이 가장 많은 주종이 마지막에 남는다
    if (n === 9) assert.deepEqual(main.map((c) => stars[c.star].id).sort(), ['d5', 'd6', 'd8']);
  }
});

test('사진을 받지 못하거나 읽지 못해도 병 그림으로 모두 채운다', async () => {
  const stars = starsOf(6, 2), fail = async (id) => { if (id === 'd0') throw new Error('offline'); return id === 'd1' ? 'broken' : null; };
  assert.equal((await dress(stars, countOf(stars), null, props(fail))).cards.length, 6);
});

// ── 카드의 벽 ──
test('카드의 열은 제자리로 느려지며 들어와, 살짝 지나쳤다가 멈춘다', () => {
  assert.ok(Math.abs(left(5, 0, 5)) < 1e-9 && left(0, 0, 1.4) > 2500);
  for (let t = 0; t < 1.39; t += 0.01) assert.ok(left(t, 0, 1.4) > left(t + 0.01, 0, 1.4), `${t}`);
  for (let t = 1.4; t < 3; t += 0.01) assert.ok(Math.abs(left(t, 0, 1.4)) < 22, `${t}`);
  assert.ok(Math.abs(left(2.4, 0, 1.4)) < 0.1);
});

test('벽에는 열마다 주인공이 하나씩 있고, 이웃한 카드는 다르며, 차례로 화면 한가운데에서 커진다', () => {
  for (const n of [2, 3, 5, 11, 24]) for (const main of [2, 3].filter((m) => m <= n)) {
    const T = timeline({ ...plan(1.5), cast: main }), cells = build(Array.from({ length: n }, (_, i) => CATS[i % 4]), main, T), why = `${n} ${main}`;
    const keys = cells.filter((c) => c.key >= 0).sort((a, b) => a.key - b.key);
    assert.deepEqual(keys.map((c) => c.card), Array.from({ length: main }, (_, i) => i), why);
    keys.forEach((c, i) => assert.ok(!i || (c.x > keys[i - 1].x && c.y > keys[i - 1].y), why)); // 왼쪽 위에서 오른쪽 아래로
    let most = 0; for (let t = T.cast; t < T.bands + 0.45; t += 1 / 36) most = Math.max(most, tilesAt(t, T, cells).length);
    assert.ok(most <= 30, `${why} ${most}`); // 한 번에 그릴 수 있는 카드의 수(shapes.ts 의 POOL)
    const still = tilesAt(T.zoom - 0.02, T, cells).filter((c) => c.y > 380 && c.y < 1640);
    if (n >= 11) assert.equal(new Set(still.map((c) => c.card)).size, still.length, why);
    else if (n > 2) still.forEach((a) => still.forEach((b) => assert.ok(a === b || a.card !== b.card || Math.hypot(a.x - b.x, a.y - b.y) > 400, why)));
    [T.zoom, ...T.turns].forEach((at, j) => {
      const c = tilesAt(at + 1, T, cells).find((x) => x.key === j);
      assert.ok(Math.abs(c.x - W / 2) < 2 && Math.abs(c.y + (CARD.h * c.size) / 2 - FOOT) < 8 && c.lit > 0.99 && c.soft < 0.2, `${why} ${j} ${c.x} ${c.y}`);
      tilesAt(at + 1, T, cells).filter((x) => x.key !== j).forEach((x) => assert.ok(x.lit < 0.35, why));
    });
  }
});

test('기록이 하나면 카드 한 장만 가운데에 뜬다', () => {
  const T = timeline({ ...plan(0.2), cast: 1, mix: false, taste: false }), cells = build(['beer'], 1, T);
  assert.equal(cells.length, 1);
  const [c] = tilesAt(T.zoom + 1, T, cells);
  assert.ok(Math.abs(c.x - W / 2) < 1 && c.lit === 1);
});

// ── 취향 행성 ──
test('취향은 맛을 아는 술이 셋은 있어야 말한다. 행성의 차례는 육각 그래프에서 뻗은 길이와 같다', () => {
  const list = scored().slice(0, 7).map((s, i) => { const d = drinkFrom(s); return { id: d.id, ...d.names, cat: d.cat, cl: d.cl, abv: d.abv, iso: d.iso, at: i + 1 }; });
  assert.deepEqual([palateOf(list.slice(0, 2)), palateOf([]), weigh(null)], [null, null, null]);
  const { sides, turn } = palateOf(list), orbs = orbsOf(weigh(sides));
  assert.deepEqual([sides.length, orbs.length, !!turn, palateOf(list.slice(0, 5)).turn], [6, 6, true, null]);
  assert.deepEqual(orbs.map((o) => o.axis), [0, 1, 2, 3, 4, 5].sort((a, b) => sides[b] - sides[a]), '보통보다 약한 맛도 작은 행성으로 남는다');
});

test('향과 맛의 몫은 더하면 꼭 100%다', () => {
  for (const radar of [[1, 1, 1, 1, 1, 1], [5, 0, 0, 0, 0, 0], [3.1, 2.4, 2.2, 1.7, 0.9, 2.6], [1, 1, 1, 0, 0, 0]]) assert.equal(shares(radar).reduce((a, b) => a + b, 0), 100, `${radar}`);
});

test('행성은 센 것부터 크고, 서로 겹치지 않으며, 정해진 자리를 벗어나지 않는다', () => {
  for (const radar of [[1, 1, 1, 1, 1, 1], [5, 0, 0, 0, 0, 0], [5, 0.1, 0.1, 0.1, 0.1, 0.1], [3.1, 2.4, 2.2, 1.7, 0.9, 2.6], [0, 4, 0, 0, 3, 0]]) {
    const orbs = orbsOf(radar), why = `${radar}`;
    assert.equal(orbs.length, radar.filter((v) => v > 0).length, why);
    orbs.forEach((o, i) => {
      assert.ok(!i || (o.r <= orbs[i - 1].r && radar[o.axis] <= radar[orbs[i - 1].axis]), why);
      assert.ok(Math.abs(o.x - CENTER[0]) + o.r <= 483 && Math.abs(o.y - CENTER[1]) + o.r <= 441, `${why} ${i}`);
      orbs.slice(i + 1).forEach((q) => assert.ok(Math.hypot(o.x - q.x, o.y - q.y) > o.r + q.r, why));
    });
  }
  assert.deepEqual([orbsOf(null), orbsOf([0, 0, 0, 0, 0, 0])], [[], []]);
});

test('주종의 띠는 저마다 다른 행성으로 말리고, 띠의 간격은 별의 수를 따른다', () => {
  const orbs = orbsOf([3, 2, 4, 1, 1, 2]);
  for (const cats of [['whisky'], ['whisky', 'beer'], CATS]) { const k = pairs(cats, orbs); assert.deepEqual(k.slice().sort(), [0, 1, 2, 3, 4, 5]); }
  const one = pairs(CATS, orbsOf([5, 0, 0, 0, 0, 0])); // 행성이 모자라면 남은 띠는 짝이 없다
  assert.deepEqual([one.length, one.filter((k) => k < 0).length], [4, 3]);
  const bands = crests([18, 9, 9, 6]);
  bands.forEach((b, i) => assert.ok(!i || b.top > bands[i - 1].top));
  assert.ok(bands[0].deep > bands[1].deep && bands.at(-1).top < LABEL - 200);
});

test('화면을 덮는 도형은 어떤 구성에서도 셀 수 있는 값이고, 우주가 돌 때는 사라진다', () => {
  for (const p of PLANS.filter((x) => x.mix || !x.taste)) {
    const T = timeline(p), orbs = p.taste ? orbsOf([3, 2, 4, 1, 1, 2]) : [], cats = countOf(starsOf(p.mix ? 9 : 1));
    for (let t = T.dive; t < T.finale + 0.9; t += 0.05) for (const a of lookAt(t, T, cats, CATS.slice(0, p.cast), orbs, 460).arcs) for (const k of ['x', 'top', 'r', 'deep', 'body', 'glow', 'whole']) assert.ok(Number.isFinite(a[k]), `${JSON.stringify(p)} ${t} ${k}`);
    assert.equal(lookAt(T.finale + 1, T, cats, [], orbs, 460), null);
  }
});

test('로고는 맨 아래 라벨에서 떠올라 화면 한가운데에서 커진다', () => {
  const T = timeline(plan(1.5)), a = logoAt(T.outro - 1, T), b = logoAt(T.end, T);
  assert.ok(a.size < 60 && Math.abs(a.y - LABEL) < 5 && a.y < H);
  assert.ok(b.size > 500 && b.x === W / 2 && b.y < H / 2);
});

// ── 글자 ──
test('긴 이름은 자르지 않고 줄이거나 두 줄로 나눈다', () => {
  assert.deepEqual(fitLines('Yebisu', 58, 44, 806, width), { lines: ['Yebisu'], size: 58 });
  const long = 'Domaine de la Romanee Conti Grands Echezeaux Grand Cru', two = fitLines(long, 58, 44, 806, width);
  assert.equal(two.lines.length, 2);
  assert.equal(two.lines.join(' '), long);
  two.lines.forEach((line) => assert.ok(width(line, two.size) <= 806.01));
  const one = fitLines('Supercalifragilisticexpialidocious', 58, 44, 400, width);
  assert.equal(one.lines.length, 1);
  assert.ok(width(one.lines[0], one.size) <= 400.01);
});

test('선분이 상자 안을 지나는 길이', () => {
  assert.equal(inside(-10, 5, 30, 5, [0, 0, 20, 10]), 20);
  assert.equal(inside(-10, 50, 30, 50, [0, 0, 20, 10]), 0);
  assert.equal(inside(5, 5, 9, 8, [0, 0, 20, 10]), 5);
});
