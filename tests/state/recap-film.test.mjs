// 내 우주 영상 전체 — 앱의 장면(RecapScene)을 그대로, 그리기만 흉내 내는 GL 로 돌려 모든 순간의 글자와 이미지를 살핀다
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as THREE from 'three';
import { fakeGL } from '../auth/stubs/expo-gl.mjs';
globalThis.require = createRequire(new URL('../../src/three/places.ts', import.meta.url)); // 앱에서는 Metro 가 읽어 주는 지도 JSON
const { RecapScene } = await import('../../src/recap/scene.ts');
const { makeOverlay } = await import('../../src/recap/overlay.ts');
const { HORIZON, makePoster, SHORE, waves } = await import('../../src/recap/poster.ts');
const { makeScore, noteOf } = await import('../../src/recap/score.ts');
const { broadside, catsOf, CHART, frameOf, planOf, SKY, toStars } = await import('../../src/recap/stars.ts');
const { dress } = await import('../../src/recap/cast.ts');
const { FOCUS, H, MIDDLE, PACE, POLE, timeline, VIEW, W } = await import('../../src/recap/timeline.ts');
const { GLOBE_R } = await import('../../src/three/places.ts');
const { tasteProfile } = await import('../../src/analytics/taste.ts');
const { clearFavorites, markFavorite } = await import('../../src/collection/favorites.ts');
const { setLang } = await import('../../src/i18n/index.ts');

afterEach(() => { setLang('en'); clearFavorites(); });

const gl = fakeGL();

// 글자마다 폭이 같은 가짜 자 — 크기 100 일 때 라틴 55, 한글·한자 88
const measure = (texts) => texts.map((t) => [...t].reduce((w, c) => w + (/[\u3040-\u9fff가-힣]/.test(c) ? 88 : 55), 0));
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

// 흰 바탕에 선 병 그림
const bottle = (_uri, _texts, px) => { px.fill(255); for (let y = 20; y < 780; y++) for (let x = 80; x < 160; x++) px.fill(30, (y * 240 + x) * 4, (y * 240 + x) * 4 + 3); return [240, 792]; };

async function setup(records, { names = true, nickname = null } = {}) {
  const stars = toStars(records), { radar } = tasteProfile(records);
  const props = { photo: async () => null, picture: bottle, measure, art: {} };
  const deck = names ? await dress(stars, catsOf(stars), radar, props) : { cards: [], main: 0 }, time = timeline(planOf(stars, radar, deck.main));
  const stage = new RecapScene(gl, stars, time, radar, deck), options = { records, names, nickname, measure, art: { logo: 'logo', icon: 'icon' } };
  const { draw, names: called } = makeOverlay(stage, options);
  return { stage, time, options, overlay: draw, called };
}
const frames = ({ time, overlay }) => Array.from({ length: Math.ceil(time.end * 30) }, (_, i) => ({ t: i / 30, ...overlay(i / 30) }));
const spoken = (s) => [...new Set(frames(s).flatMap((f) => f.texts.map((x) => x.text)))];
function boxOf(x) {
  const full = (measure([x.text])[0] * x.size) / 100, k = Math.min(1, (x.maxWidth ?? Infinity) / full), w = full * k, left = x.align === 'left' ? x.x : x.align === 'right' ? x.x - w : x.x - w / 2;
  const half = x.size * k * (/^\d+$/.test(x.text) ? 0.36 : 0.42); // 숫자는 글자보다 낮다
  return [left, x.y - half, left + w, x.y + half];
}
const title = (f) => f.texts.filter((x) => [...x.text].length === 1 && x.y === 324).sort((a, b) => a.x - b.x).map((x) => x.text).join('');

