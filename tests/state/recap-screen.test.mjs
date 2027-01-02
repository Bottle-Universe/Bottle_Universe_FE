// 내 우주 영상 화면 — 주인공 고르기, 다 만든 영상과 장면마다의 이미지 보기, 보이는 것과 공유·저장되는 것이 같은지, 로그인이 끊기면 닫히는지 살핀다. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { loginBody, mockFetch, reply, sleep } from '../auth/helpers.mjs';
import { native } from '../auth/stubs/expo.mjs';
import * as recapMake from '../auth/stubs/recap-make.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import { players } from '../auth/stubs/expo-video.mjs';
import { AccessibilityInfo, Alert, Animated, AppState, Linking, Platform, Share, shared } from '../auth/stubs/react-native.mjs';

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

const saves = []; let refuse = null; // 사진 앱에 넣은 파일 · 넣지 못할 때의 오류
native.BuVideo = { save: async (uri) => { if (refuse) throw refuse; saves.push(uri); } };

const { createRoot } = await import('react-dom/client');
const { BUProvider, useBU } = await import('../../src/state/store.tsx');
const { BU } = await import('../../src/data/bottles.ts');
const { db } = await import('../../src/data/db.ts');
const { authorizedFetch, clearSession, setSession } = await import('../../src/auth/session.ts');
const { setLang } = await import('../../src/i18n/index.ts');
const { default: RecapScreen } = await import('../../src/screens/RecapScreen.tsx');
const { Leaving } = await import('../../src/components/Motion.tsx');

const RECORDS = Array.from({ length: 8 }, (_, i) => ({ id: `r${i}`, n: `술 ${i}`, nk: null, ne: null, cat: 'beer', cl: 'lager', iso: null, abv: null, at: new Date(2026, i, 1).getTime() })); // r7 이 가장 최근
const TITLES = { days: '내 우주의 첫 별', sky: '내 별자리', heroes: '내 우주의 주인공들', card: '내 우주 카드' }, IDS = Object.keys(TITLES);
const FILM = 'file:///film.mp4', QUIET = 'file:///silent/film.mp4', pic = (id) => `file:///${id}.jpg`;
const recap = (round = '') => ({ film: `file:///${round}film.mp4`, long: 24, stills: IDS.map((id, i) => ({ id, title: TITLES[id], uri: `file:///${round}${id}.jpg`, from: i * 6 })) }); // 한 장면은 6초

