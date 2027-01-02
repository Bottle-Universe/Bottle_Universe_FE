// 내 우주 영상 한 편 — 앱이 정하는 글자와 사진의 자리(film.ts · scenes.ts), 배경 음악의 악보(score.ts)를 처음부터 끝까지 살핀다. 그리지는 않는다
import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
globalThis.require = createRequire(new URL('../../src/three/places.ts', import.meta.url)); // 앱에서는 Metro 가 읽어 주는 지도 JSON
const { Platform } = await import('../auth/stubs/react-native.mjs');
const { filmOf, nameOf } = await import('../../src/recap/film.ts');
const { heroesOf } = await import('../../src/recap/heroes.ts');
const { BRAND, LABEL } = await import('../../src/recap/marks.ts');
const { SKY } = await import('../../src/recap/night.ts');
const { palateOf } = await import('../../src/recap/palate.ts');
const { tasteWords } = await import('../../src/recap/scenes.ts');
const { makeScore, noteOf } = await import('../../src/recap/score.ts');
const { daysOf, toStars } = await import('../../src/recap/stars.ts');
const { BEAT, H, W } = await import('../../src/recap/time.ts');
const { scored, drinkFrom } = await import('../../src/data/scores.ts');
const { setLang } = await import('../../src/i18n/index.ts');

beforeEach(() => setLang('ko'));
afterEach(() => setLang('en'));

// 글자마다 폭이 같은 가짜 자 — 크기 100 일 때의 폭. 넓은 제목 글꼴은 라틴 66, 한글·한자 98 · 본문은 55, 88
const measure = (texts, font = '') => texts.map((t) => [...t].reduce((w, c) => w + (/[\u3040-\u9fff가-힣]/.test(c) ? 88 : 55) + (font.startsWith('BUWide') ? 10.5 : 0), 0));
const DRINKS = [ // 라벨의 이름, 한국어, 영어, 주종, 갈래, 원산지
  ['Lagavulin 16 Year Old', '라가불린 16년', 'Lagavulin 16', 'whisky', 'peat', '826'], ['Yebisu', null, null, 'beer', 'lager', '392'],
  ['獺祭 二割三分', '닷사이 23', 'Dassai 23', 'sake', 'ginjo', '392'], ['Ardbeg 10', '아드벡 10년', 'Ardbeg 10', 'whisky', 'peat', '826'],
  ['Guinness Draught', null, null, 'beer', 'stout', '372'], ['Barolo Monfortino Riserva 2015', null, null, 'wine', 'red', '380'],
  ['久保田 萬寿', '쿠보타 만쥬', 'Kubota Manju', 'sake', 'junmai', null], ['Macallan 12 Year Old Sherry Oak', '맥캘란 12년 셰리 오크', 'Macallan 12 Sherry Oak', 'whisky', 'sherry', '826'],
];
const sample = (n, dated = true) => Array.from({ length: n }, (_, i) => {
  const [name, ko, en, cat, cl, iso] = DRINKS[i % 8], more = i > 7 ? ` No ${i}` : '';
  return { id: `b${i}`, n: name + more, nk: ko && ko + more, ne: en && en + more, cat, cl, iso, abv: null, ...(dated && { at: new Date(2026, i % 12, 1 + (i % 28)).getTime() }) };
});
const known = scored().slice(0, 9).map((s, i) => { const d = drinkFrom(s); return { id: d.id, ...d.names, cat: d.cat, cl: d.cl, abv: d.abv, iso: d.iso, at: new Date(2026, i, 3).getTime() }; }); // 향미 점수가 있는 술 — 취향을 말할 수 있다

// 앱의 만들기 코드(make.ts)와 같은 방법으로 이야기를 꾸린다. photos: 뒤에 흩어 놓을 사진이 몇 장이나 있는지
function story(records, { nickname = null, likes = {}, heroes = heroesOf(records, likes), photos = 24 } = {}) {
  const stars = toStars(records, likes), at = new Map(stars.map((s, i) => [s.id, i])), picks = heroes.map((id) => at.get(id));
  return { stars, heroes: picks, crowd: stars.map((_, i) => i).filter((i) => i && !picks.includes(i)).slice(0, photos), palate: palateOf(records, likes), nickname, measure };
}
const film = (records, o) => filmOf(story(records, o)), scene = (f, id) => f.scenes.find((s) => s.id === id), ids = (f) => f.scenes.map((s) => s.id);
const moments = (long, step = 1 / 12) => Array.from({ length: Math.ceil(long / step) }, (_, i) => i * step);
const words = (f, t) => f.frame(t).marks.filter((m) => m.kind === 'word'), read = (f, t, least = 0.5) => words(f, t).filter((m) => m.alpha > least).map((m) => m.text); // t: 영상의 시각
const said = (c, t, least = 0.5) => c.marks(t).filter((m) => m.kind === 'word' && m.alpha > least).map((m) => m.text); // 한 장면이 하는 말. t: 그 장면의 시각
const spoken = (f) => [...new Set([...moments(f.long).flatMap((t) => words(f, t).map((m) => m.text)), ...f.face.marks.flatMap((m) => m.text ?? [])])];
const boxOf = (m) => { const mid = m.y - 0.355 * m.size, half = m.size * (/^\d+$/.test(m.text) ? 0.36 : 0.41); return [m.x, mid - half, m.x + m.wide, mid + half]; }; // m.y 는 글자의 밑줄
const lap = (a, b) => [Math.min(a[2], b[2]) - Math.max(a[0], b[0]), Math.min(a[3], b[3]) - Math.max(a[1], b[1])]; // 겹친 폭과 높이

const LONG = '보틀유니버스를사랑하는사람들모임여러분들', LONGEN = 'MidnightWhiskyWander'; // 앱이 받는 가장 긴 닉네임(20자)
const CASES = [
  ...[1, 2, 3, 6, 8, 42, 300].map((n) => [`기록 ${n}개`, sample(n)]), ['취향을 아는 기록', known], ['뒤에 놓을 사진이 없음', sample(42), { photos: 0 }], ['원산지를 모름', sample(8).map((r) => ({ ...r, iso: null }))],
  ...[1, 2, 3, 4].map((k) => [`주인공 ${k}명`, sample(42), { heroes: ['b7', 'b5', 'b2', 'b9'].slice(0, k) }]), ['긴 닉네임', known, { nickname: LONG }],
  ...[[1], [3, 'Nova'], [42], [300, LONGEN]].map(([n, nickname = null]) => [`영어, 기록 ${n}개`, sample(n), { lang: 'en', nickname }]), ['영어, 취향을 아는 기록', known, { lang: 'en', nickname: LONGEN }],
];