const LONG = '보틀유니버스를사랑하는사람들모임'; // 앱이 받는 가장 긴 닉네임쯤
for (const [n, o] of [[1], [2], [3], [6], [8], [42], [300], [1, { lang: 'en' }], [3, { lang: 'en', nickname: 'Nova' }], [42, { lang: 'en' }], [42, { names: false }], [3, { names: false }], [42, { nickname: LONG }], [42, { lang: 'en', nickname: 'Christopher Longname' }]].map(([k, v = {}]) => [k, { lang: 'ko', ...v }])) {
  test(`글자가 서로 겹치거나 화면 끝에 붙지 않는다 — 기록 ${n}개, ${JSON.stringify(o)}`, async () => {
    setLang(o.lang);
    for (const { t, texts, pics } of frames(await setup(sample(n), o))) {
      const boxes = [...texts.filter((x) => x.alpha > 0.12).map((x) => [x.text, boxOf(x)]), ...pics.map((p) => ['[로고]', [p.x + p.w * 0.12, p.y, p.x + p.w * 0.88, p.y + p.h]])];
      boxes.forEach(([text, a], i) => {
        assert.ok(Number.isFinite(a[0] + a[1]) && a[0] >= 24 && a[2] <= W - 24 && a[1] > 0 && a[3] < H, `${t.toFixed(2)} ${text} ${a.map(Math.round)}`);
        for (const [other, b] of boxes.slice(i + 1)) {
          if ([...text].length === 1 && [...other].length === 1) continue; // 제목과 큰 숫자는 한 글자씩 그린다
          assert.ok(Math.min(a[2], b[2]) - Math.max(a[0], b[0]) < 4 || Math.min(a[3], b[3]) - Math.max(a[1], b[1]) < 4, `${t.toFixed(2)} ${text} / ${other}`);
        }
      });
    }
  });
}

test('제목에는 닉네임을 쓰고, 없으면 나의 우주다', async () => {
  for (const [lang, nickname, want] of [['ko', '별이', '별이의우주'], ['ko', null, '나의우주'], ['en', 'Nova', "Nova'sUniverse"], ['en', null, 'MyUniverse']]) {
    setLang(lang);
    const s = await setup(sample(8), { nickname });
    for (const t of [s.time.grown, s.time.outro - 1]) assert.equal(title(s.overlay(t)), want); // 처음과 마지막에 같은 제목이 뜬다
  }
});

test('이름은 앱 언어로 보여 주고, 번역이 없으면 라벨의 이름을 쓴다', async () => {
  for (const [lang, want] of [['ko', ['라가불린 16년', '닷사이 23', '아드벡 10년', 'Yebisu']], ['en', ['Lagavulin 16', 'Dassai 23', 'Ardbeg 10', 'Yebisu']]]) {
    setLang(lang);
    const all = spoken(await setup(sample(4)));
    want.forEach((x) => assert.ok(all.includes(x), `${lang} ${x}`));
  }
});

test('빈티지만 다른 와인은 영상과 이미지에서 구별된다', async () => {
  const names = ['Barton 2006 Réserve (Margaux)', 'Barton 2007 Réserve (Margaux)', 'Barton 2010 Réserve (Margaux)'];
  const s = await setup(names.map((n, i) => ({ id: `w${i}`, n, nk: null, ne: null, cat: 'wine', cl: 'red', iso: '250', abv: null, at: new Date(2026, i, 1).getTime() })));
  const film = spoken(s), image = floating(makePoster(s.stage, s.options).texts.filter((x) => x.flat)).flatMap((r) => r.names.map((x) => x.name));
  for (const name of ['Barton 2006 Réserve', 'Barton 2007 Réserve', 'Barton 2010 Réserve']) assert.ok(film.includes(name) && image.includes(name.replace(/ /g, '')), name);
});

// ── 별자리와 지구 ── 별의 자리는 id 마다 다르므로 id 를 바꿔 가며 여러 모양의 별자리를 만든다
const SHAPES = [1, 2, 3, 4, 5, 6, 8, 42].flatMap((n) => Array.from({ length: 12 }, (_, k) => sample(n).map((r) => ({ ...r, id: `${k}-${r.id}` }))));