let root = null, box = null, api = null;
const settle = () => act(async () => { await sleep(15); });
async function mount(records = RECORDS, likes = {}) {
  const Host = () => { api = useBU(); return api.st.page === 'recap' ? React.createElement(RecapScreen) : null; };
  box = el('div');
  root = createRoot(box);
  await act(async () => { root.render(React.createElement(BUProvider, null, React.createElement(Host))); });
  await settle();
  await act(async () => { BU.resetTasted(records); api.set((s) => ({ page: 'recap', likes, dataVersion: s.dataVersion + 1 })); });
}
const tree = () => box[Object.keys(box).find((k) => k.startsWith('__reactContainer$'))].stateNode.current;
const walk = (f, see) => { for (let x = f?.child; x; x = x.sibling) { if (x.memoizedProps) see(x); walk(x, see); } };
const all = (match, from) => { // 맨 위 화면에서 조건에 맞는 요소들의 props. 뒤에 가려진 화면은 읽히지도 눌리지도 않는다
  let top = tree(); if (!from) walk(top, (f) => { if (f.memoizedProps.accessibilityViewIsModal) top = f; });
  const hits = []; walk(from ?? top, (f) => { if (match(f.memoizedProps)) hits.push(f.memoizedProps); }); return hits;
};
const find = (match) => all(match)[0] ?? null;
const says = (node, text) => (Array.isArray(node) ? node.some((n) => says(n, text)) : node === text || (!!node?.props && says(node.props.children, text)));
const shows = (text) => !!find((p) => says(p.children, text));
const button = (label) => find((p) => p.onPress && (p.label === label || p.accessibilityLabel === label));
const press = async (label) => {
  const hit = button(label);
  assert.ok(hit && !hit.disabled, `${label} 버튼`);
  await act(async () => { hit.onPress(); });
  await settle();
};
const job = () => recapMake.jobs.at(-1);
const finish = async (made = recap()) => { await act(async () => { job().end(made); }); await settle(); };
const watch = async () => { await mount(); await press('영상 만들기'); await finish(); await act(async () => { await sleep(480); }); }; // 다 떠오른 뒤에 재생한다
const at = () => find((q) => / \/ \d+$/.test(q.accessibilityLabel ?? ''))?.accessibilityLabel ?? null; // 지금 보는 이미지
const film = () => [...players.values()][0], picture = () => find((p) => p.cachePolicy)?.source ?? null; // 재생하는 영상 · 영상 대신 보이는 이미지
const tabs = () => Object.fromEntries(all((p) => p.accessibilityRole === 'tab').map((p) => [p.accessibilityLabel, p.accessibilityState.selected]));
const hidden = (label) => { let out = null; const look = (f, off) => { for (let x = f?.child; x; x = x.sibling) { const p = x.memoizedProps, now = off || p?.accessibilityElementsHidden === true; if (p?.onPress && p.accessibilityLabel === label) out ??= now; look(x, now); } }; look(tree(), false); return out; }; // 치워 두어 읽히지도 눌리지도 않는지
const playing = () => [...players].flatMap(([uri, p]) => (p.playing ? [uri] : []));
const flows = async (t) => { await act(async () => { film().tick(t); }); }, ends = async () => { await act(async () => { film().end(); }); await settle(); };
const swipe = async (dx, dy = 0) => { const area = find((p) => p.onPanResponderRelease); assert.ok(area.onMoveShouldSetPanResponder(null, { dx, dy })); await act(async () => { area.onPanResponderRelease(null, { dx, dy }); }); await settle(); };
const urls = () => shared.map((s) => s.url);
const heard = (t) => { const alerts = [], alert = Alert.alert; Alert.alert = (title, _body, buttons) => alerts.push(buttons ? { title, buttons } : title); t.after(() => { Alert.alert = alert; }); return alerts; };

beforeEach(async () => { Platform.OS = 'ios'; setLang('ko'); AccessibilityInfo.__set(false); AppState.__set('active'); saves.length = shared.length = 0; refuse = null; players.clear(); recapMake.__reset(); await clearSession(); secure.__reset(); asyncStore.__reset(); mockFetch(async () => reply(404, {})); });
afterEach(async () => { await act(async () => { root.unmount(); }); BU.resetTasted([]); setLang('en'); });

// ── 만들기 전 ──
test('주인공은 좋아요한 술이 최근 것부터이고, 모자라면 최근에 기록한 술로 채운다', async () => {
  await mount(RECORDS, { r1: 1, r4: 1 });
  assert.equal(find((p) => p.accessibilityLabel === '내 우주의 주인공들').accessibilityValue.text, '술 4, 술 1, 술 7, 술 6, 술 5');
  await press('영상 만들기');
  assert.deepEqual(job().options.heroes, ['r4', 'r1', 'r7', 'r6', 'r5']);
  assert.equal(job().options.records.length, 8);
});

test('주인공을 직접 고르면 고른 차례대로 만들고, 다섯까지만 고를 수 있다', async () => {
  await mount();
  await press('바꾸기');
  assert.ok(shows('주인공 고르기') && shows('5 / 5'));
  assert.equal(button('술 0').disabled, true); // 다 찼다
  for (const name of ['술 7', '술 5', '술 3']) await press(name);
  assert.ok(shows('2 / 5'));
  await press('술 0');
  assert.deepEqual(all((p) => p.accessibilityRole === 'checkbox' && p.accessibilityState?.checked).map((p) => p.accessibilityLabel).filter((x, i, l) => l.indexOf(x) === i).sort(), ['술 0', '술 4', '술 6']);
  await press('← 뒤로');
  await press('영상 만들기');
  assert.deepEqual(job().options.heroes, ['r6', 'r4', 'r0']);
});

