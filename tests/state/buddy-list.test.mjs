// 움직임이 켜진 기기에서 — 고른 맛 셋이 모여 길잡이가 태어나는 장면, 하늘과 추천 리스트를 오가며 그림을 넘겨받는 순간. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { loginBody, mockFetch, reply } from '../auth/helpers.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import * as browser from '../auth/stubs/expo-auth-session.mjs';
import { AccessibilityInfo, Animated, BackHandler } from '../auth/stubs/react-native.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_LINK_HOST = 'auth.example.com';
process.env.EXPO_PUBLIC_KAKAO_CLIENT_ID = 'kakao-rest-key';
AccessibilityInfo.isReduceMotionEnabled = async () => false;

const { button, findProps, mount, press, settle, text, unmount } = await import('./mount.mjs');
const { default: WelcomeScreen } = await import('../../src/screens/WelcomeScreen.tsx');
const { default: UniverseScreen } = await import('../../src/screens/UniverseScreen.tsx?flags=pub0,desc0');
const { default: BottleGuideScreen } = await import('../../src/screens/BottleGuideScreen.tsx');
const { ListBuddy } = await import('../../src/components/buddy/ListBuddy.tsx');
const { pose, speak, useLife } = await import('../../src/components/buddy/motion.ts');
const { SWAP_MS, roll, rolled } = await import('../../src/components/buddy/seat.ts');
const { AWAY_MS, FOOT, HOME_MS, SEAT } = await import('../../src/components/buddy/spots.ts');
const { MEET_MS } = await import('../../src/components/welcome/tasteLayout.ts');
const { useBU } = await import('../../src/state/store.tsx');
const { BU } = await import('../../src/data/bottles.ts');
const { clearSession } = await import('../../src/auth/session.ts');
const { setLang } = await import('../../src/i18n/index.ts');

// 오가고 모이는 움직임은 시험이 끝내 줄 때까지 멈춰 둔다. 나머지는 스텁처럼 바로 끝난다
const LONG = new Set([AWAY_MS, HOME_MS, MEET_MS.sky, MEET_MS.list]), moving = [];
Animated.timing = (_v, { toValue, duration }) => {
  let run = null;
  return {
    start(cb) {
      if (!LONG.has(duration)) { cb?.({ finished: true }); return; }
      run = { duration, toValue, end(finished) { moving.splice(moving.indexOf(run), 1); cb?.({ finished }); } };
      moving.push(run);
    },
    stop() { if (moving.includes(run)) run.end(false); },
  };
};
const arrive = async (duration, toValue) => {
  const run = moving.find((m) => m.duration === duration);
  assert.ok(run, `움직이는 중: ${moving.map((m) => m.duration)} (${duration} 없음)`);
  if (toValue !== undefined) assert.equal(run.toValue, toValue);
  await act(async () => { run.end(true); });
};

const user = (nickname) => ({ ...loginBody().user, id: 'user-' + nickname, nickname });
beforeEach(async () => {
  setLang('ko'); moving.length = 0;
  await clearSession(); asyncStore.__reset(); browser.__reset(); BU.resetTasted([]);
  browser.control.next = (req) => ({ type: 'success', params: { code: 'CODE', state: req.state }, url: 'https://auth.example.com/x' });
  mockFetch(async (req) => {
    if (req.path === '/v1/auth/oauth/kakao') return reply(200, loginBody({ user: user(req.body.nickname) })); // 새 계정
    if (req.path === '/v1/auth/me') return reply(200, user('밤산책'));
    return req.path.startsWith('/v1/users/me/') ? reply(200, { items: [], results: [], next_cursor: null }) : reply(404, { error: { code: 'not_found' } });
  });
});
afterEach(async () => { await unmount(); BU.resetTasted([]); setLang('en'); });

function Guide() {
  const { st } = useBU();
  return st.page === 'bottleguide' || (st.page === 'detail' && st.backTo === 'bottleguide') ? React.createElement(BottleGuideScreen) : null;
}
const start = () => mount(WelcomeScreen, UniverseScreen, Guide, ListBuddy);
// 가입해서 꿀·견과·캐러멜을 고르고 내 우주로 들어가기를 누르는 데까지
async function enter(get) {
  await act(async () => { await get().socialLogin('kakao', '밤산책'); });
  await act(async () => { get().set({ introOn: false }); });
  await press('아직 잘 모르겠어요');
  for (const taste of ['꿀', '견과', '캐러멜']) await press(taste);
  await press('내 우주로 들어가기');
}
async function toSky(get) { await enter(get); await arrive(MEET_MS.sky, 1); await settle(); }