test('별이 몇 개든 얼마나 흩어져 있든, 영상과 이미지에서 모두 제목과 글자 사이에 들어온다', () => {
  const cam = new THREE.PerspectiveCamera(50, W / H, 0.1, 2000);
  for (const records of SHAPES) for (const room of [SKY, CHART]) {
    const stars = toStars(records), th = room === CHART ? broadside(stars) : VIEW, { center: [x, y, z], far } = frameOf(stars, room, th);
    cam.position.set(x + far * Math.sin(POLE) * Math.sin(th), y + far * Math.cos(POLE), z + far * Math.sin(POLE) * Math.cos(th));
    cam.lookAt(x, y, z); cam.updateMatrixWorld();
    for (const s of stars) {
      const p = new THREE.Vector3(...s.sky).project(cam);
      assert.ok(Math.abs(p.x * W) / 2 <= room[0] + 1 && Math.abs(p.y * H) / 2 <= room[1] + 1, `${records.length} ${room} ${s.id}`);
    }
  }
});

test('지구는 별들이 떨어지기 전에는 화면 아래에 숨어 있고, 첫 별이 닿을 때 제자리에 온다', async () => {
  for (const records of SHAPES) {
    const { stage, time } = await setup(records, { names: false }), why = `${records.length} ${records[0].id}`;
    const earth = (t) => { stage.screens(t); const p = new THREE.Vector3().applyMatrix4(stage.cam.matrixWorldInverse), r = (GLOBE_R * FOCUS) / -p.z; return [(0.5 - p.applyMatrix4(stage.cam.projectionMatrix).y / 2) * H, r]; }; // 가운데의 높이와 반지름(px)
    const [low, r] = earth(time.fall), [y] = earth(time.globe);
    assert.ok(low - 1.36 * r > H, `${why} ${low} ${r}`); // 지구를 두르는 빛까지
    assert.ok(Math.abs(y - MIDDLE) < 1, `${why} ${y}`);
  }
});

test('별이 몇 개뿐이면 모두 이름을 달고 별자리가 다 이어질 때까지 남는다', async () => {
  setLang('ko');
  for (const n of [1, 2, 3, 4, 6]) {
    const s = await setup(sample(n)), names = s.stage.stars.map((x) => x.name), { births } = s.stage;
    births.forEach((t, i) => assert.ok(Number.isFinite(t) && (!i || t > births[i - 1]) && t < s.time.grown - 0.55, `${n} ${births}`));
    const last = s.overlay(s.time.grown - 0.1).texts.filter((x) => x.alpha > 0.5).map((x) => x.text).join(' '), kept = names.filter((x) => x.split(' ').every((w) => last.includes(w)));
    assert.ok(kept.length >= Math.min(n, 4) && kept.length >= n - 1, `${n} ${last}`); // 여섯쯤 되면 긴 이름 하나는 자리가 없을 수 있다
  }
});

test('별이 많으면 여러 술의 이름을 돌아가며 보여 준다', async () => {
  setLang('ko');
  for (const n of [42, 300]) {
    const s = await setup(sample(n)), all = spoken(s).join(' '), shown = s.stage.stars.filter((x) => all.includes(x.name));
    assert.ok(shown.length >= 10, `${n} ${shown.map((x) => x.name)}`);
  }
});

test('이름을 숨기면 어느 순간에도 이름이 나오지 않고, 카드의 벽도 없다', async () => {
  for (const lang of ['ko', 'en']) {
    setLang(lang);
    const s = await setup(sample(42), { names: false }), names = s.stage.stars.flatMap((x) => [x.name, x.label]);
    assert.ok(s.time.cast > s.time.end);
    for (const text of spoken(s)) assert.ok(!names.some((x) => text.includes(x)), text);
  }
});