test('주인공을 모두 빼면 알아서 고르던 것으로 돌아간다', async () => {
  await mount();
  await press('바꾸기');
  for (const i of [7, 6, 5, 4, 3]) await press(`술 ${i}`);
  await press('← 뒤로');
  await press('영상 만들기');
  assert.deepEqual(job().options.heroes, ['r7', 'r6', 'r5', 'r4', 'r3']);
});

test('이름을 숨기는 스위치는 없다. 술이 셋보다 적으면 주인공을 고르지 않는다', async () => {
  await mount(RECORDS.slice(0, 2));
  assert.equal(find((p) => p.accessibilityRole === 'switch' || p.onValueChange), null);
  assert.deepEqual([button('바꾸기'), shows('내 우주의 주인공들')], [null, false]);
  await press('영상 만들기');
  assert.deepEqual(job().options.heroes, ['r1', 'r0']);
});

test('제목에는 닉네임만 쓴다. 이메일이나 소셜 계정의 이름은 넣지 않는다', async () => {
  for (const [nickname, want] of [[' 별이 ', '별이'], [undefined, null], ['', null]]) {
    const body = loginBody();
    await setSession({ ...body, user: { ...body.user, nickname, name: 'Real Name', email: 'a@b.test' } });
    await mount(); await press('영상 만들기');
    assert.equal(job().options.nickname, want);
    await act(async () => { root.unmount(); });
  }
  await mount(); // 아래의 정리가 치울 화면
});

// ── 만드는 동안 ──
test('고르는 동안 사진을 미리 챙기고, 주인공을 바꾸면 그것도 챙긴다', async () => {
  await mount();
  assert.deepEqual(recapMake.prepared.at(-1).heroes, ['r7', 'r6', 'r5', 'r4', 'r3']);
  await press('바꾸기'); await press('술 7'); await press('술 1'); await press('← 뒤로');
  assert.deepEqual(recapMake.prepared.at(-1).heroes, ['r6', 'r5', 'r4', 'r3', 'r1']);
  assert.equal(recapMake.prepared.at(-1).records.length, 8);
});

test('다 만들 때까지는 만드는 화면이다. 다 되면 영상을 처음부터 보여 준다', async () => {
  await mount(); await press('영상 만들기');
  const making = () => !!find((p) => p.accessibilityRole === 'progressbar') && !button('공유하기');
  assert.ok(making() && shows('0%'));
  await act(async () => { job().progress(0.429); });
  assert.ok(making() && shows('42%'));
  await finish();
  await act(async () => { await sleep(480); });
  assert.deepEqual([making(), !!button('공유하기'), playing(), tabs()], [false, true, [FILM], { 영상: true, 이미지: false }]);
});

test('만드는 동안 길잡이가 가로 막대 위를 뛰어 만든 만큼 나아간다. 그만두면 쉬는 자세로 돌아간다', async () => {
  const { pose } = await import('../../src/components/buddy/motion.ts'), arms = () => [pose.left._v, pose.right._v, pose.hop._v];
  await mount(); await press('영상 만들기');
  const bar = find((p) => p.accessibilityRole === 'progressbar'), guide = find((p) => p.path && p.go);
  assert.deepEqual([guide.path.at, guide.path.x], [[0, 1], [0, bar.style.width]]); // 막대의 처음에서 끝까지
  assert.deepEqual(arms(), [4, 4, 0]); // 두 팔을 번갈아 들기 시작한다
  await press('취소'); await act(async () => { await sleep(300); });
  assert.deepEqual(arms(), [6, 6, 0]);
});

