// 내 우주 영상 화면 — 미리보기에서 보이는 것과 공유·저장되는 것이 같은지, 로그인이 끊기면 닫히는지 살핀다. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { loginBody, mockFetch, reply, sleep } from '../auth/helpers.mjs';
import { native } from '../auth/stubs/expo.mjs';
import * as recapMake from '../auth/stubs/recap-make.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import { player } from '../auth/stubs/expo-video.mjs';
import { Alert, Animated, shared } from '../auth/stubs/react-native.mjs';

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
const { Leaving } = await import('../../src/components/Motion.tsx');

const FILMS = { video: 'file:///v.mp4', image: 'file:///i.png' }, SILENT = 'file:///silent/v.mp4';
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
  const hit = find((p) => p.onPress && (p.label === label || p.accessibilityLabel === label || (p.accessibilityRole === 'tab' && says(p.children, label))));
  assert.ok(hit && !hit.disabled, `${label} 버튼`);
  await act(async () => { hit.onPress(); });
  await settle();
};
const preview = async (made = FILMS) => { await mount(); await press('영상 만들기'); await act(async () => { recapMake.jobs.at(-1).finish(made); }); };

beforeEach(async () => { setLang('ko'); saves.length = shared.length = 0; full = null; recapMake.__reset(); await clearSession(); secure.__reset(); asyncStore.__reset(); mockFetch(async () => reply(404, {})); });
afterEach(async () => { await act(async () => { root.unmount(); }); BU.resetTasted([]); setLang('en'); });

test('영상과 이미지를 오가도 늘 보이는 것을 공유한다', async () => {
  await preview();
  for (const tab of [null, '이미지', '이미지', '영상', '이미지']) { if (tab) await press(tab); await press('공유하기'); }
  assert.deepEqual(shared.map((s) => s.url), [FILMS.video, FILMS.image, FILMS.image, FILMS.video, FILMS.image]);
});

test('영상과 이미지는 따로 저장하고, 실패하면 다시 누를 수 있다', async () => {
  await preview();
  await press('이미지');
  full = FILMS.image;
  await press('저장');
  assert.deepEqual(saves, []);
  full = null;
  await press('저장');
  assert.deepEqual(saves, [[FILMS.image, false]]);
  assert.equal(find((p) => p.label === '저장됨').disabled, true);
  await press('영상');
  await press('저장');
  assert.deepEqual(saves.at(-1), [FILMS.video, true]);
});

test('이름을 숨겨 이미지가 없으면 탭 없이 영상만 보여 준다', async () => {
  await preview({ video: FILMS.video, image: null });
  assert.equal(find((p) => p.accessibilityRole === 'tablist'), null);
  await press('공유하기');
  assert.deepEqual(shared.map((s) => s.url), [FILMS.video]);
});

test('미리보기는 소리를 켠 채로 시작하고, 이미지를 보는 동안에는 소리 버튼이 없다', async () => {
  await preview();
  assert.equal(player.muted, false);
  await press('소리 끄기');
  assert.equal(player.muted, true);
  await press('이미지');
  assert.equal(find((p) => /^소리/.test(p.accessibilityLabel)), null);
  await press('영상');
  assert.equal(player.muted, true);
  await press('소리 켜기');
  assert.equal(player.muted, false);
});

test('소리를 끄면 소리 없는 영상을 저장하고 공유한다. 다시 켜면 소리 있는 영상이다', async () => {
  await preview();
  await press('소리 끄기');
  await press('저장');
  await press('공유하기');
  assert.deepEqual([saves, shared.map((s) => s.url), recapMake.silenced.times], [[[SILENT, true]], [SILENT], 1]); // 한 번 만든 것을 다시 쓴다
  assert.ok(find((p) => p.label === '저장됨'));
  await press('소리 켜기');
  await press('저장'); // 소리 있는 영상은 아직 저장하지 않았다
  await press('공유하기');
  assert.deepEqual([saves.at(-1), shared.at(-1).url], [[FILMS.video, true], FILMS.video]);
  await press('소리 끄기');
  assert.ok(find((p) => p.label === '저장됨'));
  await press('이미지'); // 이미지는 소리와 상관없다
  await press('저장');
  await press('공유하기');
  assert.deepEqual([saves.at(-1), shared.at(-1).url, recapMake.silenced.times], [[FILMS.image, false], FILMS.image, 1]);
});

test('소리 없는 영상을 만들지 못하면 소리 있는 영상을 대신 내보내지 않고 알린다', async (t) => {
  const alerts = [], alert = Alert.alert;
  Alert.alert = (title) => alerts.push(title);
  t.after(() => { Alert.alert = alert; });
  await preview();
  await press('소리 끄기');
  recapMake.silenced.broken = true;
  await press('저장');
  await press('공유하기');
  assert.deepEqual([alerts, saves, shared], [['저장하지 못했어요', '공유하지 못했어요'], [], []]);
  recapMake.silenced.broken = false;
  await press('공유하기');
  await press('저장');
  assert.deepEqual([shared.map((s) => s.url), saves], [[SILENT], [[SILENT, true]]]);
});

test('소리를 끈 뒤 다시 만들면, 새 영상은 소리를 켠 채로 시작한다', async () => {
  await preview();
  await press('소리 끄기');
  await press('바꾸기');
  await press('영상 만들기');
  await act(async () => { recapMake.jobs.at(-1).finish({ ...FILMS, video: 'file:///v2.mp4' }); });
  assert.equal(player.muted, false);
  assert.ok(find((p) => p.accessibilityLabel === '소리 끄기'));
});

test('이미지를 보는 동안에는 그 뒤의 영상을 누르거나 읽을 수 없다', async () => {
  await preview();
  const behind = () => find((p) => p.children?.props?.uri === FILMS.video);
  const state = () => [behind().pointerEvents, behind().accessibilityElementsHidden, behind().importantForAccessibility];
  assert.deepEqual(state(), ['auto', false, 'auto']);
  await press('이미지');
  assert.deepEqual(state(), ['none', true, 'no-hide-descendants']);
  await press('영상');
  assert.deepEqual(state(), ['auto', false, 'auto']);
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

test('미리보기는 다 떠오른 뒤에 재생하고, 닫거나 바꾸기를 누른 순간 멈춘다 — 화면이 물러나는 동안 소리가 남지 않게', async (t) => {
  let playing = null, turn;
  const real = { play: player.play, pause: player.pause }, timing = Animated.timing;
  t.after(() => { Object.assign(player, real); Animated.timing = timing; });
  Object.assign(player, { play: () => { playing = true; }, pause: () => { playing = false; } });
  const Host = () => { const [leaving, set] = React.useState(false); turn = set; api = useBU(); return React.createElement(Leaving.Provider, { value: leaving }, React.createElement(RecapScreen)); };
  box = el('div'); root = createRoot(box);
  await act(async () => { root.render(React.createElement(BUProvider, null, React.createElement(Host))); });
  await settle();
  await press('영상 만들기'); await act(async () => { recapMake.jobs.at(-1).finish(FILMS); });
  assert.equal(playing, false);
  await act(async () => { await sleep(480); });
  await press('재생'); // 테스트에서는 동작 줄이기가 켜져 있어 멈춘 채로 시작한다
  assert.equal(playing, true);
  await act(async () => { turn(true); });
  assert.equal(playing, false, '화면을 닫았다');
  await act(async () => { turn(false); });
  assert.equal(playing, true);
  Animated.timing = () => ({ start() {}, stop() {} }); // 물러나는 움직임을 붙들어 둔다
  await press('바꾸기');
  assert.equal(playing, false, '바꾸기를 눌렀다');
});
