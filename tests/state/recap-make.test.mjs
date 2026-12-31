// 영상 만들기의 차례 — 앱의 만들기 코드(makeRecap)를 그대로, GL·인코더·파일만 흉내 내어 끝까지 돌린다. 실행: npm run test:state
import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { gate, mockFetch, reply, sleep } from '../auth/helpers.mjs';
import { native } from '../auth/stubs/expo.mjs';
import * as fs from '../auth/stubs/expo-file-system.mjs';
import * as fontStub from '../auth/stubs/expo-font.mjs';
import * as glStub from '../auth/stubs/expo-gl.mjs';
import { AppState } from '../auth/stubs/react-native.mjs';

process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';
const load = createRequire(new URL('../../src/three/places.ts', import.meta.url));
globalThis.require = (file) => (file.endsWith('.json') ? load(file) : file); // 앱에서는 Metro 가 읽어 주는 지도와 그림

let hurry = false; const clock = globalThis.setTimeout; // 만드는 화면이 먼저 나타나도록 쉬는 시간(250ms)은 건너뛴다. hurry: 사진을 기다리는 시간도 짧게
globalThis.setTimeout = (f, ms, ...rest) => clock(f, ms === 250 ? 10 : hurry && ms > 1000 ? ms / 40 : ms, ...rest);

let log = [], on = {}, busy = 0, before = 0; // 네이티브 모듈에 시킨 일의 차례 · 그 일을 할 때 끼어들 것 · 찍는 중인 장면의 수 · 영상을 시작하기 전에 그린 장면의 수
const act = (name, ...rest) => { log.push([name, ...rest]); on[name]?.(...rest); };
const title = (uri) => decodeURIComponent(uri).match(/([^/]+)\.\w+$/)[1];
native.BuVideo = {
  mix: async (_uri, notes, hall, seconds) => act('mix', notes.length, hall.length, seconds),
  start: (uri, context, canvas, w, h, fps) => { busy = 0; before = glStub.frames.ended; fs.write(uri); act('start', title(uri), context, canvas, w, h, fps); },
  shoot: async (i, still) => { // 장면을 다 그려 넘긴 다음에, 한 번에 하나씩 시켜야 한다
    assert.deepEqual([++busy, glStub.frames.ended - before], [1, i + 1]);
    if (still) fs.write(still);
    act('shoot', i, still && title(still)); await null; busy -= 1;
  },
  finish: async () => act('finish'),
  cancel: () => act('cancel'),
  strip: async (from, to) => { act('strip', from, to); fs.write(to); },
  measure: (texts) => texts.map((t) => t.length * 60),
  glyph: () => [4, 4, 1, 3],
  picture: (uri, _texts, px) => { act('picture', uri); if (!/\.(png|jpg)$/.test(uri) && !fs.files.has(uri)) return []; px.fill(255, 0, 240 * 792 * 4); for (let y = 20; y < 780; y++) for (let x = 80; x < 160; x++) px.fill(30, (y * 240 + x) * 4, (y * 240 + x) * 4 + 3); return [240, 792]; }, // 흰 바탕의 병
};
const { clearRecap, intact, makeRecap, prepare, silence } = await import('../../src/recap/make.ts');
const { filmOf, nameOf } = await import('../../src/recap/film.ts');
const { daysOf, toStars } = await import('../../src/recap/stars.ts');
const { heroesOf } = await import('../../src/recap/heroes.ts');
const { clearKept } = await import('../../src/catalog/kept.ts');
const { setLang } = await import('../../src/i18n/index.ts');