for (const [why, records, { lang = 'ko', ...o } = {}] of CASES) {
  test(`장면이 바뀌는 사이에도 글자가 서로 겹치거나 화면 끝에 붙지 않는다 — ${why}`, () => {
    setLang(lang);
    const f = film(records, o);
    for (const t of moments(f.long)) { // 다음 장면의 같은 글자로 바뀌며 겹치는 것은 하나로 본다
      const { marks } = f.frame(t), all = marks.filter((m) => m.kind === 'word' && m.alpha > 0.12), list = all.filter((m, i) => !all.some((x, j) => j > i && x.text === m.text && Math.hypot(x.x - m.x, x.y - m.y) < 24 && x.wide > 0.8 * m.wide)), boxes = list.map(boxOf), now = f.scenes.findLast((s) => s.at <= t), own = t - now.at;
      const photos = own > now.long - 1.2 || (now.stills ?? []).some((x) => own > x - 0.1 && own < x + 0.3) ? marks.filter((m) => m.kind === 'photo' && m.alpha > 0.9 && m.size > 120).map((m) => [m.x - m.size / 2, m.y - m.size / 2, m.x + m.size / 2, m.y + m.size / 2]) : []; // 날아다니는 동안에는 글자 위를 지나갈 수 있다
      boxes.forEach((a, i) => {
        const at = `${now.id} ${own.toFixed(2)} ${list[i].text} ${a.map(Math.round)}`;
        assert.ok(a.every(Number.isFinite) && a[3] <= H - 24, at);
        assert.ok(a[0] >= 28 && a[2] <= W - 28, at);
        if (a[3] > 0 && !(now.id === 'sky' && own > now.long - 0.8) && !(now.id === 'homes' && own < 0.1)) assert.ok(a[1] >= 236, `${at} 스토리의 위쪽 단추에 가린다`); // 하늘과 함께 위로 물러나는 제목과 이름은 지나간다
        boxes.slice(i + 1).forEach((b, j) => { const [x, y] = lap(a, b); const other = list[i + 1 + j].text; if (/^\d$/.test(list[i].text) && /^\d$/.test(other)) return; // 큰 숫자는 한 글자씩 바짝 붙여 놓는다
          assert.ok(x < 5 || y < 5, `${at} / ${other} ${b.map(Math.round)}`); });
        photos.forEach((b) => { const [x, y] = lap(a, b); assert.ok(x < 3 || y < 3, `${at} 사진에 걸친다`); });
      });
    }
  });
}

test('기록으로 말할 수 있는 장면만 골라 잇는다. 장면마다 이미지의 이름이 다르다', () => {
  assert.deepEqual(ids(film(known)), ['intro', 'days', 'sky', 'homes', 'count', 'heroes', 'taste', 'card', 'outro']);
  assert.deepEqual(ids(film(sample(1))), ['intro', 'days', 'homes', 'card', 'outro']);
  assert.deepEqual(ids(film(sample(1).map((r) => ({ ...r, iso: null })))), ['intro', 'days', 'card', 'outro']);
  assert.deepEqual(ids(film(sample(2))), ['intro', 'days', 'sky', 'homes', 'count', 'card', 'outro']);
  for (const lang of ['ko', 'en']) { setLang(lang); assert.equal(new Set(film(known).scenes.filter((s) => s.stills).map((s) => nameOf(s.id)).filter(Boolean)).size, 7); }
});

test('장면은 빈틈없이 이어지고 박자에 맞춰 바뀌어, 음악과 어긋나지 않는다', () => {
  assert.equal(BEAT, 0.72); // 연주 조각을 이 빠르기로 만들어 두었다(scripts/film-sound/render.mjs)
  for (const [why, records, o] of CASES) {
    const f = film(records, o); let at = 0;
    for (const s of f.scenes) { assert.ok(Math.abs(s.at - at) < 1e-9 && s.long > (s.id === 'intro' ? 2.8 : 4.2) && s.long < 15, `${why} ${s.id} ${s.at} ${s.long}`); assert.ok(Math.abs((s.at / BEAT) * 2 - Math.round((s.at / BEAT) * 2)) < 1e-6, `${why} ${s.id} ${s.at / BEAT}`); at += s.long; }
    assert.ok(Math.abs(f.long - at) < 1e-9 && f.long > 18 && f.long < 58, `${why} ${f.long}`);
  }
});

test('화면이 비거나 갑자기 바뀌는 순간이 없다 — 앞 장면의 빛이 물러나는 만큼 다음 장면의 빛이 들어온다', () => {
  for (const [why, records, o] of CASES) {
    const f = film(records, o); let before = null;
    for (let i = 0; i < f.long * 30; i++) {
      const t = i / 30, { look, grounds } = f.frame(t), sum = grounds.reduce((a, g) => a + g.part, 0), at = `${why} ${t.toFixed(2)}`, parts = {}; for (const g of grounds) parts[g.field] = (parts[g.field] ?? 0) + g.part;
      assert.ok(grounds.length && grounds.length < 4 && Math.abs(sum - 1) < 0.01, `${at} ${JSON.stringify(parts)}`);
      const color = look.colors.flatMap((c) => [1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)));
      if (before) {
        color.forEach((v, k) => assert.ok(Math.abs(v - before.color[k]) < 32, `${at} 색이 튄다 ${before.color[k]} → ${v}`)); // 한 장 사이에
        for (const k of new Set([...Object.keys(parts), ...Object.keys(before.parts)])) assert.ok(Math.abs((parts[k] ?? 0) - (before.parts[k] ?? 0)) < 0.45, `${at} ${k} ${before.parts[k]} → ${parts[k]}`);
      }
      before = { color, parts };
    }
  }
});