test('만들지 못하면 알리고, 다시 누르면 처음부터 만든다', async () => {
  await mount(); await press('영상 만들기');
  await act(async () => { job().progress(0.7); job().fail(new Error('encoder')); }); await settle();
  assert.ok(shows('영상을 만들지 못했어요') && !button('공유하기'));
  await press('다시 시도');
  assert.ok(shows('0%') && recapMake.jobs.length === 2);
  await finish();
  assert.ok(button('공유하기'));
});

test('취소하면 고르던 화면으로 돌아가고, 늦게 온 결과는 버린다', async () => {
  await mount(); await press('영상 만들기');
  const old = job();
  await press('취소');
  assert.equal(old.cancelled, true);
  await act(async () => { old.progress(0.5); old.end(recap()); }); await settle();
  assert.ok(button('영상 만들기') && !button('공유하기'));
  await press('영상 만들기');
  assert.ok(shows('0%') && recapMake.jobs.length === 2);
});

test('만들어 둔 영상이 그새 지워졌으면 빈 화면을 보여 주지 않고 다시 만든다', async () => {
  await watch(); await swipe(12, 140);
  await press('영상 보기');
  assert.deepEqual([recapMake.jobs.length, !!button('공유하기')], [1, true], '그대로 있으면 바로 보여 준다');
  await swipe(12, 140); recapMake.lost.add(FILM);
  await press('영상 보기');
  assert.ok(recapMake.jobs.length === 2 && shows('0%') && !button('공유하기'));
  await finish(recap('again-'));
  assert.ok(button('공유하기'));
});

test('만드는 화면과 주인공을 고르는 화면이 떠 있는 동안 VoiceOver 는 뒤의 시트를 읽지 않는다', async () => { // iOS 는 표시한 겹의 형제만 가린다. 그래서 시트와 나란히 놓인 겹에 있어야 한다
  const beside = () => { const at = []; walk(tree(), (f) => { if (f.memoizedProps.accessibilityViewIsModal) at.push(f); }); let near = false; walk(at[0]?.return.return.return, (f) => { near ||= f.memoizedProps.label === '영상 만들기'; }); return [at.length, near]; };
  await mount();
  assert.deepEqual(beside(), [0, false]);
  await press('바꾸기'); assert.deepEqual(beside(), [1, true]);
  await press('← 뒤로'); await press('영상 만들기'); assert.deepEqual(beside(), [1, true]);
  await press('취소'); assert.equal(beside()[0], 0);
});

// ── 영상 보기 ──
test('한 편을 끝까지 이어서 되풀이해 보여 준다', async () => {
  await watch();
  assert.deepEqual([playing(), film().loop], [[FILM], true]);
  await flows(23.9); await ends();
  assert.deepEqual([playing(), film().currentTime, button('재생')], [[FILM], 0, null]);
});

test('아래에는 유리 버튼만 떠 있고, 영상도 이미지도 맨 끝이 그 뒤로 이어진다. 재생 줄은 맨 위에 있다', async () => {
  await watch();
  const mirror = () => find((p) => Array.isArray(p.style?.transform) && p.style.transform.some((m) => m.scaleY <= -1)), seen = (match) => [all(match).length, new Set(all(match).map((p) => p.player ?? p.source)).size];
  assert.ok(mirror() && mirror().accessibilityElementsHidden && mirror().pointerEvents === 'none');
  assert.deepEqual([all((p) => p.intensity && p.tint).length, all((p) => p.Icon && p.onPress).map((p) => p.label)], [2, ['영상 저장', '공유하기']]); // 유리는 버튼에만 있다. 따로 나뉜 자리를 두지 않는다
  assert.ok(find((p) => p.style?.height === 2.5 && p.style.top < 10));
  assert.deepEqual(seen((p) => p.player), [2, 1]); // 위와 아래가 같은 영상이라 함께 흐르고 멈춘다
  await press('이미지');
  assert.equal(seen((p) => p.cachePolicy)[1], 1); assert.ok(seen((p) => p.cachePolicy)[0] >= 2);
});