test('마신 양으로 읽힐 말을 쓰지 않고, 언어가 섞이지 않는다', async () => {
  for (const lang of ['ko', 'en']) for (const n of [1, 42]) {
    setLang(lang);
    const s = await setup(sample(n)), T = s.time;
    for (const { t, texts } of [...frames(s), { t: 0, texts: makePoster(s.stage, s.options).texts }]) for (const { text } of texts) {
      assert.doesNotMatch(text, /\d\s*(병|잔|bottle|glass)|drank|마신|ABV|undefined|NaN|Invalid/i, text);
      if (text.includes('%')) assert.ok(/^\d+%$/.test(text) && t > T.taste && t < T.finale + 0.4, `${t} ${text}`); // 향과 맛의 몫에만 쓴다
      if (lang === 'en') assert.doesNotMatch(text, /[가-힣]/, text);
    }
  }
});

test('마지막에는 App Store 안내와 상표 안내가 끝까지 함께 보인다', async () => {
  for (const [lang, call, credit] of [['ko', 'App Store에서 다운로드', /^App Store는 .*Apple Inc\.의 서비스 마크입니다\.$/], ['en', 'Download on the App Store', /^App Store is a service mark of Apple Inc\./]]) {
    setLang(lang);
    for (const n of [1, 42]) {
      const s = await setup(sample(n)), { end } = s.time;
      for (const t of [end - 1.2, end - 0.02]) {
        const now = s.overlay(t).texts.filter((x) => x.alpha > 0.99).map((x) => x.text);
        assert.ok(now.includes(call) && now.some((x) => credit.test(x)) && now.includes('Bottle Universe'), `${n} ${t} ${now}`);
      }
      for (const text of spoken(s)) if (/app\s*store|앱\s*스토어/i.test(text)) assert.match(text, /App Store/); // Apple 이 정한 표기
    }
  }
});

test('별이 하나뿐인 나라에는 "외 0종"을 붙이지 않는다', async () => {
  setLang('ko');
  const all = spoken(await setup(sample(2))); // 영국 하나, 일본 하나
  assert.ok(all.some((x) => x.endsWith('라가불린 16년') && x.includes(' · ')));
  assert.ok(!all.some((x) => / 외 0종/.test(x)));
});

test('기록한 때를 모르면 날짜를 지어내지 않는다', async () => {
  setLang('ko');
  for (const n of [1, 8]) {
    const s = await setup(sample(n, false));
    for (const x of [...spoken(s), ...makePoster(s.stage, s.options).texts.map((y) => y.text)]) assert.doesNotMatch(x, /1970|\d월|undefined|NaN|Invalid/, x);
  }
});

test('관심 표시한 술을 지구본에서 먼저 보여 준다', async () => {
  setLang('ko');
  const line = async () => spoken(await setup(sample(8))).find((x) => x.startsWith('Japan · '));
  assert.match(await line(), /Yebisu 외 1종$/);
  markFavorite('b2', true);
  assert.match(await line(), /닷사이 23 외 1종$/);
});

// ── 이미지: 이름의 바다 ──
const span = (x) => { const w = (measure([x.text])[0] * x.size) / 100 + (x.tracking ?? 0) * ([...x.text].length - 1), l = x.align === 'left' ? x.x : x.x - w / 2; return [l, l + w]; };
const poster = async (n, o) => { const s = await setup(sample(n), o), { texts, pics } = makePoster(s.stage, s.options); return { ...s, pics, sea: texts.filter((x) => x.flat), rest: texts.filter((x) => !x.flat) }; };
// 눕힌 글자를 줄마다 모아 이름으로 되돌린다. 가까운 줄은 글자마다, 먼 줄은 이름마다 놓여 있다 → { name(빈칸 없이), l, r, size, tall, alpha }
function floating(sea) {
  const rows = new Map(); for (const x of sea) rows.set(x.y, [...(rows.get(x.y) ?? []), x]);
  return [...rows].sort((a, b) => b[0] - a[0]).map(([y, row]) => ({ y, names: row.map((x) => ({ x, l: span(x)[0], r: span(x)[1] })).sort((a, b) => a.l - b.l).reduce((all, { x, l, r }) => {
    const last = all.at(-1), text = x.text.replace(/ /g, '');
    if (last && l - last.r < x.size) { last.name += text; last.r = r; } else all.push({ name: text, l, r, size: x.size, tall: x.size * x.flat, alpha: x.alpha });
    return all;
  }, []) }));
}