const sample = (n) => Array.from({ length: n }, (_, i) => { const [name, cat, cl, iso] = [['Lagavulin 16', 'whisky', 'peat', '826'], ['獺祭 二割三分', 'sake', 'ginjo', '392'], ['Yebisu', 'beer', 'lager', '392']][i % 3]; return { id: `a${i}`, n: `${name}${i > 2 ? ` No ${i}` : ''}`, nk: null, ne: null, cat, cl, iso, abv: null, at: new Date(2026, i % 12, 1 + (i % 28)).getTime() }; });
const ONE = sample(1), THREE = sample(3), PLAN = ['mix', 'start', 'shoot', 'finish', 'cancel'];
const plan = (records) => { const heroes = heroesOf(records).map((id) => records.findIndex((r) => r.id === id)); return filmOf({ stars: toStars(records), heroes, crowd: [], palate: null, nickname: null, measure: native.BuVideo.measure }); }; // 같은 기록으로 짠 영상(취향을 모르고, 뒤에 놓을 술이 없을 때)
let ratios = [];
const make = (over = {}) => { const { records = ONE, likes = {} } = over; return makeRecap({ records, likes, heroes: heroesOf(records, likes), nickname: null, onProgress: (ratio) => ratios.push(ratio), ...over }); };
const names = () => log.map(([name]) => name).filter((name, i, all) => name !== 'picture' && (name !== 'shoot' || all[i - 1] !== name)); // 이어서 찍은 장면은 하나로
const shots = () => log.flatMap(([name, i]) => (name === 'shoot' ? [i] : [])), times = (name) => log.filter(([x]) => x === name).length;
const kept = () => [...fs.files].filter((uri) => !/\/photos\//.test(uri)).sort(), files = (r) => [r.film, ...r.stills.map((s) => s.uri)].sort(); // 받아 둔 사진은 화면을 닫을 때 치운다
const until = async (ready) => { while (!ready()) await sleep(5); };
const photos = (wait) => mockFetch(async (c) => { await wait; return reply(200, { id: c.path.split('/').pop(), name: 'x', image_url: 'https://img.test/x.jpg' }); });
const leave = (ms = 250) => { AppState.__set('background'); clock(() => AppState.__set('active'), ms); }; // 앱을 나갔다가 돌아온다
const loads = (t, fail = () => false) => { const all = [], { downloadFileAsync } = fs.File; fs.File.downloadFileAsync = async (url, to) => { all.push(title(to.uri)); if (fail(all)) throw new Error('network'); return downloadFileAsync(url, to); }; t.after(() => { fs.File.downloadFileAsync = downloadFileAsync; }); return all; }; // 내려받은 사진

beforeEach(async () => { await clearKept(); clearRecap(); setLang('ko'); log = []; on = {}; ratios = []; fs.__reset(); glStub.__reset(); AppState.__set('active'); photos(); });
afterEach(() => { AppState.__set('active'); setLang('en'); });

test('처음부터 끝까지 한 번에 찍어 한 영상으로 쓴다', async () => {
  const made = await make({ records: THREE }).done, count = Math.round(plan(THREE).long * 30);
  assert.deepEqual(names(), PLAN);
  const [, name, context, canvas, ...size] = log.find(([x]) => x === 'start');
  assert.deepEqual([name, context, size], ['나의 우주', 7, [1080, 1920, 30]]);
  assert.ok(Number.isInteger(canvas) && canvas > 100, `다 그린 장면이 놓이는 프레임버퍼의 번호 ${canvas}`);
  assert.deepEqual(shots(), Array.from({ length: count }, (_, i) => i));
  assert.deepEqual([title(made.film), made.long], ['나의 우주', count / 30]);
  assert.deepEqual(kept(), files(made));
  assert.ok(files(made).every((uri) => /^file:\/\/\/cache\/recap\/\d+\//.test(uri)));
  assert.deepEqual(glStub.contexts, { made: 1, gone: 1 });
  assert.equal(fontStub.loaded.size, 6);
});

test('장면마다 말할 것이 다 나온 순간을 이미지 한 장으로 남긴다', async () => {
  const { stills } = await make({ records: THREE }).done, { scenes } = plan(THREE), want = scenes.flatMap((s) => (s.stills ?? []).map((t, n, all) => ({ id: s.id, title: nameOf(s.id) + (all.length > 1 ? ` ${n + 1}` : ''), at: s.at + t })));
  assert.deepEqual([...new Set(scenes.map((s) => s.id))].filter((id) => !want.some((x) => x.id === id)), ['intro', 'outro']); // 로고만 나오는 장면은 남기지 않는다
  assert.deepEqual(want.filter((x) => x.id === 'days').map((x) => x.title), ['날짜별로 만난 술 1', '날짜별로 만난 술 2', '날짜별로 만난 술 3']);
  assert.deepEqual(stills.map((s) => [s.id, s.title, title(s.uri)]), want.map((x) => [x.id, x.title, x.title]));
  stills.forEach((s, i) => assert.ok(s.from <= want[i].at && (!i || s.from > want[i - 1].at), `${s.title} ${s.from}`)); // 영상에서 이미지로 바꾸면 보던 것이 나온다
  assert.deepEqual(log.filter(([name, , still]) => name === 'shoot' && still).map(([, i, still]) => [i, still]), want.map((x) => [Math.round(x.at * 30), x.title]));
});

test('소리는 영상만큼 길게, 한 번만 섞는다', async () => {
  await make({ records: THREE }).done;
  const [[, notes, hall, seconds], ...more] = log.filter(([name]) => name === 'mix');
  assert.ok(!more.length && Math.abs(seconds - plan(THREE).long) < 1e-6 && hall === 2 && notes > 60, `${seconds}초 ${notes}음`);
});

test('얼마나 되었는지는 0에서 1까지, 나갔다 와서 처음부터 다시 찍어도 뒤로 가지 않고 알린다', async () => {
  let once = true;
  on.shoot = (i) => { if (i === 300 && once) { once = false; leave(60); } };
  await make().done;
  assert.equal(times('start'), 2);
  assert.deepEqual([ratios[0], ratios.at(-1)], [0, 1]);
  assert.ok(ratios.every((r, i) => !i || r >= ratios[i - 1]));
  assert.ok(ratios.every((r, i) => !i || r - ratios[i - 1] < 0.1), '한꺼번에 뛰지 않는다');
});

// ── 사진 ──
test('사진은 날짜별로 보여 줄 술과 주인공, 뒤에 흩어 놓을 만큼만 받는다', async () => {
  const records = sample(60), likes = { a1: 1, a7: 1, a11: 1, a23: 1, a30: 1, a47: 1 }, calls = photos(), heroes = heroesOf(records, likes), stars = toStars(records, likes), lead = [...new Set([...daysOf(stars).map((i) => stars[i].id), ...heroes])];
  assert.ok(lead.length > heroes.length);
  await make({ records, likes, heroes }).done;
  const asked = calls.map((c) => c.path.split('/').pop());
  assert.equal(new Set(asked).size, asked.length);
  assert.deepEqual(asked.slice(0, lead.length).sort(), lead.sort());
  assert.ok(asked.length > lead.length && asked.length <= lead.length + 28, `${asked.length}`);
  assert.equal(log.filter(([name, uri]) => name === 'picture' && /\/photos\//.test(uri)).length, lead.length + 24); // 뒤에는 스물네 장까지만 놓는다
});

test('화면을 열 때 미리 받아 둔 사진은 만들 때 다시 받지 않는다', async (t) => {
  const all = loads(t), cast = { records: THREE, likes: {}, heroes: heroesOf(THREE) };
  prepare(cast); prepare(cast);
  await until(() => all.length === 3);
  await make(cast).done; await make(cast).done; // 다시 만들어도 마찬가지다
  assert.deepEqual(all.toSorted(), ['a0', 'a1', 'a2']);
  assert.equal(log.filter(([name, uri]) => name === 'picture' && /\/photos\//.test(uri)).length, 6);
  prepare({ records: [], heroes: [] }); // 기록이 없으면 할 일이 없다
});

test('미리 받지 못한 사진은 만들 때 다시 받아 본다', async (t) => {
  const all = loads(t, (l) => l.length < 4), cast = { records: THREE, likes: {}, heroes: heroesOf(THREE) };
  prepare(cast);
  await until(() => all.length === 3); await sleep(10);
  await make(cast).done;
  assert.deepEqual(all.slice(3).toSorted(), ['a0', 'a1', 'a2']);
  assert.equal(log.filter(([name, uri]) => name === 'picture' && /\/photos\//.test(uri)).length, 3);
});

test('화면을 닫으면 받던 사진도 남지 않는다', async (t) => {
  const slow = gate(), calls = photos(slow.promise), all = loads(t);
  prepare({ records: THREE, likes: {}, heroes: heroesOf(THREE) });
  await until(() => calls.length === 3);
  clearRecap(); slow.open(); await sleep(20);
  assert.deepEqual([all, [...fs.files, ...fs.folders]], [[], []]);
});

test('미리 받는 사이에 화면을 닫으면 나머지 사진은 주소도 묻지 않는다', async () => {
  const records = sample(60), stars = toStars(records), slow = gate(), calls = photos(slow.promise);
  prepare({ records, heroes: heroesOf(records) });
  await until(() => calls.length);
  clearRecap(); slow.open(); await sleep(40);
  assert.equal(calls.length, new Set([...daysOf(stars).map((i) => stars[i].id), ...heroesOf(records)]).size, '먼저 물어 둔 것까지만');
});

test('사진이 늦으면 기다리다 말고 없는 대로 만든다', async () => {
  const slow = gate(); hurry = true;
  try {
    photos(slow.promise); // 다 만들 때까지 오지 않는다
    assert.ok(await make({ records: THREE }).done);
    assert.ok(log.some(([name, uri]) => name === 'picture' && /bottles\//.test(uri)), '사진이 없으면 그린 병을 놓는다');
  } finally { hurry = false; slow.open(); await sleep(20); }
});

// ── 그만두기 ──
test('다시 만들면 앞의 영상은 지운다', async () => {
  const first = await make().done; await silence(first.film);
  await sleep(2);
  const second = await make().done;
  assert.notEqual(first.film, second.film); // 앞의 것이 캐시에서 나오지 않게 자리를 바꾼다
  assert.deepEqual(kept(), files(second));
});

test('그만두면 쓰던 파일을 지우고, 다음 영상은 앞의 정리가 끝난 뒤에 시작한다', async () => {
  let first = null;
  on.shoot = (i) => { if (i === 9) first.cancel(); };
  first = make();
  const second = make();
  on.start = () => { assert.equal(glStub.contexts.gone, glStub.contexts.made - 1); };
  assert.equal(await first.done, null);
  assert.deepEqual([shots().at(-1), kept()], [9, []]);
  const made = await second.done;
  assert.deepEqual(kept(), files(made));
  assert.deepEqual(names(), ['mix', 'start', 'shoot', 'cancel', ...PLAN]);
});

test('사진을 기다리는 동안 그만두면 바로 멈춘다', async () => {
  const slow = gate(), calls = photos(slow.promise), job = make();
  await until(() => calls.length && glStub.contexts.made);
  const from = Date.now();
  job.cancel();
  assert.equal(await job.done, null);
  assert.ok(Date.now() - from < 1000);
  slow.open(); await sleep(20);
  assert.deepEqual([kept(), names(), glStub.contexts], [[], ['cancel'], { made: 1, gone: 1 }]);
});

test('소리를 섞는 동안 그만두거나 앱을 나가면 찍기 시작하지 않는다', async (t) => {
  const { mix } = native.BuVideo; let slow; t.after(() => { native.BuVideo.mix = mix; });
  native.BuVideo.mix = async (...a) => { await mix(...a); await slow.promise; };
  const start = async () => { slow = gate(); log = []; const job = make(); await until(() => times('mix')); await sleep(40); return job; };
  let job = await start();
  job.cancel(); slow.open();
  assert.deepEqual([await job.done, names(), kept()], [null, ['mix', 'cancel'], []]);
  job = await start();
  AppState.__set('background'); slow.open(); await sleep(250);
  assert.deepEqual(names(), ['mix']);
  AppState.__set('active');
  assert.ok(await job.done);
  assert.deepEqual([names(), glStub.used.background], [PLAN, undefined]);
});

test('마무리하는 사이에 그만둬도 다 쓴 파일이 남지 않는다', async () => {
  let job = null;
  on.finish = () => job.cancel();
  job = make();
  assert.equal(await job.done, null);
  assert.deepEqual([names(), kept()], [PLAN, []]);
});

// ── 앱을 나갔다 오기 ── iOS 는 배경에서 GPU 를 쓰는 앱을 끝내 버린다
test('사진을 받는 동안 앱을 나가면 돌아올 때까지 GPU 를 쓰지 않는다', async () => {
  const slow = gate(), calls = photos(slow.promise), job = make();
  await until(() => calls.length && glStub.contexts.made);
  AppState.__set('background');
  slow.open();
  await sleep(250);
  assert.deepEqual(names(), []);
  AppState.__set('active');
  assert.ok(await job.done);
  assert.equal(glStub.used.background, undefined);
});

test('찍는 도중에 앱을 나가면 돌아와서 처음부터 다시 찍는다. 소리는 다시 섞지 않는다', async () => {
  let once = true;
  on.shoot = (i) => { if (i === 123 && once) { once = false; leave(); } };
  const made = await make().done, count = Math.round(plan(ONE).long * 30);
  assert.deepEqual(names(), ['mix', 'start', 'shoot', 'start', 'shoot', 'finish', 'cancel']);
  assert.deepEqual(shots(), [...Array.from({ length: 124 }, (_, i) => i), ...Array.from({ length: count }, (_, i) => i)]);
  assert.deepEqual(kept(), files(made));
  assert.equal(glStub.used.background, undefined);
});

test('마무리하는 사이에 앱을 나가면, 돌아온 뒤에 치우고 알린다', async () => {
  on.finish = () => { AppState.__set('background'); };
  const job = make(); let over = false; job.done.then(() => { over = true; });
  await until(() => times('finish'));
  await sleep(250);
  assert.deepEqual([names(), over, glStub.contexts], [PLAN.slice(0, -1), false, { made: 1, gone: 0 }]);
  AppState.__set('active');
  const made = await job.done;
  assert.deepEqual(kept(), files(made));
  assert.equal(glStub.used.background, undefined);
});

test('그만두자마자 앱을 나가도 GL 은 돌아온 뒤에 치운다', async () => {
  for (const when of ['shoot', 'finish']) {
    let job = null; glStub.__reset();
    on = { [when]: (i) => { if (when === 'finish' || i === 9) { job.cancel(); AppState.__set('background'); } } };
    job = make();
    await until(() => AppState.currentState === 'background');
    await sleep(250);
    assert.deepEqual(glStub.contexts, { made: 1, gone: 0 }, when);
    AppState.__set('active');
    assert.equal(await job.done, null);
    assert.deepEqual([glStub.contexts, kept()], [{ made: 1, gone: 1 }, []], when);
  }
});

test('앱을 나가는 바람에 실패한 것은 실패로 치지 않는다', async () => {
  let left = 3;
  on.shoot = (i) => { if (i === 40 && left-- > 0) { clock(leave, 20); throw new Error('encoder'); } }; // 앱이 나갔다는 알림은 조금 늦게 온다
  assert.ok(await make().done);
  assert.equal(times('start'), 4);
});

// ── 실패 ──
test('찍다가 실패하면 한 번은 조용히 다시 한다. 또 실패하면 알리고 치운다', async () => {
  let broken = 1;
  on.shoot = (i) => { if (i === 5 && broken-- > 0) throw new Error('encoder'); };
  assert.ok(await make().done);
  assert.deepEqual(names(), ['mix', 'start', 'shoot', 'start', 'shoot', 'finish', 'cancel']);
  broken = 2;
  await assert.rejects(make().done, /encoder/);
  assert.deepEqual([kept(), glStub.contexts], [[], { made: 2, gone: 2 }]);
  assert.ok(await make().done); // 다시 누르면 만든다
});

test('마무리에 실패해도 한 번은 조용히 다시 한다', async () => {
  let broken = 1;
  on.finish = () => { if (broken-- > 0) throw new Error('disk'); };
  assert.ok(await make().done);
  assert.deepEqual([times('start'), times('finish'), times('mix')], [2, 2, 1]);
});

test('소리를 섞지 못하면 다시 해 보고, 그래도 안 되면 소리 없는 영상을 만들지 않고 알린다', async () => {
  let broken = 1;
  on.mix = () => { if (broken-- > 0) throw new Error('sound'); };
  assert.ok(await make().done);
  assert.deepEqual(names(), ['mix', ...PLAN]);
  log = []; broken = 9;
  await assert.rejects(make().done, /sound/);
  assert.deepEqual([times('start'), kept(), glStub.contexts], [0, [], { made: 2, gone: 2 }]);
});

test('이름이 그림 문자뿐이라 글꼴에 모양이 없어도 영상을 만든다', async (t) => {
  const { glyph } = native.BuVideo, blank = []; t.after(() => { native.BuVideo.glyph = glyph; });
  native.BuVideo.glyph = (text, ...rest) => (/[\p{L}\p{N}]/u.test(text) ? glyph(text, ...rest) : (blank.push(text), []));
  assert.ok(await make({ records: [{ ...ONE[0], n: '🍶' }, ...THREE.slice(1)] }).done);
  assert.ok(blank.includes('🍶'), blank.join());
});

test('만들어 둔 영상과 이미지 가운데 하나라도 지워졌으면 그대로 쓰지 않는다', async () => {
  const made = await make({ records: THREE }).done;
  assert.equal(intact(made), true);
  for (const uri of [made.film, made.stills.at(-1).uri]) { fs.files.delete(uri); assert.equal(intact(made), false, title(uri)); fs.files.add(uri); }
  clearRecap();
  assert.equal(intact(made), false);
});

// ── 모듈 ──
test('모듈에 시키는 일은 흉내 낸 것이 전부다', async () => { // 앱이 새 일을 시키기 시작하면 여기 흉내도 함께 고친다
  const { readFileSync, readdirSync } = await import('node:fs'), dir = new URL('../../src/recap/', import.meta.url);
  const used = new Set(readdirSync(dir).flatMap((f) => [...readFileSync(new URL(f, dir), 'utf8').matchAll(/\b(?:native|Native!)\.(\w+)/g)].map((m) => m[1])));
  assert.deepEqual([...used].sort(), Object.keys(native.BuVideo).sort());
});

test('소리 없는 영상은 같은 이름으로 따로 쓰고, 화면을 닫을 때 모두 지운다', async () => {
  const { film } = await make().done, silent = await silence(film);
  assert.match(silent, /^file:\/\/\/cache\/recap\/\d+\/silent\/나의 우주\.mp4$/);
  assert.deepEqual(log.at(-1), ['strip', film, silent]);
  assert.ok([film, silent].every((uri) => fs.files.has(uri)));
  clearRecap();
  assert.deepEqual([...fs.files, ...fs.folders], []);
});
