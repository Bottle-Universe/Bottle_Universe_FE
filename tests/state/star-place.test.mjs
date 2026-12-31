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
const { countryFeatures, flavorPos, inFeature } = await import('../../src/three/places.ts');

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

test('나라 안인지 볼 때 가까운 섬만 따라가도, 해안선을 다 따라간 것과 같다', () => {
  // 홀짝 규칙을 있는 그대로 — 오른쪽으로 그은 선이 해안선을 홀수 번 지나면 안쪽
  const slow = (f, lon, lat) => f.polys.some((rings) => rings.flatMap((r) => r.map((p, i) => [p, r.at(i - 1)]))
    .filter(([a, b]) => (a[1] > lat) !== (b[1] > lat) && lon < ((b[0] - a[0]) * (lat - a[1])) / (b[1] - a[1]) + a[0]).length % 2);
  let seed = 7, inside = 0, n = 0;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const f of countryFeatures()) {
    const [lon, lat] = f.polys.at(-1)[0][0], spots = [[lon, lat], [f.cLon, f.cLat]]; // 마지막 섬의 꼭짓점과 한가운데
    for (const rings of f.polys.slice(0, 4)) for (let i = 0; i < 4; i++) { // 섬마다 둘레의 네모 안팎
      const xs = rings[0].map((p) => p[0]), ys = rings[0].map((p) => p[1]), [w, e, s, u] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      spots.push([w + (random() * 1.4 - 0.2) * (e - w), s + (random() * 1.4 - 0.2) * (u - s)]);
    }
    for (const at of spots) { const yes = inFeature(f, ...at); assert.equal(yes, slow(f, ...at), `${f.name} ${at}`); n++; inside += yes; }
  }
  assert.ok(inside > 300 && n - inside > 300, `안 ${inside} / ${n}`);
});