// 길잡이를 지금 어디서 그리고 있는지 — 하늘(sky), 오가는 길(air), 목록의 머리(seat)
const styleOf = (p) => Object.assign({}, ...[p.style].flat(Infinity).filter(Boolean));
const isBuddy = (c) => !!c?.props?.go && !!c.props.path;
const WHERE = {
  sky: (p) => p.pointerEvents === 'none' && isBuddy(p.children),
  air: (p) => styleOf(p).zIndex === 5 && p.pointerEvents === 'none',
  seat: (p) => Array.isArray(p.children) && isBuddy(p.children[0]),
};
const drawn = () => Object.keys(WHERE).filter((k) => { const p = findProps(WHERE[k]); return p && styleOf(p).opacity === 1; });
const speech = () => findProps((p) => p.on === true && typeof p.text === 'string' && !('reply' in p))?.text ?? null; // 리스트의 머리에서 피어 있는 말(Speech)
const LIKED = '꿀, 견과, 캐러멜에\n어울리는 바틀이에요!', BASIC = '처음 마시기 좋은\n바틀을 모아 뒀어요!';

// 기기의 뒤로가기(Android). 화면이 가로챘으면 true
const onBack = [];
BackHandler.addEventListener = (_e, fn) => { onBack.push(fn); return { remove() { onBack.splice(onBack.indexOf(fn), 1); } }; };
const goBack = async () => { let took = false; await act(async () => { took = onBack.at(-1)?.() ?? false; }); await settle(); return took; };

test('고른 맛 셋이 모이는 동안에는 하늘을 비워 두고, 다 모이면 그 자리에서 길잡이가 태어나 말을 건다', async () => {
  const get = await start();
  await enter(get);
  assert.deepEqual([get().st.welcome, get().st.newcomer, get().st.page], ['gather', true, null]);
  assert.ok(!button('바틀 길잡이') && !text().includes('셋이 이어졌어요'));
  assert.deepEqual([await goBack(), get().st.welcome], [true, 'gather'], '기기의 뒤로가기는 다 모일 때까지 기다린다');

  await arrive(MEET_MS.sky, 1);
  await settle();
  assert.deepEqual([get().st.welcome, onBack.length, drawn()], [null, 0, ['sky']]);
  assert.ok(button('바틀 길잡이') && text().includes('밤산책의 우주'));
  await settle(700);
  assert.ok(text().includes('반가워요!\n저는 바틀 길잡이예요'));
});

test('길잡이는 언제나 한 곳에서만 그린다 — 뛰어가 앉은 다음에 말하고, 탭을 바꾸면 제자리에서 폴짝 뛰고, 뒤로 가면 하늘로 돌아온다', async () => {
  const get = await start();
  await toSky(get);
  await press('바틀 길잡이');
  assert.deepEqual([drawn(), speech()], [['air'], null], '뛰어가는 중');
  await arrive(AWAY_MS, 1);
  assert.deepEqual([drawn(), speech()], [['seat'], LIKED], '앉았다');

  await press('입문 바틀');
  assert.deepEqual([drawn(), speech()], [['air'], null], '목록이 바뀌는 동안');
  await settle(SWAP_MS - 140);
  await press('내 취향');
  await settle(SWAP_MS - 160);
  assert.deepEqual(drawn(), ['air'], '잇달아 바꾸면 마지막에 바꾼 뒤부터 센다');
  await settle(260);
  assert.deepEqual([drawn(), speech()], [['seat'], LIKED]);
  await press('입문 바틀');
  await settle(SWAP_MS + 60);
  assert.deepEqual([drawn(), speech()], [['seat'], BASIC]);

  await act(async () => { get().set({ page: 'detail', backTo: 'bottleguide' }); });
  assert.deepEqual(drawn(), ['seat'], '상세를 보는 동안에도 앉아 있다');
  await act(async () => { get().set({ page: 'bottleguide', backTo: null }); });
  assert.equal(moving.length, 0, '상세에서 돌아왔다고 다시 뛰어오지 않는다');

  await press('← 뒤로');
  assert.deepEqual([get().st.page, drawn()], [null, ['air']]);
  assert.ok(button('바틀 길잡이'), '돌아오는 동안에도 누를 수 있다');
  await arrive(HOME_MS, 2);
  assert.deepEqual([get().st.withGuide, drawn()], [false, ['sky']]);
});

