// 내 우주 영상 — 이름 줄이기, 시간표, 영상 위 글자와 별 지도의 배치
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { byCare, short } from '../../src/recap/names.ts';
import { birthTimes, H, timeline, W } from '../../src/recap/timeline.ts';
import { fitLines, flow, inside, makeOverlay, makePosters, PAGE, pages } from '../../src/recap/overlay.ts';
import { clearFavorites, markFavorite } from '../../src/collection/favorites.ts';
import { setLang } from '../../src/i18n/index.ts';

afterEach(() => { setLang('en'); clearFavorites(); });

// 글자마다 폭이 같은 가짜 자 — 크기 100 일 때 라틴 55, 한글 90
const measure = (texts) => texts.map((t) => [...t].reduce((w, c) => w + (/[가-힣]/.test(c) ? 90 : 55), 0));
const width = (text, size) => (measure([text])[0] * size) / 100;

const NAMES = ['Lagavulin 16', 'Yebisu', 'Dassai 23', 'Ardbeg 10', 'Guinness Draught', 'Barolo Monfortino Riserva', 'Kubota Manju', 'Macallan 12 Sherry Oak'];
const CATS = ['whisky', 'beer', 'sake', 'whisky', 'beer', 'wine', 'sake', 'whisky'];
const ISO = ['826', '392', '392', '826', null, null, '392', '826'];
const sample = (n) => Array.from({ length: n }, (_, i) => ({
  id: `b${i}`, n: `${NAMES[i % 8]}${i > 7 ? ` No ${i}` : ''}`, cat: CATS[i % 8], cl: ['peat', 'lager', 'ginjo', 'sherry', 'stout', 'red', 'junmai', 'sherry'][i % 8],
  iso: ISO[i % 8], abv: null, at: new Date(2026, i % 12, 1 + (i % 28)).getTime(),
}));

// 실제 3D 장면 대신, 천천히 도는 별들의 자리를 주는 가짜 무대
function stageOf(records, loved) {
  const stars = records.slice().sort((a, b) => a.at - b.at).map((r) => ({ id: r.id, name: short(r.n, r.cat), cat: r.cat, cl: r.cl, iso: r.iso, at: r.at, sky: [0, 0, 0], globe: r.iso ? [1, 0, 0] : null }));
  const time = timeline({ chart: true, globe: true, loved: loved.length > 0 });
  const births = birthTimes(stars.length, time);
  const whisky = stars.flatMap((s, i) => (s.cat === 'whisky' ? [i] : []));
  return {
    stars, births, topCat: 'whisky', time,
    homes: [{ iso: '392', t: time.land + 0.1 }, { iso: '826', t: time.land + 1.2 }].filter((c) => stars.some((s) => s.iso === c.iso)),
    edges: whisky.slice(1).map((b, k) => ({ a: whisky[k], b, t: Math.max(births[whisky[k]], births[b]) })),
    screens: (t) => new Float32Array(stars.flatMap((_, i) => { const a = i * 2.4 + t * 0.1, r = 90 + 330 * Math.sqrt((i + 1) / stars.length); return [W / 2 + Math.cos(a) * r, 1080 + Math.sin(a) * r * 1.3]; })),
  };
}
function setup(n, { names = true, loved = names ? ['b0', 'b1', 'b2', 'b3', 'b5'].slice(0, n) : [] } = {}) {
  const records = sample(n), stage = stageOf(records, loved);
  const options = { records, loved, names, measure, art: { logo: 'logo', shade: 'shade', veil: 'veil' } };
  return { records, stage, options, overlay: makeOverlay(stage, options) };
}
const frames = (s) => Array.from({ length: Math.round(s.stage.time.end * 30) }, (_, i) => ({ t: i / 30, texts: s.overlay(i / 30).texts }));
function boxOf(x) {
  const w = Math.min(width(x.text, x.size), x.maxWidth ?? Infinity), left = x.align === 'left' ? x.x : x.align === 'right' ? x.x - w : x.x - w / 2;
  return [left, x.y - x.size * 0.6, left + w, x.y + x.size * 0.6];
}