// ── 이어짐 ── 앞 장면에 있던 것이 그대로 다음 장면의 것이 된다. 한 장(1/30초)씩 따라간다
const ticks = (from, to) => Array.from({ length: Math.round((to - from) * 30) }, (_, i) => from + i / 30), fieldOf = (f, t, name) => f.frame(t).grounds.find((g) => g.field === name);
const middleOf = (f, t) => H / 2 - (fieldOf(f, t, 'taste').args[2] * W) / 2; // 취향의 모양이 놓인 높이

test('지구의 테두리가 그대로 다음 장면의 물결이 된다', () => {
  for (const records of [known, sample(2), sample(42)]) {
    const f = film(records), { at } = scene(f, 'count'), both = ticks(at - 0.7, at + 0.3).filter((t) => fieldOf(f, t, 'globe') && fieldOf(f, t, 'arcs')), size = (t) => fieldOf(f, t, 'globe').args[0];
    assert.ok(both.length > 12);
    for (const t of both) assert.ok(Math.abs(size(t) - fieldOf(f, t, 'arcs').args[6]) < 0.01, `${t - at} ${size(t)} ${fieldOf(f, t, 'arcs').args[6]}`);
    for (const t of ticks(at - 0.6, both.at(-1))) assert.ok(size(t + 1 / 30) >= size(t), `${t - at} 지구가 작아진다`); // 멀어지지 않고 다가간다
  }
});

test('큰 숫자가 끊기지 않고 올라가 주인공들의 제목이 된다', () => {
  for (const lang of ['ko', 'en']) for (const [records, o] of [[known], [sample(42)], [sample(300)], [sample(42), { photos: 0 }]]) {
    setLang(lang);
    const f = film(records, o), { at, long } = scene(f, 'heroes'), all = String(records.length), digits = (t) => words(f, t).filter((m) => /Black/.test(m.font) && /^\d$/.test(m.text));
    for (const t of ticks(at - 0.6, at + long - 0.75)) {
      const [a, b] = [digits(t), digits(t + 1 / 30)], why = `${lang} ${all} ${(t - at).toFixed(2)}`;
      assert.equal(a.map((m) => m.text).join(''), all, why); assert.ok(a.every((m) => m.alpha > 0.99), why); // 사라졌다 다시 나타나지 않는다
      a.forEach((m, i) => assert.ok(Math.hypot(b[i].x - m.x, b[i].y - m.y) < 90 && b[i].size / m.size > 0.7 && b[i].size / m.size < 1.02, `${why} ${m.x},${m.y} → ${b[i].x},${b[i].y}`));
    }
  }
});

test('하늘은 한 장처럼 차분히 위로 물러나고, 지구만 쫀득하게 떠올라 조금 지나쳤다가 내려앉는다. 둘은 겹치지 않는다', () => {
  for (const records of [known, sample(2), sample(42), sample(300)]) {
    const s = story(records), f = filmOf(s), { at } = scene(f, 'homes'), sky = scene(f, 'sky'), still = scene(filmOf({ ...s, stars: s.stars.map((x) => ({ ...x, iso: null })) }), 'sky'); // still: 다음 장면이 지구가 아니어서 물러나지 않는 하늘
    const night = (t) => f.frame(t).marks.find((m) => m.kind === 'lights'), globe = (t) => { const g = fieldOf(f, t, 'globe'); if (!g) return null; const [r, , , y] = g.args; return { x: W / 2, y: H / 2 - (y * W) / 2, r: (r * W) / 2 }; };
    const up = (t) => { // 별마다, 제목까지 똑같이 옮겨 간 만큼. 별끼리 늘어나거나 줄어들지 않는다
      const [a, b] = [sky, still].map((c) => c.marks(t - sky.at)), dots = (l) => l.find((m) => m.kind === 'lights').dots, title = (l) => l.find((m) => /우주/.test(m.text) && m.alpha > 0.999)?.y ?? NaN, all = dots(b).map((d, i) => d.y - dots(a)[i].y), own = title(b) - title(a), why = `${records.length} ${(t - at).toFixed(2)} ${own} ${all.map((v) => v.toFixed(1))}`;
      assert.ok(all.every((v) => Math.abs(v - all[0]) < 0.01) && !(Math.abs(own - all[0]) > 0.6), why); return all[0]; // 멈춰 있는 글자는 픽셀에 맞춰 앉으므로 반 픽셀까지 다르다
    }, path = ticks(at - 1.1, at + 0.09).map(up), pace = path.slice(1).map((v, i) => v - path[i]);
    assert.ok(Math.abs(path[0]) < 0.01 && path.at(-1) > 1700, `${records.length} ${path.map(Math.round)}`); pace.forEach((v, i) => assert.ok(v > -0.01 && v < 108 && (!i || Math.abs(v - pace[i - 1]) < 17), `튀거나 되돌아온다 ${pace.map(Math.round)}`));
    for (const t of ticks(at - 1, at + 0.6)) {
      const g = globe(t), n = night(t), why = `${records.length} ${(t - at).toFixed(2)}`; if (!n || !g) continue;
      for (const [x, y] of [...n.dots.map((d) => [d.x, d.y]), ...n.links.flatMap((l) => [[l.x0, l.y0], [l.x1, l.y1]])]) if (y > -60) assert.ok(Math.hypot(x - g.x, y - g.y) > g.r + 40, `${why} 별과 지구가 닿는다 ${Math.round(x)},${Math.round(y)} ${Math.round(g.y - g.r)}`);
    }
    assert.ok(!(night(at)?.dots ?? []).some((d) => d.y > -20)); // 물음이 뜨기 전에 하늘은 다 물러났다
    const top = (t) => { const g = globe(t); return g.y - g.r; }, high = Math.min(...ticks(at, at + 1).map(top)), stay = top(at + 1.25); assert.ok(stay - high > 30 && stay - high < 120, `지나친 만큼 ${stay - high}`);
  }
});

test('나의 우주의 여는 화면에는 큰 원 대신 작은 빛 하나만 있다', () => {
  for (const records of [known, sample(300)]) { const f = film(records), { at } = scene(f, 'sky'); for (const t of ticks(at - 0.6, at + 4)) { const g = fieldOf(f, t, 'sun'); if (g) assert.ok(g.args[2] < 0.14 && (g.args[7] < 0.02 || g.args[6] < 0.7), `${(t - at).toFixed(2)} ${g.args[2]} ${g.args[6]}`); } }
});