test('누르면 멈추고, 다시 누르면 멈췄던 데서 이어진다', async () => {
  await watch(); await flows(8);
  await press('일시정지');
  assert.deepEqual([playing(), !!button('재생'), button('일시정지')], [[], true, null]);
  await press('재생');
  assert.deepEqual([playing(), film().currentTime, button('재생')], [[FILM], 8, null]);
});

test('아래로 쓸면 닫힌다. 손가락이 살짝 밀린 것은 누른 것으로 보고, 영상은 옆으로 쓸어도 그대로 이어진다', async () => {
  await watch(); await flows(8);
  const area = find((p) => p.onPanResponderRelease);
  assert.ok(![[8, 3], [-10, 0], [0, -60]].some(([dx, dy]) => area.onMoveShouldSetPanResponder(null, { dx, dy })));
  await swipe(-80, 10); await swipe(90, 60);
  assert.deepEqual([film().currentTime, playing(), picture()], [8, [FILM], null]);
  await swipe(12, 140);
  assert.ok(button('영상 보기') && !button('공유하기'));
});

test('앱을 나가면 멈추고, 돌아오면 이어서 본다', async () => {
  await watch();
  await act(async () => { AppState.__set('inactive'); });
  assert.deepEqual(playing(), []);
  await act(async () => { AppState.__set('active'); });
  assert.deepEqual(playing(), [FILM]);
});

test('동작 줄이기를 켜 두었으면 저절로 재생하지 않고, 누르면 재생한다', async () => {
  AccessibilityInfo.__set(true);
  await watch();
  assert.deepEqual([playing(), !!button('재생')], [[], true]);
  await press('이미지'); await press('영상'); // 이미지를 보고 돌아와도 마찬가지다
  assert.deepEqual([playing(), !!button('재생')], [[], true]);
  await press('재생');
  assert.deepEqual(playing(), [FILM]);
});

// ── 이미지 보기 ──
test('이미지로 바꾸면 보던 장면의 이미지가 나오고 영상은 멈춘다. 돌아오면 멈췄던 데서 이어진다', async () => {
  for (const [t, id, n] of [[0, 'days', 1], [5.9, 'days', 1], [6, 'sky', 2], [17.9, 'heroes', 3], [23.9, 'card', 4]]) {
    await watch(); await flows(t);
    assert.deepEqual([picture(), at(), tabs()], [null, null, { 영상: true, 이미지: false }]);
    await press('이미지');
    assert.deepEqual([picture(), at(), playing(), tabs()], [pic(id), `${TITLES[id]}, ${n} / 4`, [], { 영상: false, 이미지: true }], `${t}초`);
    await press('영상');
    assert.deepEqual([picture(), film().currentTime, playing(), tabs()], [null, t, [FILM], { 영상: true, 이미지: false }]);
    await act(async () => { root.unmount(); }); recapMake.__reset(); players.clear();
  }
  await mount(); // 아래의 정리가 치울 화면
});

test('이미지는 누르거나 쓸어 넘긴다. 끝에서 처음으로 이어지고, 영상은 보던 자리에 그대로 있다', async () => {
  await watch(); await flows(8); await press('이미지');
  await press('다음 이미지'); assert.deepEqual([picture(), at()], [pic('heroes'), '내 우주의 주인공들, 3 / 4']);
  await press('다음 이미지'); await press('다음 이미지'); assert.equal(picture(), pic('days'));
  await press('이전 이미지'); assert.equal(picture(), pic('card'));
  await swipe(80, -20); assert.equal(picture(), pic('heroes'));
  await swipe(-80, 10); assert.equal(picture(), pic('card'));
  await swipe(-20); assert.equal(picture(), pic('card')); // 넘기다 만 것
  assert.deepEqual([film().currentTime, playing()], [8, []]);
  await press('영상');
  assert.deepEqual([film().currentTime, playing()], [8, [FILM]]);
  await press('이미지'); await swipe(10, 140);
  assert.ok(button('영상 보기') && !button('공유하기'));
});

