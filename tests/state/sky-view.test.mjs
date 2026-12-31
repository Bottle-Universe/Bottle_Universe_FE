// 우주 화면의 3D 뷰 — 앱을 벗어나면 바로 그리기를 멈추고, 돌아오면 잇는다. 엔진이 무엇을 어떻게 그리는지는 sky-engine.test.mjs. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import React, { act, useState } from 'react';
import { AppState } from '../auth/stubs/react-native.mjs';
import * as glStub from '../auth/stubs/expo-gl.mjs';

globalThis.require = createRequire(new URL('../../src/three/places.ts', import.meta.url)); // 앱에서는 Metro 가 읽어 주는 지도 JSON
let clock = 1000, queue = [];
performance.now = () => clock;
globalThis.requestAnimationFrame = (f) => queue.push(f);
globalThis.cancelAnimationFrame = () => { queue = []; };
console.log = () => {}; // 엔진이 남기는 첫 프레임 기록

const { mount, unmount } = await import('./mount.mjs');
const { default: UniverseView } = await import('../../src/three/UniverseView.tsx');

const SKY = { mode: 'space', onBirthEnd() {}, birth: null, names: null, focusId: '', cats: 'sake,whisky,wine,beer', hiddenIds: '', onlyIds: '', autoRotate: true, motion: true, showCatLines: true };
let show;
const Sky = () => { const [visible, set] = useState(true); show = (v) => act(async () => { set(v); }); return React.createElement(UniverseView, { ...SKY, visible }); };
// 화면 주기 몇 번을 넘기는 동안 GL 을 불렀는지 — 앱 상태마다 센다
const drew = () => { glStub.__reset(); for (let i = 0; i < 6; i++) { clock += 40; const q = queue; queue = []; q.forEach((f) => f(clock)); } return Object.keys(glStub.used); };
const app = (...states) => act(async () => { for (const s of states) AppState.__set(s); });
beforeEach(async () => { await mount(Sky); });
afterEach(async () => { await app('active'); await unmount(); queue = []; });

test('앱을 벗어나면 화면이 다시 그려지기를 기다리지 않고 바로 멈춘다. 돌아오면 잇는다', async () => {
  assert.deepEqual(drew(), ['active']);
  await act(async () => { AppState.__set('inactive'); assert.deepEqual(drew(), []); }); // act 안 — 아직 화면이 다시 그려지기 전이다
  await app('background'); assert.deepEqual(drew(), []);
  await app('active'); assert.deepEqual(drew(), ['active']);
});

test('벗어났다 곧바로 돌아와도 멈춘 채로 남지 않는다', async () => {
  await app('inactive', 'active'); assert.deepEqual(drew(), ['active']);
  await app('inactive', 'background', 'active'); assert.deepEqual(drew(), ['active']);
});

test('다른 탭을 보는 동안에는 앱을 다녀와도 그리지 않는다. 우주 탭으로 돌아오면 다시 그린다', async () => {
  await show(false); assert.deepEqual(drew(), []);
  await app('inactive', 'background', 'active'); assert.deepEqual(drew(), []);
  await show(true); assert.deepEqual(drew(), ['active']);
  // 앱 밖에 있는 동안 우주 탭으로 바뀌었으면 돌아온 다음에
  await show(false); await app('background'); await show(true); assert.deepEqual(drew(), []);
  await app('active'); assert.deepEqual(drew(), ['active']);
});