test('주인공들을 스쳐 지나가면 육각형이 퍼져 나오고, 마지막 셋이 멈춰 그래프의 눈금이 되고, 그래프가 돌아서며 카드가 된다', () => {
  for (const o of [{}, { heroes: [known[3].id] }, { heroes: known.slice(1, 5).map((r) => r.id) }]) {
    const f = film(known, o), taste = scene(f, 'taste'), card = scene(f, 'card'), photos = (t) => f.frame(t).marks.filter((m) => m.kind === 'photo'), still = photos(taste.at - 0.75); let left = 1;
    assert.equal(still.length, o.heroes?.length ?? 5);
    for (const t of ticks(taste.at - 0.7, taste.at + 0.1)) { // 모두 함께, 저마다 놓인 쪽으로 조금 커지며 스러진다
      const now = photos(t), grown = now.map((m) => m.size / still.find((x) => x.star === m.star).size), alpha = now[0]?.alpha ?? 0;
      assert.ok(now.every((m, i) => Math.abs(grown[i] - grown[0]) < 0.002 && m.alpha === alpha) && (grown[0] ?? 1) < 1.25 && alpha <= left, `${(t - taste.at).toFixed(2)} ${grown}`); left = alpha;
    }
    assert.equal(photos(taste.at + 0.05).length, 0);
    const rings = (t) => { const { rings: r, args } = fieldOf(f, t, 'taste'); return Array.from({ length: 12 }, (_, n) => ({ far: (r[n * 3] * args[3] * W) / 2, much: r[n * 3 + 2] })); }, seen = (t) => rings(t).filter((r) => r.much > 0.2).length, { grow } = taste.cues;
    for (const t of ticks(taste.at - 0.6, taste.at + 4)) { const [a, b] = [rings(t), rings(t + 1 / 30)]; a.forEach((r, n) => { if (r.much > 0.01 && b[n].much > 0.01) assert.ok(b[n].far >= r.far - 0.01 && b[n].far - r.far < 60, `${(t - taste.at).toFixed(2)} ${n} ${r.far} → ${b[n].far}`); }); } // 줄어들거나 튀지 않고 퍼지기만 한다
    for (const t of ticks(taste.at + 0.1, taste.at + grow - 0.3)) assert.ok(seen(t) >= 2, `${(t - taste.at).toFixed(2)} ${seen(t)}`); // 그래프가 나오기 전까지 늘 두 개 넘게 퍼지고 있다
    const lines = (t) => f.frame(t).marks.find((m) => m.kind === 'lights' && m.links.length)?.links ?? [], far = (l) => Math.hypot(l.x0 - W / 2, l.y0 - middleOf(f, taste.at + grow + 1)), full = lines(taste.at + taste.stills[0]);
    assert.equal(full.length, 18); const sizes = [...new Set(full.map((l) => Math.round(far(l))))].sort((a, b) => b - a); assert.equal(sizes.length, 3); assert.ok(Math.abs(sizes[1] / sizes[0] - 2 / 3) < 0.01 && Math.abs(sizes[2] / sizes[0] - 1 / 3) < 0.01, `${sizes}`);
    const given = rings(taste.at + grow + 1).slice(5, 8).map((r) => Math.round(r.far)); given.forEach((r, i) => assert.ok(Math.abs(r - sizes[i]) < 4, `${given} ${sizes}`)); // 빛의 고리가 멈춘 자리가 곧 눈금이다
    assert.ok(Math.max(...fieldOf(f, taste.at + taste.stills[0], 'taste').args.slice(8, 14)) < 0.9); // 내 모양은 눈금을 넘지 않는다
    const turns = ticks(card.at - 0.6, card.at + 0.4).map((t) => ({ t, card: f.frame(t).marks.find((m) => m.kind === 'card') })), first = turns.find((x) => x.card);
    assert.ok(Math.abs(Math.cos(first.card.turn[1])) < 0.02 && fieldOf(f, first.t, 'taste').args[7] < 0.4, `${first.t - card.at}`); // 둘 다 옆을 보고 있을 때 바뀐다
    assert.ok(Math.abs(first.card.y - middleOf(f, first.t)) < 12 && !lines(first.t).length, `${first.card.y} ${middleOf(f, first.t)}`);
  }
});

test('취향을 모르면 카드가 앞 장면을 밀며 아래에서 올라온다', () => {
  for (const [why, records] of [['주인공들', sample(42)], ['몇 종', sample(2)], ['첫 술', sample(1).map((r) => ({ ...r, iso: null }))]]) {
    const f = filmOf({ ...story(records), palate: null }), { at } = scene(f, 'card'), card = (t) => f.frame(t).marks.find((m) => m.kind === 'card'), last = (t) => f.frame(t).marks.findLast((m) => (m.kind === 'photo' || (m.kind === 'word' && /Black/.test(m.font))) && m.alpha > 0.1);
    const from = ticks(at - 0.6, at + 1).find((t) => card(t)), before = last(at - 0.55), after = last(at - 0.1);
    assert.ok(card(from).y - 490 > H, `${why} ${card(from).y}`); assert.ok(before && (!after || after.y < before.y - 40), `${why} ${before?.y} ${after?.y}`);
    assert.ok(Math.abs(card(at + 0.7).y - card(at + 1.5).y) < 1, why);
  }
});