test('이름에서 산지 괄호·숙성 연수 표기·와인 빈티지만 덜어 낸다', () => {
  assert.equal(short('Lagavulin 16 Year Old (Islay, Scotland)', 'whisky'), 'Lagavulin 16');
  assert.equal(short('Chateau Margaux 2015', 'wine'), 'Chateau Margaux');
  assert.equal(short('Yamazaki 2015 Edition', 'whisky'), 'Yamazaki 2015 Edition');
  assert.equal(short('Port 1991 Vintage', 'wine'), 'Port 1991');
  assert.equal(short('(Islay)', 'whisky'), '(Islay)');
  assert.equal(short('산토리 가쿠빈', 'whisky'), '산토리 가쿠빈');
});

test('아끼는 별 후보는 관심 표시가 먼저, 그다음 최근 기록이다', () => {
  markFavorite('b1', true);
  const order = byCare([{ id: 'b0', at: 5 }, { id: 'b1', at: 1 }, { id: 'b2', at: 9 }, { id: 'b3' }]).map((r) => r.id);
  assert.deepEqual(order, ['b1', 'b2', 'b0', 'b3']);
});

test('어떤 장면이 빠져도 20초를 넘지 않고, 카메라가 갑자기 돌지 않는다', () => {
  for (const chart of [true, false]) for (const globe of [true, false]) for (const loved of [true, false]) {
    const plan = JSON.stringify({ chart, globe, loved }), T = timeline({ chart, globe, loved });
    assert.ok(T.end <= 20 && T.end > 8, plan);
    assert.equal(T.keys.at(-1)[0].toFixed(3), T.end.toFixed(3), plan);
    T.keys.forEach((k, i) => { if (i) assert.ok(k[0] > T.keys[i - 1][0], plan); });
    const spin = globe ? [T.globe - 0.3, T.landed + 0.6] : [0, 0]; // 지구본은 일부러 빠르게 돈다
    for (let t = 0; t < T.end; t += 1 / 30) {
      const a = T.camera(t), b = T.camera(t + 1 / 30);
      if (t < spin[0] || t > spin[1]) assert.ok(Math.abs(b.th - a.th) * 30 < 0.75, `${plan} ${t.toFixed(2)} ${((b.th - a.th) * 30).toFixed(2)}`);
      assert.ok(a.r > 3, plan);
    }
  }
});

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

for (const [lang, n] of [['ko', 1], ['ko', 3], ['ko', 8], ['ko', 42], ['en', 42], ['ko', 300]]) {
  test(`이름표는 화면 안에 있고 서로 겹치지 않는다 — ${lang}, 기록 ${n}개`, () => {
    setLang(lang);
    const s = setup(n), names = new Set(s.stage.stars.map((x) => x.name)), shown = new Set();
    for (const { t, texts } of frames(s)) {
      for (const x of texts) {
        const [l, top, r, b] = boxOf(x);
        assert.ok(l >= 20 && r <= W - 20 && top > 0 && b < H, `${t.toFixed(2)} ${x.text}`);
      }
      const tags = texts.filter((x) => x.size === 38 && names.has(x.text) && x.alpha > 0.5);
      tags.forEach((x, i) => {
        shown.add(x.text);
        const a = boxOf(x);
        for (const y of tags.slice(i + 1)) { const c = boxOf(y); assert.ok(a[2] < c[0] || c[2] < a[0] || a[3] < c[1] || c[3] < a[1], `${t.toFixed(2)} ${x.text} / ${y.text}`); }
      });
    }
    if (n >= 42) assert.ok(shown.size >= 8, `${shown.size}`);
  });
}

test('별이 몇 개뿐이면 모두 이름을 달고 장면 끝까지 남는다', () => {
  setLang('ko');
  for (const n of [1, 2, 3, 4, 6]) {
    const s = setup(n), { births, time, stars } = s.stage;
    births.forEach((t, i) => assert.ok(Number.isFinite(t) && (!i || t > births[i - 1]) && t < time.grown - 0.79, `${n} ${births}`));
    const last = s.overlay(time.grown - 0.2).texts.filter((x) => x.size === 38).map((x) => x.text);
    if (n <= 4) assert.deepEqual(last.sort(), stars.map((x) => x.name).sort());
    else assert.ok(last.length >= n - 1, `${n} ${last}`); // 여섯쯤 되면 긴 이름 하나는 자리가 없을 수 있다
  }
});