test('멈춰 둔 채로 이미지를 보고 돌아오면 그대로 멈춰 있다', async () => {
  await watch(); await press('일시정지'); await press('이미지');
  assert.equal(button('재생'), null); // 이미지 위에는 재생 버튼이 없다
  await press('영상');
  assert.deepEqual([playing(), !!button('재생')], [[], true]);
});

// ── 저장하고 공유하기 ──
test('영상을 보고 있으면 영상을, 이미지를 보고 있으면 그 이미지를 저장하고 공유한다', async () => {
  await watch();
  await press('공유하기'); await press('영상 저장');
  assert.deepEqual([urls(), saves, button('저장됨').disabled], [[FILM], [FILM], true]);
  await press('이미지');
  for (const id of ['days', 'sky', 'heroes']) { await press('공유하기'); await press('이미지 저장'); assert.equal(button('저장됨').disabled, true); await press('다음 이미지'); }
  assert.deepEqual([urls().slice(1), saves.slice(1)], [['days', 'sky', 'heroes'].map(pic), ['days', 'sky', 'heroes'].map(pic)]);
  assert.ok(button('이미지 저장')); // 아직 저장하지 않은 이미지
  await press('이전 이미지'); assert.ok(button('저장됨'));
  await press('영상'); assert.ok(button('저장됨'));
});

test('저장하지 못하면 알리고, 다시 누를 수 있다. 사진 접근을 막아 두었으면 설정을 열어 준다', async (t) => {
  const alerts = heard(t); let opened = 0;
  Linking.openSettings = async () => { opened += 1; }; t.after(() => { delete Linking.openSettings; });
  await watch();
  refuse = new Error('disk');
  await press('영상 저장'); await press('이미지'); await press('이미지 저장');
  assert.deepEqual([alerts, saves], [['저장하지 못했어요', '저장하지 못했어요'], []]);
  refuse = Object.assign(new Error('photos'), { code: 'ERR_PHOTOS_DENIED' });
  await press('이미지 저장');
  const { title, buttons } = alerts.at(-1); buttons.at(-1).onPress();
  assert.deepEqual([title, opened], ['사진 접근을 허용해 주세요', 1]);
  refuse = null;
  await press('이미지 저장'); await press('영상'); await press('영상 저장');
  assert.deepEqual(saves, [pic('days'), FILM]);
});

test('저장하는 동안에도 영상은 이어지고, 공유 창이 떠 있는 동안에는 멈춘다', async (t) => {
  const share = Share.share; let shut; Share.share = (what) => { shared.push(what); return new Promise((r) => { shut = r; }); }; t.after(() => { Share.share = share; });
  await watch();
  await press('영상 저장');
  assert.deepEqual(playing(), [FILM]);
  await press('공유하기');
  assert.deepEqual(playing(), []);
  await act(async () => { shut({}); });
  assert.deepEqual(playing(), [FILM]);
});

test('Android 에서는 영상을 한 곳에만 띄우고, 아래로 이어지는 자리에는 그 장면의 이미지를 놓는다', async () => {
  Platform.OS = 'android';
  await watch();
  const videos = () => all((p) => p.nativeControls === false).length, below = () => all((p) => p.cachePolicy).map((p) => p.source);
  assert.deepEqual([videos(), below()], [1, [pic('days')]]);
  await act(async () => { film().tick(13); });
  assert.deepEqual([videos(), below()], [1, [pic('heroes')]]);
  await press('이미지');
  assert.ok(below().every((uri) => uri === pic('heroes')) && below().length === 2, below().join());
});

test('Android 에서는 네이티브의 공유 창으로 파일을 보낸다', async (t) => {
  const sent = [], alerts = heard(t); native.BuVideo.share = async (uri) => { sent.push(uri); }; t.after(() => { delete native.BuVideo.share; });
  await watch();
  await press('공유하기'); await press('이미지'); await press('공유하기');
  assert.deepEqual([sent, shared, alerts], [[FILM, pic('days')], [], []]);
  native.BuVideo.share = async () => { throw new Error('share'); };
  await press('공유하기');
  assert.deepEqual(alerts, ['공유하지 못했어요']);
});