test('영상은 큰 로고로 열고 닫는다. 그 로고가 내려가 맨 아래의 이름표가 되고, 끝에 다시 올라온다', () => {
  for (const records of [known, sample(1)]) {
    const f = film(records), end = scene(f, 'outro').at, brand = (t) => { const { marks } = f.frame(t), name = marks.filter((x) => x.text === 'Bottle Universe' && x.alpha > 0.99), logo = marks.filter((x) => x.kind === 'logo'); assert.ok(name.length === 1 && logo.length === 1, `${t}`); return { x: name[0].x + name[0].wide / 2, y: name[0].y - 0.355 * name[0].size, size: name[0].size, logo: logo[0] }; };
    for (const t of [0, 1, end + 1.1, f.long - 0.04]) { const b = brand(t); assert.ok(b.size > 80 && Math.abs(b.y - BRAND.name) < 2 && Math.abs(b.logo.x - W / 2) < 1 && b.logo.size > 600 && b.logo.y < b.y - 300, `${t} ${JSON.stringify(b)}`); }
    for (const t of moments(end - 0.65).filter((x) => x > 3.5)) { const b = brand(t); assert.ok(Math.abs(b.y - LABEL) < 2 && b.size === 34, `${t}`); }
    for (const t of ticks(0, f.long - 0.05)) { // 사라지거나 튀지 않고, 로고가 이름을 가리지 않는다
      const [a, b] = [brand(t), brand(t + 1 / 30)], { logo } = a; assert.ok(Math.hypot(b.x - a.x, b.y - a.y) < 45 && Math.hypot(b.logo.x - logo.x, b.logo.y - logo.y) < 70, `${t}`);
      const [dx, dy] = [a.x - (a.size / 34) * 131 - (logo.x + logo.size * 0.385), a.y - a.size * 0.4 - (logo.y + logo.size * 0.33)]; // 병을 두른 고리의 오른쪽 끝과 병의 바닥까지
      assert.ok(dx > -1 || dy > -1, `${t.toFixed(2)} 로고가 이름에 걸친다 ${dx} ${dy}`);
    }
    for (const t of ticks(end - 0.6, end + 1.1)) { const card = f.frame(t).marks.find((m) => m.kind === 'card'), { logo } = brand(t); if (card) assert.ok(card.y + 490 < logo.y - logo.size * 0.36 + 60 || card.y + 490 < 0, `${(t - end).toFixed(2)} 카드가 로고에 걸친다 ${card.y} ${logo.y}`); }
    assert.ok(!f.frame(end + 1.1).marks.some((m) => m.kind === 'card' && m.y + 520 > 0));
  }
});

test('글자 둘레에 선이나 상자가 보이지 않는다 — 글자 뒤에는 아무것도 깔지 않고, 빛이 고르게 넓은 지구 위에서는 글자 뒤만 따로 어둡게 하지도 않는다', () => {
  for (const f of [film(sample(42)), film(known)]) for (const s of f.scenes) for (const t of moments(s.long, 0.2)) {
    const { marks, foot } = f.frame(s.at + t), lines = marks.filter((m) => m.kind === 'word' && m.alpha > 0.05); assert.ok(foot >= 0 && foot < 1);
    for (const m of lines) {
      assert.ok(!('carve' in m) && m.quiet >= 0 && m.quiet <= 1, m.text); if (s.id === 'homes' && t > 0.1 && t < s.long - 0.8) assert.equal(m.quiet, 0, m.text);
      for (const x of marks) if (x.kind === 'shape' && x.w > m.wide && x.h > m.size * 0.7) assert.ok(Math.abs(x.x - (m.x + m.wide / 2)) > x.w / 2 || Math.abs(x.y - m.y) > x.h / 2, `${m.text} 뒤의 상자`);
    }
  }
});

test('시작과 끝의 가장자리 빛은 같은 결로 쉬지 않고 흐른다. 이름표가 내려올 때는 물러나고, 로고가 다 커지는 순간 부푼다', () => {
  for (const f of [film(sample(42)), film(sample(1))]) {
    const [open, close] = [f.scenes[0], f.scenes.at(-1)], lit = (s, t) => s.ground(t), far = (s, t) => lit(s, t).args[3], power = (s, t) => lit(s, t).args[0];
    for (const [s, from, to] of [[open, 0, open.long], [close, 0, close.long]]) for (const t of moments(to - from - 0.1, 0.1).map((x) => x + from)) {
      const [a, b] = [lit(s, t), lit(s, t + 1 / 30)]; assert.equal(a.field, 'lobes'); assert.equal(a.args[4], 1); assert.ok(b.args[1] > a.args[1]);
      assert.ok(Math.abs(b.args[0] - a.args[0]) < 0.06 && Math.abs(b.args[3] - a.args[3]) < 0.03, `${s.id} ${t}`); // 툭 튀지 않는다
    }
    assert.equal(far(open, 0), 0); assert.ok(far(open, open.long) > 0.3); assert.ok(far(close, -0.3) > 0.4 && far(close, close.long - 0.1) < 0.01);
    assert.ok(power(close, 1.15) > power(close, 1.15 + 2 * BEAT) + 0.12); // 같은 박자끼리 견준다
  }
});

test('날짜별로 만난 술 — 다른 날의 술을 셋까지, 날짜 차례로 보여 준다. 좋아요한 술을 먼저 고른다', () => {
  const picks = (records, likes) => { const s = toStars(records, likes); return daysOf(s).map((i) => s[i]); }, day = (s) => new Date(s.at).toDateString();
  for (const [records, n] of [[sample(1), 1], [sample(2), 2], [sample(3), 3], [sample(42), 3], [sample(300), 3], [sample(5).map((r) => ({ ...r, at: 1e12 })), 1], [sample(8, false), 1]]) {
    const got = picks(records); assert.equal(got.length, n); assert.equal(new Set(got.map(day)).size, n); got.forEach((s, i) => assert.ok(!i || s.at > got[i - 1].at));
  }
  const all = toStars(sample(42)), [a, b, c] = [3, 20, 38].map((i) => all[i].id); assert.deepEqual(picks(sample(42), { [a]: 'like', [b]: 'like', [c]: 'like' }).map((s) => s.id), [a, b, c]);
  for (const lang of ['ko', 'en']) for (const n of [1, 2, 3, 42]) {
    setLang(lang); const s = story(sample(n)), f = filmOf(s), c = scene(f, 'days'), days = daysOf(s.stars), dates = days.map((i) => new Date(s.stars[i].at).toLocaleDateString(lang === 'ko' ? 'ko-KR' : 'en-US', { month: 'long', day: 'numeric' })), order = [];
    for (const t of ticks(0, c.long - 0.1)) { // 한 번에 하나씩 나왔다가 사라진다
      const now = c.marks(t), said = dates.filter((d) => now.some((m) => m.text === d && m.alpha > 0.15)), shown = now.filter((m) => m.kind === 'photo' && m.alpha > 0.3); assert.ok(said.length <= 1 && shown.length <= 1, `${n} ${t.toFixed(2)} ${said} ${shown.length}`);
      if (shown[0] && order.at(-1) !== shown[0].star) order.push(shown[0].star);
    }
    assert.deepEqual(order, days); assert.equal(c.stills.length, days.length);
    c.stills.forEach((t, i) => { const now = c.marks(t), text = now.filter((m) => m.kind === 'word' && m.alpha > 0.99).map((m) => m.text).join(' '), star = s.stars[days[i]]; assert.ok(text.includes(dates[i]) && text.includes(star.name.split(' ')[0]), text); assert.ok(now.some((m) => m.kind === 'photo' && m.star === days[i] && m.alpha > 0.99 && m.size > 600)); });
  }
});