test('모든 술의 이름이 바다에 비치고, 이름이 모자라면 되풀이해 물결을 끝까지 채운다', async () => {
  for (const lang of ['ko', 'en']) for (const n of [1, 2, 3, 8, 42, 300]) {
    setLang(lang);
    const { stage, sea } = await poster(n), rows = floating(sea), seen = new Set(rows.flatMap((r) => r.names.map((x) => x.name)));
    assert.equal(rows.length, waves().length);
    for (const { y, names } of rows) {
      const { size } = names[0], why = `${lang} ${n} ${Math.round(y)}`;
      assert.ok(names[0].l <= size * 1.6 && names.at(-1).r >= W - size * 1.6, `${why} 끝까지 ${names[0].l} ${names.at(-1).r}`);
      names.slice(1).forEach((x, i) => assert.ok(Math.abs(x.l - names[i].r - size * 1.5) < size * 0.2, `${why} 사이 ${x.l - names[i].r}`)); // 겹치지도, 비지도 않는다
    }
    const bare = stage.stars.map((s) => s.name.replace(/ /g, ''));
    for (const name of bare) assert.ok(seen.has(name), `${lang} ${n} ${name}`);
    const clear = bare.filter((name) => rows.some((r) => r.names.some((x) => x.name === name && x.tall > 6 && x.alpha > 0.15 && x.l >= 0 && x.r <= W))); // 온전히, 읽을 만한 크기로
    if (n <= 42) assert.ok(clear.length >= (n > 24 ? 0.9 * n : n), `${lang} ${n} ${clear.length}`);
    if (n > 24) rows.slice(0, 12).forEach((r, i) => assert.ok(!r.names.some((x) => rows[i + 1]?.names.some((y) => y.name === x.name)), `${n} ${i} 위아래 줄에 같은 이름`));
  }
});

test('이름은 바다에 눕는다 — 멀수록 작고 납작하며, 사람 쪽으로 기운다', async () => {
  const { sea } = await poster(42), rows = floating(sea);
  rows.slice(1).forEach((r, i) => assert.ok(r.names[0].size < rows[i].names[0].size && r.names[0].tall < rows[i].names[0].tall && r.y - rows[i].y > -0.1 * H));
  const steps = rows.slice(1).map((r, i) => rows[i].y - r.y);
  steps.slice(1).forEach((d, i) => assert.ok(d < steps[i], '줄 사이도 멀수록 좁다'));
  const left = sea.filter((x) => x.x < 300), right = sea.filter((x) => x.x > 700);
  assert.ok(left.length && right.length && left.every((x) => x.lean < 0) && right.every((x) => x.lean > 0));
  assert.ok(sea.every((x) => x.y - x.size * x.flat > 1166), '수평선에 선 사람을 덮지 않는다');
});

test('영상의 주인공은 바다에서도 가장 읽기 좋은 자리에 놓인다', async () => {
  const { stage, sea } = await poster(42), all = floating(sea).flatMap((r) => r.names).filter((x) => x.l >= 0 && x.r <= W).sort((a, b) => b.tall * b.alpha - a.tall * a.alpha);
  assert.ok(stage.cast.length > 0);
  for (const { star } of stage.cast) assert.ok(all.slice(0, 20).some((x) => x.name === stage.stars[star].name.replace(/ /g, '')), stage.stars[star].name);
});