test('이름을 숨기면 어느 장면에도 이름이 나오지 않는다', () => {
  for (const lang of ['ko', 'en']) {
    setLang(lang);
    const s = setup(42, { names: false }), names = s.stage.stars.map((x) => x.name);
    for (const { texts } of frames(s)) for (const x of texts) assert.ok(!names.some((n) => x.text.includes(n)), x.text);
  }
});

test('마신 양으로 읽힐 말을 쓰지 않고, 언어가 섞이지 않는다', () => {
  for (const lang of ['ko', 'en']) {
    setLang(lang);
    const s = setup(42), names = new Set(s.stage.stars.map((x) => x.name));
    const all = new Set([...frames(s).flatMap((f) => f.texts), ...makePosters(s.stage, s.options).flatMap((p) => p.texts)].map((x) => x.text));
    for (const text of all) {
      assert.doesNotMatch(text, /\d\s*(병|bottle)|drank|ABV|%/i, text);
      if (lang === 'en') assert.doesNotMatch(text, /[가-힣]/, text);
    }
    assert.ok([...all].some((x) => names.has(x)));
  }
});

test('별이 하나뿐인 나라에는 "외 0종"을 붙이지 않는다', () => {
  setLang('ko');
  const s = setup(2); // 영국 하나, 일본 하나
  const all = frames(s).flatMap((f) => f.texts.map((x) => x.text));
  assert.ok(all.some((x) => x.endsWith('Lagavulin 16') && x.includes(' · ')));
  assert.ok(!all.some((x) => / 외 0종/.test(x)));
});

test('기록한 때를 모르면 날짜를 지어내지 않는다', () => {
  setLang('ko');
  const records = sample(8).map(({ at, ...r }) => r), stage = stageOf(sample(8), ['b0']);
  stage.stars.forEach((s) => { s.at = 0; });
  const options = { records, loved: ['b0'], names: true, measure, art: { logo: '', shade: '', veil: '' } };
  const texts = [...frames({ stage, overlay: makeOverlay(stage, options) }).flatMap((f) => f.texts), ...makePosters(stage, options).flatMap((p) => p.texts)];
  assert.ok(!texts.some((x) => /1970|\d월|undefined|NaN|Invalid/.test(x.text)));
});

test('별 지도는 모든 이름을 한 번씩 담고, 많으면 여러 장으로 나눈다', () => {
  setLang('ko');
  for (const [n, sheets] of [[1, 1], [5, 1], [42, 1], [60, 1], [61, 2], [300, 5]]) {
    const s = setup(n), posters = makePosters(s.stage, s.options);
    assert.equal(posters.length, sheets, `${n}`);
    const split = pages(s.stage.stars);
    assert.deepEqual(split.flat().flatMap((g) => g.ids).sort((a, b) => a - b), s.stage.stars.map((_, i) => i));
    split.forEach((groups) => assert.ok(groups.reduce((sum, g) => sum + g.ids.length, 0) <= PAGE));
    posters.forEach((p) => {
      assert.equal(p.only === null, posters.length === 1);
      for (const x of p.texts) { const [l, top, r, b] = boxOf(x); assert.ok(l >= 20 && r <= W - 20 && top > 0 && b < H - 40, `${n} ${x.text}`); }
    });
  }
});

test('별 지도의 이름은 폭을 넘지 않고, 적을수록 크게 쓴다', () => {
  const few = flow([['Yebisu', 'Guinness Draught']], measure), many = flow([sample(60).map((r) => r.n)], measure);
  assert.ok(few.size > many.size && many.size > 12, `${few.size} ${many.size}`);
  many.rows.flat().forEach((line) => assert.ok(width(line, many.size) <= 956.5, line));
});