test('제목에는 닉네임을 쓰고, 없으면 나의 우주다', () => {
  for (const [lang, nickname, want] of [['ko', '별이', '별이의 우주'], ['ko', null, '나의 우주'], ['en', 'Nova', "Nova's Universe"], ['en', null, 'My Universe']]) {
    setLang(lang);
    const f = film(sample(8), { nickname }), { at } = scene(f, 'sky');
    for (const t of [0.8, SKY.full, SKY.long - 0.25]) assert.ok(read(f, at + t).join(' ').includes(want), `${want} ${t}`); // 길면 두 줄로 나눈다
    assert.ok(f.face.marks.map((m) => m.text ?? '').join(' ').includes(want), want);
  }
  setLang('ko'); const long = film(known, { nickname: LONG }), now = read(long, scene(long, 'sky').at + 0.8);
  assert.ok(now.includes(`${LONG}의`) && now.includes('우주'));
});

test('이름은 앱 언어로 보여 주고, 번역이 없으면 라벨의 이름을 쓴다', () => {
  for (const [lang, want] of [['ko', ['라가불린 16년', '닷사이 23', '아드벡 10년', 'Yebisu']], ['en', ['Lagavulin 16', 'Dassai 23', 'Ardbeg 10', 'Yebisu']]]) {
    setLang(lang);
    const all = spoken(film(sample(4)));
    want.forEach((x) => assert.ok(all.includes(x), `${lang} ${x}`));
  }
});

test('빈티지만 다른 와인은 이름으로 구별된다', () => {
  const names = ['Barton 2006 Réserve (Margaux)', 'Barton 2007 Réserve (Margaux)', 'Barton 2010 Réserve (Margaux)'];
  const all = spoken(film(names.map((n, i) => ({ id: `w${i}`, n, nk: null, ne: null, cat: 'wine', cl: 'red', iso: '250', abv: null, at: new Date(2026, i, 1).getTime() }))));
  for (const name of ['Barton 2006 Réserve', 'Barton 2007 Réserve', 'Barton 2010 Réserve']) assert.ok(all.includes(name), name);
});

test('마신 양으로 읽힐 말을 쓰지 않고, 언어가 섞이지 않는다', () => {
  for (const lang of ['ko', 'en']) for (const [records, likes] of [[sample(1)], [sample(42)], [known, { [known[2].id]: 'like' }]]) {
    setLang(lang);
    const f = film(records, { likes });
    for (const text of [...spoken(f), ...ids(f).map(nameOf)]) {
      assert.doesNotMatch(text, /요즘은|Lately|처음부터|from the start/, text);
      assert.doesNotMatch(text, /\d\s*(병|잔|bottle|glass)|drank|마신|ABV|%|undefined|NaN|Invalid/i, text);
      if (lang === 'en') assert.doesNotMatch(text, /[가-힣]/, text);
    }
  }
});

test('앱을 받을 스토어와 상표 안내로 끝난다. 그 앞의 장면에는 안내가 없고, 다른 스토어의 이름은 나오지 않는다', (t) => {
  const os = Platform.OS; t.after(() => { Platform.OS = os; });
  const APPLE = /app\s*store|앱\s*스토어|apple/i, GOOGLE = /google|구글|플레이\s*스토어/i;
  for (const [on, mine, other, mark, lang, call, credit] of [
    ['ios', APPLE, GOOGLE, /App Store/, 'ko', 'App Store에서 다운로드', /^App Store는 .*Apple Inc\.의 서비스 마크입니다\.$/], ['ios', APPLE, GOOGLE, /App Store/, 'en', 'Download on the App Store', /^App Store is a service mark of Apple Inc\./],
    ['android', GOOGLE, APPLE, /Google Play/, 'ko', 'Google Play에서 다운로드', /^Google Play는 Google LLC의 상표입니다\.$/], ['android', GOOGLE, APPLE, /Google Play/, 'en', 'Get it on Google Play', /^Google Play is a trademark of Google LLC\.$/],
  ]) {
    Platform.OS = on; setLang(lang);
    for (const n of [1, 42]) {
      const f = film(sample(n)), last = f.scenes.at(-1);
      assert.equal(last.id, 'outro');
      for (const t of [f.long - 2, f.long - 0.02]) { const now = read(f, t); assert.ok(now.includes(call) && now.some((x) => credit.test(x)), `${n} ${t} ${now}`); }
      for (const t of moments(f.long)) for (const text of read(f, t, 0)) { assert.doesNotMatch(text, other, `${on} ${t}`); if (mine.test(text)) assert.ok(t > last.at && mark.test(text), `${t} ${text}`); } // 두 회사가 정한 표기
    }
  }
});

