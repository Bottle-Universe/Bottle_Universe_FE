// '영상으로 공유'가 있는 기기의 바틀 길잡이 — 전환 버튼 위에 단추와 조작 안내가 쌓인 만큼 올라앉는지. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import { native } from '../auth/stubs/expo.mjs';

native.BuVideo = {}; // 앱 코드를 읽기 전에 넣어 둔다

const { button, findProps, mount, text, unmount } = await import('./mount.mjs');
const { default: UniverseScreen } = await import('../../src/screens/UniverseScreen.tsx?flags=pub0,desc0');
const { HINT_STARS, LABEL } = await import('../../src/components/buddy/spots.ts');
const { BU } = await import('../../src/data/bottles.ts');
const { setLang } = await import('../../src/i18n/index.ts');

const H = 844, BOTTOM = 14; // 테스트 화면의 높이와 아래 여백
const SWITCH = 82 + 52, GAP = 12, SHARE = 36, HINT = 26; // 전환 버튼의 위 끝까지, 그 위에 쌓이는 것의 간격과 높이(UniverseScreen)
const stars = (n) => Array.from({ length: n }, (_, i) => ({ id: `whisky_t${i}`, iso: '826', cat: 'whisky', cl: 'light', abv: 40, n: `Whisky ${i}`, at: i + 1 }));

beforeEach(() => { setLang('ko'); asyncStore.__reset(); });
afterEach(async () => { await unmount(); BU.resetTasted([]); setLang('en'); });

test('단추와 안내 글 바로 위에 올라앉고, 안내를 거두면 그만큼 내려온다', async () => {
  const get = await mount(UniverseScreen), tops = [];
  for (const n of [1, HINT_STARS - 1, HINT_STARS, 40]) {
    await act(async () => { BU.resetTasted(stars(n)); get().set((s) => ({ introOn: false, dataVersion: s.dataVersion + 1 })); });
    const hint = n < HINT_STARS, at = `별 ${n}개`;
    assert.ok(button('영상으로 공유'), `${at} 단추`);
    assert.equal(/라벨만 찍으면|드래그해 회전/.test(text()), hint, `${at} 안내 글`);
    const { top } = findProps((p) => p.style?.width === 180 && p.style.top !== undefined).style; // 발밑의 이름
    const room = H - BOTTOM - SWITCH - GAP - SHARE - (hint ? GAP + HINT : 0) - (top + LABEL);
    assert.ok(room >= 8 && room <= 20, `${at} 바로 위 ${room}`);
    tops.push(top);
  }
  assert.ok(tops[0] === tops[1] && tops[1] < tops[2] && tops[2] === tops[3], `${tops}`);
});

test('별이 없는 하늘에는 단추가 없고, 길잡이는 한가운데에 그대로 있다', async () => {
  const get = await mount(UniverseScreen);
  await act(async () => { get().set({ introOn: false }); });
  assert.equal(button('영상으로 공유'), null);
  assert.ok(button('바틀 길잡이'));
});