test('공유 창을 열지 못하면 알리고, 영상은 이어진다', async (t) => {
  const alerts = heard(t), share = Share.share; Share.share = async () => { throw new Error('share'); }; t.after(() => { Share.share = share; });
  await watch();
  await press('공유하기');
  assert.deepEqual([alerts, playing(), button('공유하기').disabled], [['공유하지 못했어요'], [FILM], false]);
});

test('소리를 켠 채로 시작하고, 끄면 소리 없는 영상을 저장하고 공유한다. 다시 켜면 소리 있는 영상이다', async () => {
  await watch();
  assert.deepEqual([film().muted, shows('소리 없는 영상')], [false, false]);
  await press('소리 끄기');
  assert.deepEqual([film().muted, shows('소리 없는 영상')], [true, true]);
  await press('영상 저장'); await press('공유하기');
  assert.deepEqual([saves, urls(), recapMake.silenced.times], [[QUIET], [QUIET], 1]); // 한 번 만든 것을 다시 쓴다
  assert.ok(button('저장됨'));
  await press('소리 켜기');
  assert.equal(film().muted, false);
  await press('영상 저장'); await press('공유하기'); // 소리 있는 영상은 아직 저장하지 않았다
  assert.deepEqual([saves.at(-1), urls().at(-1)], [FILM, FILM]);
  await press('소리 끄기');
  assert.ok(button('저장됨'));
  await press('일시정지'); await press('소리 켜기'); // 소리를 켜면 멈춰 둔 영상도 이어진다
  assert.deepEqual([playing(), film().muted], [[FILM], false]);
});

test('이미지는 소리와 상관없다 — 소리를 꺼 두어도 그대로 저장하고, 소리 버튼은 치워 둔다', async () => {
  await watch();
  await press('소리 끄기'); await press('이미지');
  assert.equal(hidden('소리 켜기'), true);
  await press('이미지 저장'); await press('공유하기');
  assert.deepEqual([saves, urls(), recapMake.silenced.times], [[pic('days')], [pic('days')], 0]);
  await press('영상');
  assert.deepEqual([hidden('소리 켜기'), film().muted], [false, true]);
});

test('소리 없는 영상을 만들지 못하면 소리 있는 영상을 대신 내보내지 않고 알린다', async (t) => {
  const alerts = heard(t);
  await watch();
  await press('소리 끄기');
  recapMake.silenced.broken = true;
  await press('영상 저장'); await press('공유하기');
  assert.deepEqual([alerts, saves, shared], [['저장하지 못했어요', '공유하지 못했어요'], [], []]);
  recapMake.silenced.broken = false;
  await press('공유하기'); await press('영상 저장');
  assert.deepEqual([urls(), saves], [[QUIET], [QUIET]]);
});

test('파일을 다루는 동안에는 닫히지 않는다 — 닫으면 쓰던 파일이 지워진다', async () => {
  let done; recapMake.silenced.hold = new Promise((r) => { done = r; });
  await watch();
  await press('소리 끄기'); await press('공유하기');
  assert.ok(['영상 저장', '공유하기'].every((label) => button(label).disabled));
  await press('닫기'); await swipe(0, 140);
  assert.ok(button('공유하기'));
  await act(async () => { done(); }); await settle();
  assert.deepEqual(urls(), [QUIET]);
  await press('닫기');
  assert.ok(button('영상 보기'));
});

// ── 다시 만들기 ──
test('닫으면 고르던 화면으로 돌아가고, 만들어 둔 영상을 그대로 다시 본다', async () => {
  await watch();
  await press('영상 저장'); await press('이미지'); await press('다음 이미지'); await press('이미지 저장'); await press('닫기');
  assert.deepEqual([!!button('영상 보기'), button('영상 만들기'), recapMake.cleared.times], [true, null, 1]); // 파일은 화면을 닫을 때까지 둔다
  await press('영상 보기');
  assert.deepEqual([recapMake.jobs.length, picture(), !!button('저장됨')], [1, null, true]); // 저장한 것도 기억한다
  await press('이미지'); assert.ok(button('이미지 저장'));
  await press('다음 이미지'); assert.ok(button('저장됨'));
});

