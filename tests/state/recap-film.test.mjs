// 내 우주 영상 전체 — 앱의 장면(RecapScene)을 그대로, 그리기만 흉내 내는 GL 로 돌려 모든 순간의 글자와 별 지도를 살핀다
import test, { afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import * as THREE from 'three';
import { fakeGL } from '../auth/stubs/expo-gl.mjs';
globalThis.require = createRequire(new URL('../../src/three/places.ts', import.meta.url)); // 앱에서는 Metro 가 읽어 주는 지도 JSON
const { RecapScene } = await import('../../src/recap/scene.ts');
const { makeOverlay, makePosters, PAGE, pages } = await import('../../src/recap/overlay.ts');
const { catsOf, CHART, frameOf, planOf, SKY, toStars } = await import('../../src/recap/stars.ts');
const { dress } = await import('../../src/recap/cast.ts');
const { FOCUS, H, MIDDLE, POLE, timeline, VIEW, W } = await import('../../src/recap/timeline.ts');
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

async function setup(records, { names = true, nickname = null } = {}) {
  const stars = toStars(records), { radar } = tasteProfile(records);
  const props = { photo: async () => null, picture: (_, __, px) => { px.fill(255); for (let y = 20; y < 780; y++) px.fill(30, (y * 240 + 80) * 4, (y * 240 + 160) * 4); return [240, 792]; }, measure, art: {} };
  const deck = names ? await dress(stars, catsOf(stars), radar, props) : { cards: [], main: 0 }, time = timeline(planOf(stars, radar, deck.main));
  const stage = new RecapScene(gl, stars, time, radar, deck), options = { records, names, nickname, measure, art: { logo: 'logo', shade: 'shade' } };
  return { stage, time, options, overlay: makeOverlay(stage, options) };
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

test('빈티지만 다른 와인은 영상과 별 지도에서 구별된다', async () => {
  const names = ['Barton 2006 Réserve (Margaux)', 'Barton 2007 Réserve (Margaux)', 'Barton 2010 Réserve (Margaux)'];
  const s = await setup(names.map((n, i) => ({ id: `w${i}`, n, nk: null, ne: null, cat: 'wine', cl: 'red', iso: '250', abv: null, at: new Date(2026, i, 1).getTime() })));
  const film = spoken(s), map = makePosters(s.stage, s.options)[0].texts.flatMap((x) => x.text.split('  ·  '));
  for (const name of ['Barton 2006 Réserve', 'Barton 2007 Réserve', 'Barton 2010 Réserve']) assert.ok(film.includes(name) && map.includes(name), name);
});

// ── 별자리와 지구 ── 별의 자리는 id 마다 다르므로 id 를 바꿔 가며 여러 모양의 별자리를 만든다
const SHAPES = [1, 2, 3, 4, 5, 6, 8, 42].flatMap((n) => Array.from({ length: 12 }, (_, k) => sample(n).map((r) => ({ ...r, id: `${k}-${r.id}` }))));

test('별이 몇 개든 얼마나 흩어져 있든, 영상과 별 지도에서 모두 제목과 글자 사이에 들어온다', () => {
  const cam = new THREE.PerspectiveCamera(50, W / H, 0.1, 2000);
  for (const records of SHAPES) for (const room of [SKY, CHART]) {
    const stars = toStars(records), { center: [x, y, z], far } = frameOf(stars, room);
    cam.position.set(x + far * Math.sin(POLE) * Math.sin(VIEW), y + far * Math.cos(POLE), z + far * Math.sin(POLE) * Math.cos(VIEW));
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
    for (const { t, texts } of [...frames(s), ...makePosters(s.stage, s.options).map((p) => ({ t: 0, texts: p.texts }))]) for (const { text } of texts) {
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
    for (const x of [...spoken(s), ...makePosters(s.stage, s.options).flatMap((p) => p.texts.map((y) => y.text))]) assert.doesNotMatch(x, /1970|\d월|undefined|NaN|Invalid/, x);
  }
});

test('관심 표시한 술을 지구본에서 먼저 보여 준다', async () => {
  setLang('ko');
  const line = async () => spoken(await setup(sample(8))).find((x) => x.startsWith('Japan · '));
  assert.match(await line(), /Yebisu 외 1종$/);
  markFavorite('b2', true);
  assert.match(await line(), /닷사이 23 외 1종$/);
});

test('별 지도는 모든 이름을 한 번씩 담고, 많으면 여러 장으로 나눈다', async () => {
  setLang('ko');
  for (const [n, sheets] of [[1, 1], [5, 1], [42, 1], [50, 1], [51, 2], [300, 6]]) {
    const s = await setup(sample(n)), posters = makePosters(s.stage, s.options), split = pages(s.stage.stars);
    assert.equal(posters.length, sheets, `${n}`);
    assert.deepEqual(split.flat().flatMap((g) => g.ids).sort((a, b) => a - b), s.stage.stars.map((_, i) => i));
    split.forEach((groups) => assert.ok(groups.reduce((sum, g) => sum + g.ids.length, 0) <= PAGE));
    const all = posters.flatMap((p) => p.texts.map((x) => x.text)).join('  ·  ').split('  ·  ');
    for (const star of s.stage.stars) assert.ok(all.includes(star.name), `${n} ${star.name}`);
    posters.forEach((p) => {
      assert.equal(p.only === null, posters.length === 1);
      for (const x of p.texts) { const [l, top, r, b] = boxOf(x); assert.ok(l >= 24 && r <= W - 24 && top > 0 && b < H - 40, `${n} ${x.text}`); }
    });
  }
});
