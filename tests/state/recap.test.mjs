// 내 우주 영상의 계산 — 이름 줄이기, 주인공 고르기, 술 사진을 표지에 놓기, 취향을 말로, 글자를 줄에 맞추기, 지구를 도는 길
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
globalThis.require = createRequire(new URL('../../src/three/places.ts', import.meta.url)); // 앱에서는 Metro 가 읽어 주는 지도 JSON
const { short, shortAll } = await import('../../src/recap/names.ts');
const { HEROES, heroesOf, ranked } = await import('../../src/recap/heroes.ts');
const { artOf, coverOf, frame, label } = await import('../../src/recap/covers.ts');
const { palateOf } = await import('../../src/recap/palate.ts');
const { tasteWords } = await import('../../src/recap/scenes.ts');
const { pen, SEMI } = await import('../../src/recap/marks.ts');
const { tripOf, STAY, TRIP } = await import('../../src/recap/earth.ts');
const { drinkFrom, scored } = await import('../../src/data/scores.ts');
const { setLang } = await import('../../src/i18n/index.ts');

afterEach(() => setLang('en'));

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

// ── 주인공 ──
const RECORDS = Array.from({ length: 9 }, (_, i) => ({ id: `r${i}`, at: 100 + i }));
const like = (...ids) => Object.fromEntries(ids.map((id) => [id, 'like']));

test('주인공은 좋아요한 술을 최근에 기록한 차례로 앞세우고, 모자라면 나머지 최근의 술로 채운다', () => {
  assert.equal(HEROES, 5);
  assert.deepEqual(heroesOf(RECORDS), ['r8', 'r7', 'r6', 'r5', 'r4']); // 좋아요가 없으면 최근 술
  assert.deepEqual(heroesOf(RECORDS, like('r1', 'r4')), ['r4', 'r1', 'r8', 'r7', 'r6']);
  assert.deepEqual(heroesOf(RECORDS, like('r0', 'r1', 'r2', 'r3', 'r4', 'r5')), ['r5', 'r4', 'r3', 'r2', 'r1']); // 여섯이면 가장 최근의 다섯
  assert.deepEqual(heroesOf(RECORDS.slice(0, 2), like('r0')), ['r0', 'r1']);
  assert.deepEqual(heroesOf([]), []);
});

test('고르는 화면도 같은 차례로 모두 늘어놓는다. 기록한 때를 모르는 술은 뒤로 간다', () => {
  const list = [{ id: 'x' }, ...RECORDS.slice(0, 3), { id: 'y' }];
  assert.deepEqual(ranked(list, like('r0', 'x')).map((r) => r.id), ['r0', 'x', 'r2', 'r1', 'y']);
  assert.deepEqual(list.map((r) => r.id), ['x', 'r0', 'r1', 'r2', 'y'], '기록의 차례는 바꾸지 않는다');
});

// ── 술 표지 ──
// 가짜 사진 — 바탕(ground)에 어두운 병(x0–x1, y0–y1)을 세운다. ground 가 null 이면 배경까지 찍힌 사진처럼 얼룩덜룩하게, 'clear' 면 배경을 투명하게 채운다
function shot(w, h, ground, [x0, y0, x1, y1] = [0, 0, 0, 0], px = new Uint8Array(w * h * 4)) {
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, on = x >= x0 && x < x1 && y >= y0 && y < y1, c = on ? 40 : ground === 'clear' ? 0 : ground ?? (x * 37 + y * 91) % 256;
    px[i] = px[i + 1] = px[i + 2] = c; px[i + 3] = on || ground !== 'clear' ? 255 : 0;
  }
  return px;
}
const BOTTLE = [260, 100, 340, 700];

test('사진은 찍힌 모양에 따라 놓는다 — 투명하면 병만, 바탕이 밝고 고르면 물들이고, 배경까지 찍혔으면 가득 채운다', () => {
  for (const [ground, how] of [['clear', 'cut'], [255, 'plate'], [120, 'fill'], [null, 'fill']]) {
    const put = frame(shot(600, 800, ground, BOTTLE), 600, 800, 480), [x, y, w, h] = put.at, why = `${ground}`;
    assert.equal(put.how, how, why);
    assert.ok(Math.abs(w / h - 600 / 800) < 1e-6, `${why} 찌그러지지 않는다`);
    if (ground === null) assert.ok(x - w / 2 <= 0 && x + w / 2 >= 1 && y - h / 2 <= 0 && y + h / 2 >= 1, `${why} 빈 곳이 없다`);
    else { // 병이 표지의 가운데에, 표지보다 조금 크게
      const left = x + (260 / 600 - 0.5) * w, right = x + (340 / 600 - 0.5) * w, tall = (600 / 800) * h;
      assert.ok(Math.abs((left + right) / 2 - 0.5) < 0.01 && tall > 1.1 && tall < 1.4, `${why} ${left} ${right} ${tall}`);
    }
  }
  assert.ok(frame(shot(600, 800, 'clear', BOTTLE), 600, 800, 480, 0.09).tilt === 0.09 && frame(shot(600, 800, 255, BOTTLE), 600, 800, 480, 0.09).tilt === 0); // 배경이 있는 사진을 기울이면 네모난 자국이 보인다
});