test('앉기 전에 뒤로 가면 온 길을 되돌아가고, 돌아오는 길에 다시 누르면 다시 뛰어간다', async () => {
  const get = await start();
  await toSky(get);
  await press('바틀 길잡이');
  await press('← 뒤로');
  assert.deepEqual(moving.map((m) => [m.duration, m.toValue]), [[HOME_MS, 0]]);
  await press('바틀 길잡이');
  assert.deepEqual([moving.map((m) => [m.duration, m.toValue]), drawn()], [[[AWAY_MS, 1]], ['air']]);
  await press('← 뒤로');
  await arrive(HOME_MS, 0);
  assert.deepEqual([get().st.withGuide, drawn(), moving.length], [false, ['sky'], 0]);
});

test('목록을 넘기면 길잡이도 함께 올라간다. 다 올라갔으면 돌아갈 때 화면 바로 위에서 나온다', async () => {
  const get = await start();
  await toSky(get);
  await press('바틀 길잡이');
  await arrive(AWAY_MS, 1);
  const scroll = (y) => act(async () => { findProps((p) => p.data && p.onScroll).onScroll({ nativeEvent: { contentOffset: { x: 0, y } } }); });
  await scroll(60);
  assert.equal(rolled._v, -60);
  await scroll(2400);
  assert.ok(SEAT.y + rolled._v + FOOT * SEAT.u < 0 && SEAT.y + rolled._v > -60, `${rolled._v}`);
  await press('입문 바틀');
  assert.deepEqual([drawn(), rolled._v === 0], [['seat'], true], '맨 위에 있지 않으면 목록과 함께 바뀐다');
  await press('내 취향');
  assert.ok(rolled._v < -160, '보던 자리를 기억한다');
  roll(0);
});

test('리스트에서 맛을 바꾸면 새로 고른 셋이 앉아 있는 길잡이에게 모이고, 받아 든 다음에 새 목록을 소개한다', async () => {
  const get = await start();
  await toSky(get);
  await press('바틀 길잡이');
  await arrive(AWAY_MS, 1);
  await press('맛 바꾸기');
  await settle(280);
  assert.equal(speech(), null);
  await press('캐러멜');
  await press('모닥불');
  await press('추천 바틀 보기');
  assert.deepEqual([get().st.welcome, get().st.page, get().st.tastes, drawn(), speech()], ['gather', 'bottleguide', ['honey', 'nuts', 'campfire'], ['seat'], null]);
  assert.deepEqual([await goBack(), get().st.welcome], [true, 'gather'], '모이는 도중에 끊기지 않는다');
  await arrive(MEET_MS.list, 1);
  assert.deepEqual([get().st.welcome, drawn(), speech()], [null, ['seat'], '꿀, 견과, 모닥불에\n어울리는 바틀이에요!']);
});

test('말을 거는 동안에는 졸지 않는다 — 졸 차례가 와도 말을 마칠 때까지 미룬다', async (t) => {
  let live;
  await mount(() => { const [on, setOn] = React.useState(false); live = setOn; useLife(on); return null; });
  await settle(300); // 앞 시험의 길잡이가 멈추기를 기다린다
  const timing = Animated.timing, now = Date.now() + 5000, dozes = [];
  const pass = (ms) => { for (let i = 0; i < ms; i += 50) t.mock.timers.tick(50); };
  Animated.timing = (v, c) => { if (v === pose.lid && c.toValue === 0 && c.duration > 300) dozes.push(Date.now() - now); return timing(v, c); };
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now });
  t.mock.method(Math, 'random', () => 0.5); // 2.85초마다 졸 차례가 온다
  try {
    await act(async () => { live(true); });
    pass(5600);
    assert.deepEqual(dozes, [2850]);
    speak(); // 다음 차례(5.7초) 바로 앞에서 말을 건다
    pass(4000);
    assert.deepEqual(dozes, [2850, 7200]);
  } finally { Animated.timing = timing; }
});