test('이미지의 제목과 라벨은 여백 안에 있고 서로 겹치지 않는다', async () => {
  for (const o of [{}, { nickname: '별이' }, { nickname: LONG }, { lang: 'en', nickname: 'Christopher Longname' }, { lang: 'en', nickname: 'W'.repeat(30) }, { lang: 'en', nickname: "O'Neil" }]) for (const n of [1, 300]) {
    setLang(o.lang ?? 'ko');
    const { rest, stage, sea, pics } = await poster(n, o), title = rest[0], boxes = [...rest.map((x) => [...span(x), x.y - x.size * 0.5, x.y + x.size * 0.5]), ...pics.map((p) => [p.x, p.x + p.w, p.y, p.y + p.h])];
    assert.match(title.text, o.lang ? new RegExp(`^${o.nickname.replace("'", '’')}’s Universe$`) : new RegExp(`^${o.nickname ?? '나'}의 우주$`));
    assert.deepEqual(rest.slice(1).map((x) => x.text), [o.lang ? `${n} ${n > 1 ? 'stars' : 'star'}` : `별 ${n}개`, '·', o.lang ? `${stage.homes.length} ${stage.homes.length > 1 ? 'countries' : 'country'}` : `${stage.homes.length}개국`, 'Bottle Universe']);
    boxes.forEach((a, i) => {
      const why = rest[i]?.text ?? '[아이콘]';
      assert.ok(a[0] >= 65 && a[1] <= W - 65 && a[2] > 230 && a[3] < H - 100, `${why} ${a.map(Math.round)}`);
      boxes.slice(i + 1).forEach((b) => assert.ok(a[1] <= b[0] || b[1] <= a[0] || a[3] <= b[2] || b[3] <= a[2], why));
      if (a[2] > HORIZON) assert.ok(a[2] - SHORE > 24, `${why} 이름의 물결에 붙었다`);
    });
    assert.ok(Math.max(...sea.map((x) => x.y)) <= SHORE + 0.01);
    assert.ok(Math.abs(pics[0].x + span(rest.at(-1))[1] - W) < 1, '아이콘과 이름이 함께 가운데에 놓인다');
  }
});

test('원산지를 모르면 나라 수를 적지 않고, 같은 기록이면 늘 같은 그림이 나온다', async () => {
  setLang('ko');
  const records = sample(8).map((r) => ({ ...r, id: `x${r.id}`, iso: null })), a = await setup(records), b = await setup(records.slice().reverse());
  const { texts } = makePoster(a.stage, a.options);
  assert.ok(texts.some((x) => x.text === '별 8개') && !texts.some((x) => /개국|^·$/.test(x.text)));
  assert.deepEqual(makePoster(b.stage, b.options).texts, texts);
});

test('이미지의 별자리는 제목과 수평선 사이에 들어오고, 유난히 긴 선은 그리지 않는다', async () => {
  for (const records of SHAPES) {
    const { stage, time } = await setup(records, { names: false });
    stage.aim(time.end, true);
    const xy = stage.spots(0), lines = stage.scene.children.find((c) => c.geometry?.attributes.aShort), at = (i) => [xy[i * 2], xy[i * 2 + 1]];
    stage.stars.forEach((s, i) => { const [x, y] = at(i); assert.ok(x > 140 && x < W - 140 && y > 505 && y < HORIZON - 140, `${records.length} ${s.id} ${x} ${y}`); });
    if (lines) stage.edges.forEach((e, k) => { if (Math.hypot(at(e.a)[0] - at(e.b)[0], at(e.a)[1] - at(e.b)[1]) <= 150) assert.equal(lines.geometry.attributes.aShort.getX(k * 18), 1); });
  }
});

// ── 배경 음악 ── 악보가 가리키는 소리 조각을 이름과 음으로 되돌려 살핀다
const PIECES = JSON.parse(readFileSync(new URL('../../assets/recap/sound.json', import.meta.url), 'utf8'));
const heard = (notes) => notes.map((q) => {
  const [name, [from, long]] = Object.entries(PIECES).find(([, [a, n]]) => q.from >= a && q.from < a + n), base = parseInt(name.replace(/^\D+/, ''), 10);
  return { ...q, name, end: q.at + q.long, over: q.from + q.long * q.rate - (from + long), midi: base + 12 * Math.log2(q.rate) };
});
const nowhere = (list) => list.map((r) => ({ ...r, iso: null }));

