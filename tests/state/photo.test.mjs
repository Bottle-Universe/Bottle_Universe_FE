// 술 사진 칸 — 흰 배경의 사진과 배경을 없앤 사진이 같은 바탕에 놓이는지, 어느 칸이든 흐려지지 않을 크기로 푸는지. 실행: npm run test:state
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { Animated, Platform } from '../auth/stubs/react-native.mjs';

const { allProps, findProps, mount, unmount } = await import('./mount.mjs');
const { default: BottleDisplay, BottleThumb } = await import('../../src/components/BottleDisplay.tsx');
const { BU } = await import('../../src/data/bottles.ts');
const { C } = await import('../../src/theme/tokens.ts');

const CUTOUT = 'https://x/products/cutout/a.webp', FLAT = 'https://x/products/b.jpg';
const thumb = (uri, height = 121) => mount(() => React.createElement(BottleThumb, { cat: 'whisky', uri, name: '술', height }));
const isPhoto = (p) => !!p.source && !!p.contentFit, isMat = (p) => p.style?.backgroundColor === C.mat;
const layers = () => allProps((p) => isPhoto(p) || isMat(p)).map((p) => (isPhoto(p) ? '사진' : '덮개'));
const box = () => findProps((p) => p.style?.overflow === 'hidden').style.backgroundColor;
afterEach(async () => { await unmount(); Platform.OS = 'android'; });

test('사진의 배경이 있든 없든 흰 종이에 놓고, 종이와 사진을 함께 덮어 같은 색으로 맞춘다. 사진이 없는 술의 병 그림도 그 바탕이다', async () => {
  for (const [uri, drawn, behind] of [[CUTOUT, ['사진', '덮개'], 'transparent'], [FLAT, ['사진', '덮개'], '#fff'], [null, ['덮개'], undefined]]) {
    await thumb(uri);
    assert.deepEqual([box(), layers()], ['#fff', drawn], String(uri));
    assert.equal(allProps((p) => p.style?.opacity && 'backgroundColor' in p.style)[0]?.style.backgroundColor, behind, '흰 배경의 사진은 밑의 병 그림을 가린다');
    await unmount();
  }
});

test('상세의 큰 사진도 같은 바탕이다. 아직 가려 둔 술만 밤하늘에 둔다', async () => {
  const bottle = BU.resolve('whisky_0396') ?? BU.list[0], open = (masked) => mount(() => React.createElement(BottleDisplay, { bottle, uri: FLAT, masked }));
  await open(false);
  assert.deepEqual([box(), layers()], ['#fff', ['사진', '덮개']]);
  await unmount();
  await open(true);
  assert.deepEqual([box(), layers()], [C.night, []]);
});

test('받지 못한 사진은 거두고 병 그림을 남긴다', async () => {
  await thumb(FLAT);
  await act(async () => { findProps(isPhoto).onError(); });
  assert.deepEqual([box(), layers()], ['#fff', ['덮개']]);
});

test('사진은 처음 풀렸을 때 한 번만 떠오른다. 배치가 움직이는 동안 같은 사진이 거듭 불려 와도, 이미 본 사진을 다시 놓아도 새로 움직이지 않는다', async () => {
  const uri = 'https://x/products/once.jpg', timing = Animated.timing, moved = [];
  const opacity = () => allProps((p) => p.style?.opacity && 'backgroundColor' in p.style)[0].style.opacity._v;
  Animated.timing = (v, to) => { moved.push(to.toValue); return timing(v, to); };
  try {
    await thumb(uri);
    assert.equal(opacity(), 0, '다 풀리기 전에는 보이지 않는다');
    for (let i = 0; i < 5; i++) await act(async () => { findProps(isPhoto).onLoad({}); });
    assert.deepEqual(moved, [1]);
    await unmount();
    await thumb(uri);
    assert.equal(opacity(), 1, '이미 본 사진은 바로 보인다');
    await act(async () => { findProps(isPhoto).onLoad({}); });
    assert.deepEqual(moved, [1]);
  } finally { Animated.timing = timing; }
});

test('iOS 에서는 어느 칸이든 같은 높이로 풀어 칸에 맞춰 줄인다 — 작은 칸에서 먼저 푼 사진이 큰 칸에서 흐려지지 않게. 더 큰 칸은 원본을 푼다', async () => {
  const at = async (height) => {
    await thumb(FLAT, height);
    const { style, cachePolicy, enforceEarlyResizing } = findProps(isPhoto), pct = (v) => Number(v.replace('%', '')) / 100, [{ scale }] = style.transform;
    await unmount();
    assert.ok(Math.abs(pct(style.width) * scale - 1) < 1e-9 && Math.abs(pct(style.height) * scale - 1) < 1e-9, '줄이면 칸을 꼭 채운다');
    assert.ok(Math.abs(pct(style.top) * 2 + pct(style.height) - 1) < 1e-9 && style.left === style.top, '가운데에 놓인다');
    return [Math.round(height * pct(style.height)), cachePolicy, enforceEarlyResizing];
  };
  Platform.OS = 'ios';
  for (const h of [34, 43.4, 86, 116, 121, 148, 160]) assert.deepEqual(await at(h), [160, 'memory-disk', true], `높이 ${h}`);
  assert.deepEqual(await at(200), [200, 'disk', false]);
  Platform.OS = 'android';
  assert.deepEqual(await at(43), [43, 'memory-disk', true], 'Android 는 칸마다 따로 풀어 섞이지 않는다');
});