test('주인공이나 기록, 좋아요를 바꾸면 새로 만든다. 새로 만든 것은 아직 저장하지 않은 것이다', async () => {
  await watch(); await press('영상 저장'); await press('닫기');
  await press('바꾸기'); await press('술 7'); await press('← 뒤로');
  await press('영상 만들기');
  assert.deepEqual([recapMake.jobs.length, job().options.heroes], [2, ['r6', 'r5', 'r4', 'r3']]);
  await finish(recap('v2-'));
  await press('영상 저장');
  assert.deepEqual(saves, [FILM, 'file:///v2-film.mp4']);
  await press('닫기');
  await act(async () => { api.set({ likes: { r2: 1 } }); });
  assert.ok(button('영상 만들기'));
  await press('영상 만들기'); await finish(recap('v3-')); await press('닫기');
  assert.ok(button('영상 보기'));
  await act(async () => { BU.resetTasted(RECORDS.slice(1)); api.set((x) => ({ dataVersion: x.dataVersion + 1 })); });
  assert.ok(button('영상 만들기'));
});

test('주인공을 바꾸었다가 되돌리면 만들어 둔 영상을 그대로 본다', async () => {
  await watch(); await press('닫기');
  await press('바꾸기'); await press('술 7'); await press('← 뒤로');
  assert.ok(button('영상 만들기'));
  await press('바꾸기'); for (const i of [6, 5, 4, 3]) await press(`술 ${i}`); for (const i of [7, 6, 5, 4, 3]) await press(`술 ${i}`); await press('← 뒤로'); // 처음과 같은 차례로 다시 고른다
  await press('영상 보기');
  assert.ok(button('공유하기') && recapMake.jobs.length === 1);
});

test('다시 만들다 취소하면 앞의 영상은 남아 있지 않다', async () => { // 새로 만들기 시작할 때 파일을 지운다
  await watch(); await press('닫기');
  await press('바꾸기'); await press('술 7'); await press('← 뒤로');
  await press('영상 만들기'); await press('취소');
  await press('바꾸기'); for (const i of [6, 5, 4, 3]) await press(`술 ${i}`); for (const i of [7, 6, 5, 4, 3]) await press(`술 ${i}`); await press('← 뒤로');
  assert.ok(button('영상 만들기'));
});

// ── 여닫기 ──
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

test('다 떠오른 뒤에 재생하고, 닫은 순간 멈춘다 — 화면이 물러나는 동안 소리가 남지 않게', async (t) => {
  const timing = Animated.timing; let turn; t.after(() => { Animated.timing = timing; });
  const Host = () => { const [leaving, set] = React.useState(false); turn = set; api = useBU(); return React.createElement(Leaving.Provider, { value: leaving }, React.createElement(RecapScreen)); };
  box = el('div'); root = createRoot(box);
  await act(async () => { root.render(React.createElement(BUProvider, null, React.createElement(Host))); });
  await settle();
  await act(async () => { BU.resetTasted(RECORDS); api.set((s) => ({ dataVersion: s.dataVersion + 1 })); });
  await press('영상 만들기'); await finish();
  assert.equal(film().playing, false, '아직 떠오르는 중이다');
  await act(async () => { await sleep(480); });
  assert.equal(film().playing, true);
  await act(async () => { turn(true); });
  assert.equal(film().playing, false, '화면을 닫았다');
  await act(async () => { turn(false); });
  assert.equal(film().playing, true);
  Animated.timing = () => ({ start() {}, stop() {} }); // 물러나는 움직임을 붙들어 둔다
  await press('닫기');
  assert.equal(film().playing, false, '고르던 화면으로 돌아간다');
});