for (const [why, records, o] of [...[1, 2, 3, 6, 8, 42, 300].map((n) => [`기록 ${n}개`, sample(n)]), ['이름 숨김', sample(42), { names: false }], ['하나뿐인데 이름 숨김', sample(1), { names: false }], ['원산지를 모름', nowhere(sample(8))], ['하나뿐인데 원산지를 모름', nowhere(sample(1))]]) {
  test(`음악이 장면마다 제때 바뀌며 끝까지 이어진다 — ${why}`, async () => {
    const { stage, time: T, called } = await setup(records, o), notes = heard(makeScore(stage, called));
    for (const q of notes) assert.ok(Object.values(q).slice(0, 11).every(Number.isFinite) && q.at >= 0 && q.at < T.film && q.long > 0 && q.over < 1e-6, JSON.stringify(q)); // 파일에 있는 소리를 영상이 끝나기 전에 낸다
    const beds = notes.filter((q) => PIECES[q.name][1] > 3 && !/^(ring|hall)/.test(q.name) && q.gain > 0), at = (name) => beds.filter((q) => q.name === name).map((q) => q.at + 0.1);
    for (const [name, t] of [['fall', T.fall], ['globe1', T.globe], ['wall', stage.cast.length > 1 ? T.cast : Infinity], ['look1', T.zoom], ['bands', T.bands], ['taste', T.taste], ['bloom', T.finale], ['finale', T.finale], ['logo', T.outro]]) {
      if (t > T.end) assert.deepEqual(at(name), [], name); else assert.ok(Math.abs(at(name)[0] - t * PACE) < 1e-6, `${name} ${at(name)} ${t * PACE}`);
    }
    let until = 0;
    for (const q of beds.sort((a, b) => a.at - b.at)) { assert.ok(!until || q.at < until - 1.5, `${q.name} 앞이 빈다`); until = Math.max(until, q.end); } // 앞 조각의 여운 속에서 다음 조각이 시작한다
    assert.ok(until > T.film - 0.01);
  });
}

test('술마다 자기 음이 있다 — 앱 언어나 함께 모인 술이 달라져도 같고, 어느 음이든 서로 어울린다', async () => {
  const notes = (n) => new Map(toStars(sample(n)).map((s) => [s.id, noteOf(s)])), many = notes(300);
  setLang('ko');
  for (const [id, note] of notes(8)) assert.equal(note, many.get(id));
  const used = { whisky: [59, 68], beer: [59, 68], wine: [71, 80], sake: [83, 92] };
  for (const s of toStars(sample(300))) { const [low, top] = used[s.cat], note = noteOf(s); assert.ok(note >= low && note <= top && [59, 61, 63, 66, 68].includes(59 + (note - 59) % 12), `${s.name} ${note}`); }
  for (const k of [0, 2, 4, 7, 9]) assert.ok([...many.values()].filter((n) => (n - 59) % 12 === k).length > 30, `${k}`); // 한 음에 몰리지 않는다
});

test('이름이 뜰 때마다 그 술의 음이 울린다', async () => {
  const { stage, called } = await setup(sample(42)), notes = heard(makeScore(stage, called));
  assert.ok(called.length > 2);
  for (const { star, at } of called) {
    const now = notes.filter((q) => q.name.startsWith('glass') && Math.abs(q.at - at * PACE) < 1e-6).map((q) => Math.round(q.midi) % 12);
    assert.ok(now.filter((k) => k === noteOf(stage.stars[star]) % 12).length > 1, `${stage.stars[star].name} ${now}`); // 그 음과 한 옥타브 아래
  }
});
