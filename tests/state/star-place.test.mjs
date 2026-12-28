// 별의 자리 — 상세 화면에서 등록한 술도, 자리가 비어 저장된 예전 기록도 제 계열의 자리에 놓이는지
// 실행: npm run test:state
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { act } from 'react';
import { loginBody, mockFetch, reply } from '../auth/helpers.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';
globalThis.require = createRequire(new URL('../../src/three/places.ts', import.meta.url)); // 지도·지역 데이터
const { mount, press, unmount } = await import('./mount.mjs');
const { default: DetailScreen } = await import('../../src/screens/DetailScreen.tsx?flags=pub0,desc0');
const { setSession } = await import('../../src/auth/session.ts');
const { setLang } = await import('../../src/i18n/index.ts');
const { BU } = await import('../../src/data/bottles.ts');
const { accountId, db } = await import('../../src/data/db.ts');
const { drinkOf } = await import('../../src/data/starter.ts');
const { basicSections } = await import('../../src/data/bottleGuide.ts');
const { toStars } = await import('../../src/recap/stars.ts');
const { flavorPos } = await import('../../src/three/places.ts');

const skies = () => new Map(toStars(BU.tastedList()).map((s) => [s.id, s.sky]));

beforeEach(() => { asyncStore.__reset(); setLang('ko'); mockFetch(async () => reply(404, { error: { code: 'not_found' } })); });
afterEach(() => BU.resetTasted([]));

test('바틀 길잡이에서 연 상세에서 등록하면 별이 제 계열의 자리에 놓인다', async () => {
  const drinks = basicSections({ hidden: new Set(), tasted: [] }).flatMap((s) => s.rows.map((r) => r.drink));
  await setSession(loginBody());
  const store = await mount(DetailScreen);
  try {
    for (const d of drinks) {
      const { id, names, cat, cl, abv, iso } = d;
      await act(async () => { store().set({ page: 'detail', detailId: id, detailBottle: { id, ...names, cat, cl, abv, rg: null, iso }, detailNamed: id }); });
      await press('내 우주에 기록하기');
    }
    const saved = await db.getTasted(accountId(store().st.profile));
    assert.equal(saved.length, drinks.length);
    BU.resetTasted(saved); // 앱을 다시 연 뒤에도
    for (const [id, sky] of skies()) assert.deepEqual(sky, BU.get(id)?.fpos ?? flavorPos(id, drinkOf(id).cl), id);
    assert.deepEqual(saved.filter((r) => r.fpos && !BU.get(r.id)).map((r) => r.id), [], '모르는 자리를 지어내 저장하지 않는다');
  } finally { await unmount(); }
});

test('자리가 [0, 0, 0]으로 저장된 예전 기록도 제 계열의 자리에 놓는다. 서버가 준 자리는 그대로', () => {
  for (const cl of Object.keys(BU.clusters)) assert.deepEqual(flavorPos('x_1', cl, [0, 0, 0]), flavorPos('x_1', cl), cl);
  for (const at of [[0, 3.1, 0.2], [1.8, 0, -2.1], [0, 0, 0.4]]) assert.deepEqual(flavorPos('x_1', 'light', at), at);
});