test('바탕이 양옆으로 갈수록 살짝 어두운 사진은 고르게 맞추고, 고른 사진은 건드리지 않는다', () => {
  const w = 200, h = 400, px = shot(w, h, 255, [70, 10, 130, 390]), bottle = (x, y) => x >= 70 && x < 130 && y >= 10 && y < 390;
  for (let y = 100; y < 300; y++) for (let x = 0; x < w; x++) if (!bottle(x, y)) px.fill(x < 100 ? 238 : 243, (y * w + x) * 4, (y * w + x) * 4 + 3);
  assert.equal(frame(px, w, h, 320).how, 'plate');
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const v = px[(y * w + x) * 4]; assert.ok(bottle(x, y) ? v >= 40 && v < 44 : v >= 249, `${x},${y} ${v}`); }
  const even = shot(600, 800, 253, BOTTLE), before = even.slice();
  frame(even, 600, 800, 480);
  assert.deepEqual(even, before);
});

test('너무 작거나 빈 사진은 쓰지 않는다. 작은 병은 흐려지지 않을 만큼만 키운다', () => {
  assert.equal(frame(shot(200, 260, null), 200, 260, 720), null);
  assert.equal(frame(shot(120, 160, 255, [50, 20, 70, 140]), 120, 160, 480), null);
  assert.equal(frame(shot(600, 800, 255), 600, 800, 480), null);
  const small = frame(shot(200, 300, 255, [80, 20, 120, 280]), 200, 300, 650), tall = (260 / 300) * small.at[3];
  assert.ok(tall < 1.02 && tall > 0.95, `${tall}`); // 260px 짜리 병을 650px 자리에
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

test('사진이 없거나 읽지 못하면 라벨을 쓴 병 그림으로 채우고, 진짜 사진만 쓸 곳은 비워 둔다', () => {
  const room = new Uint8Array(1200 * 1200 * 4), read = [], star = { cat: 'wine', cl: 'red', label: 'Barolo' };
  const props = { measure, art: Object.fromEntries(['whisky', 'clear', 'red', 'white', 'spark', 'beer', 'sake'].map((k) => [k, `art-${k}`])), picture: (uri, texts, px) => { read.push([uri, texts.map((t) => t.text).join(' ')]); if (uri === 'broken') return []; shot(600, 800, 'clear', BOTTLE, px); return [600, 800]; } };
  assert.equal(coverOf(star, 'photo', 480, 0.09, room, props).how, 'cut');
  for (const uri of [null, 'broken']) assert.ok(coverOf(star, uri, 480, 0.09, room, props), `${uri}`);
  assert.deepEqual(read, [['photo', ''], ['art-red', 'Barolo'], ['broken', ''], ['art-red', 'Barolo']]);
  for (const uri of [null, 'broken']) assert.equal(coverOf(star, uri, 320, 0.09, room, props, true), null);
});

// ── 취향 ──
test('취향은 맛을 아는 술이 셋은 있어야 말한다', () => {
  const list = scored().slice(0, 7).map((s, i) => { const d = drinkFrom(s); return { id: d.id, ...d.names, cat: d.cat, cl: d.cl, abv: d.abv, iso: d.iso, at: i + 1 }; });
  assert.deepEqual([palateOf(list.slice(0, 2)), palateOf([])], [null, null]);
  assert.equal(palateOf(list).sides.length, 6);
});

test('두 갈래가 비슷하면 함께 말하고, 하나가 뚜렷하면 그것만 말한다', () => {
  setLang('ko');
  const one = tasteWords({ sides: [2, 0, 0, 0, 0, 0] }), two = tasteWords({ sides: [2, 2, 0, 0, 0, 0] });
  assert.ok(two.likes.startsWith(one.likes) && two.likes.length > one.likes.length && two.short.includes('·'), `${one.likes} / ${two.likes}`);
});

// ── 글자 ──
test('긴 이름은 자르지 않고 줄이거나 두 줄로 나눈다', () => {
  const p = pen(measure), long = 'Domaine de la Romanee Conti Grands Echezeaux Grand Cru', two = p.wrap(long, 58, 44, 806), one = p.wrap('Supercalifragilisticexpialidocious', 58, 44, 400);
  assert.deepEqual(p.wrap('Yebisu', 58, 44, 806), { lines: ['Yebisu'], size: 58 });
  assert.equal(two.lines.length, 2);
  assert.equal(two.lines.join(' '), long);
  for (const { lines, size, max } of [{ ...two, max: 806 }, { ...one, max: 400 }]) lines.forEach((l) => assert.ok(p.width(l, size) <= max + 0.01, l));
  assert.equal(one.lines.length, 1);
});

test('한 줄에 크기와 글꼴이 다른 글이 섞여도 이어지고, 맞춘 쪽을 지킨다', () => {
  const p = pen(measure), runs = [{ text: '42' }, { text: '종', k: 0.3, font: SEMI }];
  for (const [align, edge] of [['left', (m) => m[0].x], ['right', (m) => m.at(-1).x + m.at(-1).wide], ['center', (m) => (m[0].x + m.at(-1).x + m.at(-1).wide) / 2]]) {
    const line = p.line(runs, 540, 900, 200, { ink: '#ffffff', align });
    assert.ok(Math.abs(edge(line) - 540) < 2.5, `${align} ${edge(line)}`);
    assert.ok(line[1].x >= line[0].x + line[0].wide - 3 && line[1].x < line[0].x + line[0].wide + 3 && line[0].y === line[1].y, align);
  }
  assert.deepEqual(p.line('안 보인다', 540, 900, 50, { ink: '#ffffff', alpha: 0 }), []);
});

// ── 지구 ── [경도, 위도] — 나라마다 별을 조금씩 흩어 놓는다
const LANDS = { 56: [4, 51], 826: [-4, 57], 380: [8, 44], 250: [2, 46], 392: [138, 36], 410: [127, 37], 158: [121, 24], 840: [-85, 38], 152: [-71, -33], 554: [174, -41], 356: [77, 15] };
const homes = (list) => list.map((iso, i) => {
  const a = ((LANDS[iso][0] + Math.sin(i * 7) * 1.5) * Math.PI) / 180, b = (LANDS[iso][1] * Math.PI) / 180;
  return { id: `${iso}-${i}`, iso: `${iso}`.padStart(3, '0'), globe: [Math.cos(b) * Math.cos(a), Math.sin(b), -Math.cos(b) * Math.sin(a)] };
});
const TOURS = [[826], [56, 380, 158], [826, 392, 840], [250, 356, 152], [392, 410, 158, 392], [840, 152], [392, 152, 554, 56, 840], [56, 826, 826, 826, 392, 392, 840, 250, 250, 380, 158, 410, 152]];

test('술이 많은 나라부터 셋까지 찾아가고, 그 나라는 이름이 뜨는 동안 화면에 있다', () => {
  for (const list of TOURS) {
    const trip = tripOf(homes(list)), why = list.join(' '), count = (h) => h.stars.length;
    assert.equal(trip.homes.length, new Set(list).size, why);
    trip.homes.forEach((h, i) => assert.ok(!i || count(h) <= count(trip.homes[i - 1]), why));
    assert.deepEqual(trip.stops, trip.homes.slice(0, 3), why);
    assert.ok(Math.abs(trip.wide - (TRIP + STAY * trip.stops.length)) < 1e-9 && trip.long > trip.wide + 2, why);
    trip.stops.forEach((h, i) => {
      for (const t of [0.4, 0.8, 1.3]) { // 멈춘 동안 — 바라보는 곳에서 벗어난 각
        const { lon, lat, r } = trip.view(TRIP + STAY * i + t), up = lat + Math.asin(Math.min(1, Math.max(-1, (r - 0.955) / r)));
        const off = Math.acos(Math.min(1, Math.sin(up) * Math.sin(h.lat) + Math.cos(up) * Math.cos(h.lat) * Math.cos(lon - h.lon)));
        assert.ok(off < 0.42, `${why} · ${h.iso} ${t} ${off.toFixed(2)}`);
      }
      assert.ok(Math.abs(h.at - (TRIP + STAY * i)) < 1e-9, why); // 닿는 때에 켜진다
    });
    trip.homes.forEach((h) => assert.ok(h.at > 0 && h.at < trip.long - 1, `${why} ${h.iso} ${h.at}`));
  }
});

test('지구는 어느 순간에도 튀지 않는다', () => {
  for (const list of TOURS) {
    const trip = tripOf(homes(list)), at = (t) => { const v = trip.view(t); return [v.lon, v.lat, v.r, v.y]; }, step = 1 / 30;
    for (let t = 0; t < trip.long - 2 * step; t += step) {
      const [a, b, c] = [at(t), at(t + step), at(t + 2 * step)];
      a.forEach((v, k) => assert.ok(Math.abs(c[k] - 2 * b[k] + v) < (k ? 0.04 : 0.1), `${list} ${t.toFixed(2)} [${k}] ${(b[k] - v).toFixed(3)}`)); // 한 장 사이에 빠르기가 바뀌는 정도. 가장 크게 도는 것은 물러나며 한 바퀴 휘돌 때다
    }
  }
});

test('고향을 모르는 별이 섞여도 지구 계산이 깨지지 않는다', () => {
  const lost = { id: 'a', iso: null, globe: null }, trip = tripOf([lost, ...homes([392, 826])]);
  assert.deepEqual(trip.homes.map((h) => h.iso).sort(), ['392', '826']);
  assert.deepEqual(trip.homes.flatMap((h) => h.stars).sort(), [1, 2]);
});