test('이미지로 남기는 순간에는 그 장면이 말할 것이 모두 나와 있고, 뜨다 만 것이 없다', () => {
  const seen = (f, t) => f.frame(t).marks.filter((m) => ['word', 'photo'].includes(m.kind) && m.alpha > 0.01).map((m) => [m.text ?? m.star, Math.round(m.alpha * 50), m.kind === 'word' ? Math.round(m.size) : 0].join()).sort();
  for (const [why, records, { lang = 'ko', ...o } = {}] of CASES) {
    setLang(lang);
    const s = story(records, o), f = filmOf(s), { stars } = s, name = (i) => stars[i].name.split(' ');
    const want = {
      days: (n) => name(daysOf(stars)[n]), sky: () => [`${stars.length}`], homes: () => [`${new Set(records.map((r) => r.iso).filter(Boolean)).size > 1 ? new Set(records.map((r) => r.iso).filter(Boolean)).size : ''}`], count: () => [...String(stars.length)],
      heroes: () => s.heroes.flatMap(name), taste: () => tasteWords(s.palate).likes.split(' '), card: () => [],
    };
    for (const [c, still, n] of f.scenes.flatMap((x) => (x.stills ?? []).map((t, k) => [x, t, k]))) {
      const t = c.at + still, at = `${why} ${c.id} ${still}`, now = read(f, t, 0.99).join(' ');
      assert.ok(still > 1.5 && still < c.long - 0.05, at);
      for (const x of want[c.id](n)) assert.ok(now.includes(x), `${at} ${x} / ${now}`);
      if (c.id !== 'sky') assert.deepEqual(seen(f, t), seen(f, t + 0.06), at); // 나타나거나 사라지는 중인 글자와 사진이 없다. 별자리는 천천히 돌며 이름이 하나씩 늘어난다
      if (c.id === 'card') assert.ok(Math.abs(f.frame(t).marks.find((m) => m.kind === 'card').turn[1]) < 0.35, at); // 카드는 앞을 보고 있다
    }
  }
});

test('별이 하나뿐인 나라에는 "외 0종"을 붙이지 않고, 좋아요한 술을 먼저 말한다', () => {
  const lines = (records, likes) => { const c = scene(film(records, { likes }), 'homes'); return [...new Set(moments(c.long).flatMap((t) => said(c, t, 0)))]; };
  assert.ok(lines(sample(2)).includes('라가불린 16년') && !lines(sample(2)).some((x) => / 외 0종/.test(x)));
  assert.ok(lines(sample(6)).includes('닷사이 23 외 1종')); // 일본의 둘 가운데 최근 것
  assert.ok(lines(sample(6), { b1: 'like' }).includes('Yebisu 외 1종'));
});

test('기록한 때를 모르면 날짜를 지어내지 않는다', () => {
  for (const n of [1, 8]) {
    for (const x of spoken(film(sample(n, false)))) assert.doesNotMatch(x, /1970|\d월|undefined|NaN|Invalid/, x);
  }
});

// ── 내 별자리 ── 별의 자리는 id 마다 다르므로 id 를 바꿔 가며 여러 모양의 별자리를 만든다
const shapes = (sizes, turns) => sizes.flatMap((n) => Array.from({ length: turns }, (_, k) => sample(n).map((r) => ({ ...r, id: `${k}-${r.id}` }))));

test('별은 기록한 차례대로 모두 켜지고, 다 이어진 별자리는 제목과 이름표 사이에 들어온다', () => {
  for (const records of shapes([2, 3, 4, 6, 8, 42], 8)) {
    const c = scene(film(records), 'sky'), { births } = c.cues, why = `${records.length} ${records[0].id}`;
    assert.deepEqual(births.map((b) => b.star), records.map((_, i) => i));
    births.forEach((b, i) => assert.ok(b.at <= SKY.full && (!i || i === 1 || b.at >= births[i - 1].at - 0.75), `${why} ${i} ${b.at}`));
    for (const t of [SKY.full, (SKY.full + SKY.long) / 2, SKY.long - 0.7]) {
      const { dots } = c.marks(t).find((m) => m.kind === 'lights');
      assert.equal(dots.length, records.length, why);
      for (const { x, y } of dots) assert.ok(x > 60 && x < W - 60 && y > 600 && y < 1700, `${why} ${t} ${Math.round(x)},${Math.round(y)}`);
    }
  }
});

test('카메라가 어느 순간에도 튀지 않는다', () => {
  for (const records of shapes([2, 8, 42], 4)) {
    const c = scene(film(records), 'sky'), first = (t) => { const d = c.marks(t).find((m) => m.kind === 'lights').dots[0]; return d && [d.x, d.y]; };
    for (let t = SKY.go + 0.1; t < SKY.long - 0.72; t += 1 / 30) { const [a, b, d] = [first(t), first(t + 1 / 30), first(t + 2 / 30)]; a.forEach((v, k) => assert.ok(Math.abs(d[k] - 2 * b[k] + v) < 2.4, `${records.length} ${t.toFixed(2)} ${d[k] - 2 * b[k] + v}`)); } // 한 장 사이에 빠르기가 바뀌는 정도(px)
  }
});

test('별이 몇 개뿐이면 모두 이름을 달고, 많으면 여러 술의 이름을 돌아가며 보여 준다', () => {
  for (const records of shapes([2, 3, 4, 5, 6], 8)) { // 넷부터는 자리가 정 없을 때 한둘 빠질 수 있다. 긴 이름은 두 줄로 나눈다
    const s = story(records), now = said(scene(filmOf(s), 'sky'), SKY.long - 0.5).join(' '), gone = s.stars.filter((x) => !now.includes(x.name));
    assert.ok(gone.length <= Math.ceil((records.length - 3) / 2), `${records[0].id} ${gone.map((x) => x.name)} / ${now}`);
  }
  for (const n of [42, 300]) {
    const s = story(sample(n)), c = scene(filmOf(s), 'sky'), { tags } = c.cues, all = moments(c.long).map((t) => said(c, t).join(' '));
    assert.ok(tags.length >= 8 && tags.filter((g) => g.stays).length >= 3, `${n} ${tags.length}`);
    for (const g of tags) assert.ok(all.some((x) => x.includes(s.stars[g.star].name)), s.stars[g.star].name);
  }
});

