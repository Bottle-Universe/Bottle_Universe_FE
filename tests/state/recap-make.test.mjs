// 영상 만들기의 차례 — 앱의 만들기 코드(makeRecap)를 그대로, GL·인코더·파일만 흉내 내어 끝까지 돌린다. 실행: npm run test:state
import test, { afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { gate, mockFetch, reply, sleep } from '../auth/helpers.mjs';
import { native } from '../auth/stubs/expo.mjs';
import * as fs from '../auth/stubs/expo-file-system.mjs';
import * as glStub from '../auth/stubs/expo-gl.mjs';
import { AppState } from '../auth/stubs/react-native.mjs';

process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';
const load = createRequire(new URL('../../src/three/places.ts', import.meta.url));
globalThis.require = (file) => (file.endsWith('.json') ? load(file) : file); // 앱에서는 Metro 가 읽어 주는 지도와 그림
globalThis.self = globalThis; globalThis.cancelAnimationFrame = () => {}; // RN 에는 있고 three 가 찾는 것

let log = [], on = {}; // 네이티브 모듈에 시킨 일의 차례 · 그 일을 할 때 끼어들 것
const act = (name, ...rest) => { log.push([name, ...rest]); on[name]?.(...rest); };
native.BuVideo = {
  mix: async (_uri, notes, hall, seconds) => act('mix', notes.length > 40 && hall.length === 2, seconds),
  start: (uri, w, h, fps) => { act('start', w, h, fps); fs.write(uri); },
  append: (_px, i) => act('append', i),
  finish: async () => act('finish'),
  cancel: () => act('cancel'),
  strip: async (from, to) => { act('strip', from, to); fs.write(to); },
  still: (uri, _px, w, h, texts, pics) => { act('still', w, h, texts.length > 100, pics.length); fs.write(uri); },
  measure: (texts) => texts.map((t) => t.length * 60),
  picture: (uri, _texts, px) => { if (/sea\.jpg$/.test(uri)) act('sea'); px.fill(255); for (let y = 20; y < 780; y++) for (let x = 80; x < 160; x++) px.fill(30, (y * 240 + x) * 4, (y * 240 + x) * 4 + 3); return [240, 792]; }, // 흰 바탕의 병
};
const { clearRecap, makeRecap, silence } = await import('../../src/recap/make.ts');
const { clearKept } = await import('../../src/catalog/kept.ts');
const { setLang } = await import('../../src/i18n/index.ts');

const RECORDS = [['a1', 'Lagavulin 16', 'whisky', 'peat', '826'], ['b2', '獺祭 二割三分', 'sake', 'ginjo', '392'], ['c3', 'Yebisu', 'beer', 'lager', '392']]
  .map(([id, n, cat, cl, iso], i) => ({ id, n, nk: null, ne: null, cat, cl, iso, abv: null, at: new Date(2026, i, 1).getTime() }));
const make = (over = {}) => makeRecap({ records: RECORDS, names: true, nickname: null, onProgress() {}, ...over });
const names = () => log.map(([name]) => name).filter((name, i, all) => name !== 'append' || all[i - 1] !== 'append'); // 이어진 프레임은 하나로
const left = () => [...fs.files, ...fs.folders];
const until = async (ready) => { while (!ready()) await sleep(5); };
const photos = (wait) => mockFetch(async (c) => { await wait; return reply(200, { id: c.path.split('/').pop(), name: 'x', image_url: 'https://img.test/x.jpg' }); });

beforeEach(async () => { await clearKept(); setLang('ko'); log = []; on = {}; fs.__reset(); glStub.__reset(); AppState.__set('active'); photos(); });
afterEach(() => { AppState.__set('active'); setLang('en'); });

test('기록마다 사진을 받고, 모든 프레임을 차례로 쓴 뒤 이미지까지 만든다', async () => {
  const calls = photos(), steps = [];
  const made = await make({ onProgress: (p) => steps.push(p) }).done;
  assert.deepEqual(calls.map((c) => c.path).sort(), RECORDS.map((r) => `/v1/products/${r.id}`));
  assert.deepEqual(log[0].slice(0, 2), ['mix', true]); // 소리를 먼저 섞어 두고 영상을 쓴다
  assert.deepEqual(log[1], ['start', 1080, 1920, 30]);
  assert.deepEqual(names(), ['mix', 'start', 'append', 'finish', 'sea', 'still', 'cancel']);
  assert.deepEqual(log.find(([name]) => name === 'still'), ['still', 1080, 1920, true, 1]); // 바다를 채운 이름들과 앱 아이콘
  const frames = log.filter(([name]) => name === 'append').map(([, i]) => i);
  assert.ok(frames.length > 600 && frames.every((f, i) => f === i), `${frames.length} 프레임`);
  assert.ok(Math.abs(log[0][2] - frames.length / 30) < 0.02, '소리와 그림의 길이가 같다');
  assert.ok(steps.every((p, i) => !i || p >= steps[i - 1]) && steps.at(-1) === 1);
  assert.match(made.video, /^file:\/\/\/cache\/recap\/\d+\/나의 우주\.mp4$/);
  assert.match(made.image, /^file:\/\/\/cache\/recap\/\d+\/나의 우주\.png$/);
  assert.ok([made.video, made.image].every((uri) => fs.files.has(uri)));
  assert.deepEqual(glStub.contexts, { made: 1, gone: 1 });
});

test('이름을 숨기면 상품을 조회하지 않고 이름으로 채우는 이미지도 만들지 않는다', async () => {
  const calls = photos(), made = await make({ names: false }).done;
  assert.equal(calls.length, 0);
  assert.equal(made.image, null);
  assert.ok(!names().includes('still'));
});

test('취소하면 만들던 파일을 바로 지우고, 다음 영상은 앞의 정리가 끝난 뒤에 시작한다', async () => {
  let first = null;
  on.append = (i) => { if (i === 9) first.cancel(); };
  first = make();
  const second = make();
  on.start = () => { assert.deepEqual(glStub.contexts, { made: glStub.contexts.made, gone: glStub.contexts.made - 1 }); };
  assert.equal(await first.done, null);
  assert.deepEqual(left(), []);
  assert.ok(await second.done);
  assert.deepEqual(names(), ['mix', 'start', 'append', 'cancel', 'mix', 'start', 'append', 'finish', 'sea', 'still', 'cancel']);
});

test('사진을 받는 동안 취소해도 받은 사진이 남지 않는다', async () => {
  const slow = gate(), calls = photos(slow.promise), job = make();
  await until(() => calls.length);
  job.cancel();
  slow.open();
  assert.equal(await job.done, null);
  assert.deepEqual(left(), []);
  assert.equal(glStub.contexts.made, 0);
});

test('사진을 받는 동안 앱을 나가면 돌아올 때까지 GL 을 만들지 않는다', async () => {
  const slow = gate(), calls = photos(slow.promise), job = make();
  await until(() => calls.length);
  AppState.__set('background');
  slow.open();
  await sleep(250);
  assert.equal(glStub.contexts.made, 0);
  AppState.__set('active');
  assert.ok(await job.done);
  assert.equal(glStub.used.background, undefined);
});

test('만드는 도중에 앱을 나가면 돌아와서 처음부터 다시 만든다', async () => {
  let away = true;
  on.append = (i) => { if (i === 21 && away) { away = false; AppState.__set('background'); setTimeout(() => AppState.__set('active'), 250); } };
  assert.ok(await make().done);
  const starts = log.flatMap(([name], at) => (name === 'start' ? [at] : []));
  assert.equal(starts.length, 2);
  assert.deepEqual(log[starts[1] + 1], ['append', 0]);
  assert.equal(names().filter((name) => name === 'finish').length, 1);
});

test('영상을 마무리하는 사이 앱을 나가면 돌아온 뒤에 이미지를 그린다', async () => {
  on.finish = () => AppState.__set('background');
  const job = make();
  await until(() => names().at(-1) === 'finish');
  await sleep(250);
  assert.equal(names().at(-1), 'finish');
  AppState.__set('active');
  assert.ok((await job.done).image);
  assert.equal(glStub.used.background, undefined);
});

test('영상을 마무리하는 사이 취소해도 다 쓴 파일이 남지 않는다', async () => {
  let job = null;
  on.finish = () => job.cancel();
  job = make();
  assert.equal(await job.done, null);
  assert.deepEqual(names(), ['mix', 'start', 'append', 'finish', 'cancel']);
  assert.deepEqual(left(), []);
});

test('취소하자마자 앱을 나가도 GL 은 돌아온 뒤에 치운다', async () => {
  let job = null;
  on.append = (i) => { if (i === 9) { job.cancel(); AppState.__set('background'); } };
  job = make();
  await until(() => AppState.currentState === 'background');
  await sleep(250);
  assert.deepEqual(glStub.contexts, { made: 1, gone: 0 });
  AppState.__set('active');
  assert.equal(await job.done, null);
  assert.deepEqual(glStub.contexts, { made: 1, gone: 1 });
});

test('쓰기에 실패하면 한 번은 조용히 다시 하고, 또 실패하면 알리며 파일을 지운다', async () => {
  let broken = 1;
  on.append = (i) => { if (i === 5 && broken-- > 0) throw new Error('encoder'); };
  assert.ok(await make().done);
  assert.equal(names().filter((name) => name === 'start').length, 2);

  log = []; broken = 2;
  await assert.rejects(make().done, /encoder/);
  assert.deepEqual(names(), ['mix', 'start', 'append', 'start', 'append', 'cancel']); // 섞어 둔 소리는 다시 쓴다
  assert.deepEqual(left(), []);
  assert.equal(glStub.contexts.gone, glStub.contexts.made);
});

test('소리를 섞지 못하면 소리 없는 영상을 만들지 않고 알린다. 다시 누르면 만든다', async () => {
  on.mix = () => { throw new Error('sound'); };
  await assert.rejects(make().done, /sound/);
  assert.deepEqual(names(), ['mix', 'cancel']);
  assert.deepEqual(left(), []);
  assert.deepEqual(glStub.contexts, { made: 1, gone: 1 });
  on = {};
  assert.ok(await make().done);
});

test('소리 없는 영상은 같은 이름으로 따로 쓰고, 치울 때 함께 지운다', async () => {
  const { video } = await make().done, silent = await silence(video);
  assert.match(silent, /^file:\/\/\/cache\/recap\/\d+\/silent\/나의 우주\.mp4$/);
  assert.deepEqual(log.at(-1), ['strip', video, silent]);
  assert.ok([video, silent].every((uri) => fs.files.has(uri)));
  clearRecap();
  assert.deepEqual(left(), []);
});
