// 내 우주 영상 화면 — 미리보기에서 보이는 것과 공유·저장되는 것이 같은지, 로그인이 끊기면 닫히는지 살핀다. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { loginBody, mockFetch, reply, sleep } from '../auth/helpers.mjs';
import { native } from '../auth/stubs/expo.mjs';
import * as recapMake from '../auth/stubs/recap-make.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import { shared } from '../auth/stubs/react-native.mjs';

process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';

// 화면을 띄우는 데 필요한 만큼의 DOM. 누르고 읽는 것은 React 의 props 로 한다
const listen = { addEventListener() {}, removeEventListener() {} };
const el = (tag) => ({
  nodeType: 1, tagName: tag.toUpperCase(), nodeName: tag.toUpperCase(), ownerDocument: document, style: {}, ...listen,
  appendChild: (c) => c, removeChild: (c) => c, insertBefore: (c) => c, setAttribute() {}, removeAttribute() {},
});
globalThis.window = globalThis;
globalThis.document = { nodeType: 9, activeElement: null, createElement: el, createElementNS: (_ns, tag) => el(tag), createTextNode: (t) => ({ nodeType: 3, nodeValue: t }), ...listen };
globalThis.HTMLIFrameElement = class {};
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const saves = []; let full = null; // 사진 앱에 넣은 파일 · 이 파일에서 저장 공간이 모자라다
native.BuVideo = { save: async (uri, video) => { if (uri === full) throw new Error('disk'); saves.push([uri, video]); } };

const { createRoot } = await import('react-dom/client');
const { BUProvider, useBU } = await import('../../src/state/store.tsx');
const { BU } = await import('../../src/data/bottles.ts');
const { db } = await import('../../src/data/db.ts');
const { authorizedFetch, clearSession, setSession } = await import('../../src/auth/session.ts');
const { setLang } = await import('../../src/i18n/index.ts');
const { default: RecapScreen } = await import('../../src/screens/RecapScreen.tsx');

const FILMS = { video: 'file:///v.mp4', posters: ['file:///1.png', 'file:///2.png', 'file:///3.png'] };
let root = null, box = null, api = null;
const settle = () => act(async () => { await sleep(15); });
async function mount() {
  const Host = () => { api = useBU(); return api.st.page === 'recap' ? React.createElement(RecapScreen) : null; };
  box = el('div');
  root = createRoot(box);
  await act(async () => { root.render(React.createElement(BUProvider, null, React.createElement(Host))); });
  await settle();
  await act(async () => { api.set({ page: 'recap' }); });
}
function find(match) { // 조건에 맞는 첫 요소의 props
  let hit = null;
  const visit = (f) => { if (!f || hit) return; if (f.memoizedProps && match(f.memoizedProps)) hit = f.memoizedProps; else visit(f.child); visit(f.sibling); };
  visit(box[Object.keys(box).find((k) => k.startsWith('__reactContainer$'))].stateNode.current);
  return hit;
}
const says = (node, text) => (Array.isArray(node) ? node.some((n) => says(n, text)) : node === text || (!!node?.props && says(node.props.children, text)));
const press = async (label) => {
  const hit = find((p) => p.onPress && (p.label === label || (p.accessibilityRole === 'tab' && says(p.children, label))));
  assert.ok(hit && !hit.disabled, `${label} 버튼`);
  await act(async () => { hit.onPress(); });
  await settle();
};
// 별 지도를 n 번째 장까지 넘긴다
const swipe = (n) => act(async () => { const pages = find((p) => p.pagingEnabled); pages.onScroll({ nativeEvent: { contentOffset: { x: n * pages.children[0].props.style.width } } }); });
const preview = async () => { await mount(); await press('영상 만들기'); await act(async () => { recapMake.jobs.at(-1).finish(FILMS); }); };

beforeEach(async () => { setLang('ko'); saves.length = shared.length = 0; full = null; recapMake.__reset(); await clearSession(); secure.__reset(); asyncStore.__reset(); mockFetch(async () => reply(404, {})); });
afterEach(async () => { await act(async () => { root.unmount(); }); BU.resetTasted([]); setLang('en'); });

test('별 지도를 넘기다 영상에 다녀오면 첫 장부터 보이고, 늘 보이는 장을 공유한다', async () => {
  await preview();
  await press('공유하기');
  await press('별 지도');
  await press('공유하기');
  await swipe(2);
  await press('공유하기');
  await press('별 지도'); // 이미 보고 있는 탭을 다시 눌러도 보던 장에 머문다
  await press('공유하기');
  await press('영상');
  await press('별 지도');
  await press('공유하기');
  await swipe(-0.6); await press('공유하기'); // 끝에서 더 당겨도 있는 장만 공유한다
  await swipe(2.6); await press('공유하기');
  assert.deepEqual(shared.map((s) => s.url), [FILMS.video, ...[0, 2, 2, 0, 0, 2].map((i) => FILMS.posters[i])]);
});

test('모두 저장이 도중에 실패하면, 다시 누를 때 남은 장만 넣는다', async () => {
  await preview();
  await press('별 지도');
  full = FILMS.posters[1];
  await press('모두 저장');
  assert.deepEqual(saves, [[FILMS.posters[0], false]]);
  full = null;
  await press('모두 저장');
  assert.deepEqual(saves.map(([uri]) => uri), FILMS.posters);
  assert.equal(find((p) => p.label === '저장됨').disabled, true);
  await press('영상'); // 영상은 따로 저장한다
  await press('저장');
  assert.deepEqual(saves.at(-1), [FILMS.video, true]);
});

test('화면을 열 때와 닫을 때 파일을 지우고, 만들던 중이면 멈춘다', async () => {
  await mount();
  assert.equal(recapMake.cleared.times, 1);
  await press('영상 만들기');
  await act(async () => { api.set({ page: null }); });
  assert.equal(recapMake.cleared.times, 2);
  assert.equal(recapMake.jobs[0].cancelled, true);
});

test('서버가 로그인을 끊으면 영상 화면을 닫는다. 다른 화면은 그대로 둔다', async () => {
  for (const page of ['recap', 'settings']) {
    const { user } = await setSession(loginBody());
    await db.setProfile({ name: 'BottleFriend', joined: 1, sub: user.id });
    let revoked = false;
    mockFetch(async (c) => (c.path === '/v1/auth/me' && !revoked ? reply(200, user) : c.path === '/v1/auth/refresh' ? reply(401, { error: { code: 'invalid_refresh_token' } }) : revoked ? reply(401, { error: { code: 'invalid_access_token' } }) : reply(404, {})));
    await mount();
    assert.equal(api.st.profile?.sub, user.id);
    if (page === 'recap') await press('영상 만들기'); else await act(async () => { api.set({ page }); });
    revoked = true;
    await act(async () => { await authorizedFetch('http://api.test/v1/products/x').catch(() => {}); });
    await settle();
    assert.equal(api.st.profile, null);
    assert.equal(api.st.page, page === 'recap' ? null : page);
    if (page === 'recap') { assert.equal(recapMake.jobs[0].cancelled, true); await act(async () => { root.unmount(); }); }
  }
});