// ── 주인공들 ──
test('고른 술만, 고른 차례대로 이름과 사진을 함께 보여 준다', () => {
  for (const heroes of [['b3'], ['b9', 'b1'], ['b0', 'b8', 'b30', 'b2', 'b17']]) for (const photos of [0, 24]) {
    const s = story(sample(42), { heroes, photos }), c = scene(filmOf(s), 'heroes'), end = c.marks(c.stills[0]), faces = end.filter((m) => m.kind === 'photo' && m.alpha > 0.5);
    assert.deepEqual(faces.sort((a, b) => a.y - b.y).map((m) => s.stars[m.star].id), heroes, `${photos}`);
    const lines = end.filter((m) => m.kind === 'word' && m.alpha > 0.8);
    heroes.forEach((id, i) => { // 이름은 제 사진 옆에(하나뿐이면 아래에). 긴 이름은 두 줄일 수 있다
      const f = faces[i], own = lines.filter((m) => { const y = m.y - 0.355 * m.size; return heroes.length > 1 ? m.x > f.x && Math.abs(y - f.y) < f.size / 2 : y > f.y; }).map((m) => m.text).join(' ');
      assert.ok(own.startsWith(s.stars.find((x) => x.id === id).name), `${id} ${own}`);
    });
  }
});

test('뒤에 흩어 놓을 사진이 적으면 바로 목록을 보여 주고, 많으면 주인공과 겹치지 않게 깐다', () => {
  const few = scene(film(sample(42), { photos: 7 }), 'heroes'), many = scene(film(sample(42), { photos: 8 }), 'heroes');
  assert.ok(few.long < many.long - 2);
  assert.ok(moments(few.long).every((t) => few.marks(t).filter((m) => m.kind === 'photo').length <= 5));
  const wall = many.marks(3).filter((m) => m.kind === 'photo');
  assert.ok(wall.length >= 35);
  wall.forEach((a) => wall.forEach((b) => assert.ok(a === b || a.star !== b.star || Math.hypot(a.x - b.x, a.y - b.y) > 200, `같은 사진이 붙어 있다 ${a.star}`)));
});

test('주인공을 고르지 않으면 좋아요한 술이 최근 것부터 나온다', () => {
  const s = story(sample(42), { likes: { b1: 'like', b4: 'like', b10: 'like' } }), when = (id) => s.stars.find((x) => x.id === id).at;
  const loved = ['b1', 'b4', 'b10'].sort((a, b) => when(b) - when(a));
  assert.deepEqual(s.heroes.slice(0, 3).map((i) => s.stars[i].id), loved);
});

// ── 배경 음악 ── 악보가 가리키는 소리 조각을 이름과 음으로 되돌려 살핀다
const PIECES = JSON.parse(readFileSync(new URL('../../assets/recap/sound.json', import.meta.url), 'utf8'));
const heard = (notes) => notes.map((q) => {
  const [name, [from, long]] = Object.entries(PIECES).find(([, [a, n]]) => q.from >= a - 1e-9 && q.from < a + n), base = parseInt(name.replace(/^\D+/, ''), 10);
  return { ...q, name, end: q.at + q.long, over: q.from + q.long * q.rate - (from + long), midi: base + 12 * Math.log2(q.rate) };
});

for (const [why, records, o] of [...CASES, ['하나뿐인데 원산지를 모름', sample(1).map((r) => ({ ...r, iso: null }))]]) {
  test(`음악이 처음부터 끝까지 끊기지 않고, 마침은 맨 끝에 한 번만 온다 — ${why}`, () => {
    const s = story(records, o), f = filmOf(s), notes = heard(makeScore(f.scenes, s.stars));
    for (const q of notes) assert.ok(['at', 'from', 'long', 'rate', 'gain', 'wet', 'pan', 'low', 'high', 'attack', 'release'].every((k) => Number.isFinite(q[k])) && q.at >= 0 && q.at < f.long && q.long > 0 && q.over < 1e-6 && Math.abs(q.pan) <= 1, JSON.stringify(q)); // 파일에 있는 소리를 영상이 끝나기 전에 낸다
    const beds = notes.filter((q) => PIECES[q.name][1] > 3.3 && !/^(ring|hall)/.test(q.name)).sort((a, b) => a.at - b.at);
    assert.ok(beds[0].at < 0.01, `첫머리가 빈다 ${beds[0].at}`);
    assert.deepEqual([beds.at(-1).name, beds.filter((q) => q.name === 'logo').length], ['logo', 1]);
    let until = 0;
    for (const q of beds) { assert.ok(!until || q.at < until - 0.15, `${q.name} 앞이 빈다 ${q.at} ${until}`); until = Math.max(until, q.end); } // 앞 조각의 여운 속에서 다음 조각이 시작한다
    assert.ok(until > f.long - 1.7, `${until} ${f.long}`);
    for (const c of f.scenes.slice(1)) if (c.id !== 'sky') assert.ok(beds.some((q) => Math.abs(q.at - (c.at - 0.1)) < 1e-6 || (c.id === 'homes' && q.name === 'fall')), `${c.id} 장면이 바뀌는 박에 새 조각이 오지 않는다`);
  });
}

test('술마다 자기 음이 있다 — 앱 언어나 함께 모인 술이 달라져도 같고, 어느 음이든 서로 어울린다', () => {
  const notes = (n) => new Map(toStars(sample(n)).map((s) => [s.id, noteOf(s)])), many = notes(300);
  setLang('en');
  for (const [id, note] of notes(8)) assert.equal(note, many.get(id));
  const used = { whisky: [59, 68], beer: [59, 68], wine: [71, 80], sake: [83, 92] };
  for (const s of toStars(sample(300))) { const [low, top] = used[s.cat], note = noteOf(s); assert.ok(note >= low && note <= top && [59, 61, 63, 66, 68].includes(59 + (note - 59) % 12), `${s.name} ${note}`); }
  for (const k of [0, 2, 4, 7, 9]) assert.ok([...many.values()].filter((n) => (n - 59) % 12 === k).length > 30, `${k}`); // 한 음에 몰리지 않는다
});

test('별이 켜지며 이름이 뜨는 술은 그 순간 자기 음을 낸다', () => {
  const s = story(sample(42)), f = filmOf(s), c = scene(f, 'sky'), notes = heard(makeScore(f.scenes, s.stars));
  for (const g of c.cues.tags.filter((x) => !x.stays)) {
    const at = c.at + c.cues.births[g.star].at, now = notes.filter((q) => q.name.startsWith('glass') && Math.abs(q.at - at) < 1e-6).map((q) => Math.round(q.midi) % 12);
    assert.ok(now.includes(noteOf(s.stars[g.star]) % 12), `${s.stars[g.star].name} ${now}`);
  }
});
