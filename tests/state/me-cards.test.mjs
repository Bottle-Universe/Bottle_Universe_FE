// 프로필 탭의 카드 — 내 취향(육각 그래프와 그 맛이 나는 내 술), 술병, 숫자 이야기, 나다운 술과 의외인 술. 그리고 배지 화면. 계산은 my-taste·my-log.test.mjs. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { act } from 'react';
import { mockFetch, reply } from '../auth/helpers.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import { AccessibilityInfo } from '../auth/stubs/react-native.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';
let reduce; // 동작 줄이기를 켜고 끈다. 테스트에서는 켜진 채로 시작한다
AccessibilityInfo.addEventListener = (_name, fn) => { reduce = fn; return { remove() {} }; };

const { allProps, button, findProps, mount, press, settle, text, unmount } = await import('./mount.mjs');
const { default: AccountScreen } = await import('../../src/screens/AccountScreen.tsx');
const { default: BadgesScreen } = await import('../../src/screens/BadgesScreen.tsx');
const { BU } = await import('../../src/data/bottles.ts');
const { pairOf } = await import('../../src/data/myLog.ts');
const { SIDES, likeOf, ownOf, reach, say, showing, strongest, tasteOf, typeOf } = await import('../../src/data/myTaste.ts');
const { displayName } = await import('../../src/data/names.ts');
const { computeQuestData } = await import('../../src/data/quests.ts');
const { drinkFrom, scored } = await import('../../src/data/scores.ts');
const { setLang } = await import('../../src/i18n/index.ts');
globalThis.require = createRequire(new URL('../../src/three/places.ts', import.meta.url)); // 앱에서는 Metro 가 읽어 주는 지도와 지역

const drink = (s, i) => { const { id, names, cat, cl, abv, iso } = drinkFrom(s); return { id, ...names, cat, cl, abv, iso, at: i + 1 }; };
const some = (n, cat) => scored().filter((s) => s.cat === cat).slice(0, n);
const TASTED = [...some(6, 'whisky'), ...some(4, 'sake')].map(drink);
let get;
const left = (list) => act(async () => { BU.resetTasted(list); get().set((s) => ({ introOn: false, tab: 'acct', dataVersion: s.dataVersion + 1 })); });
const like = async (ids, on = true) => { await act(async () => { for (const id of ids) get().setLike(id, on, 'atlas'); }); await settle(); };
async function open(tasted = TASTED, Screen = AccountScreen) {
  get = await mount(Screen);
  await left(tasted);
  await settle();
}
beforeEach(() => { setLang('ko'); asyncStore.__reset(); mockFetch(async () => reply(404, { error: { code: 'not_found' } })); });
afterEach(async () => { await unmount(); BU.resetTasted([]); setLang('en'); });

const opened = () => [get().st.page, get().st.detailId, get().st.backTo];
const labelled = (start) => findProps((p) => p.accessible && p.accessibilityLabel?.startsWith(start));

// ── 내 취향 ──
const mine = (cat = null, likes = {}) => tasteOf(ownOf(TASTED), likes, cat);
const sideOf = (k) => findProps((p) => p.onPress && p.accessibilityState && p.accessibilityLabel?.startsWith(`${SIDES[k].label}, 평균`));
const picked = () => SIDES.findIndex((_, k) => sideOf(k).accessibilityState.selected);
const pressSide = async (k) => { await act(async () => { sideOf(k).onPress(); }); await settle(); };
const shots = () => TASTED.filter((r) => button(displayName(r))).map((r) => r.id).sort();
const wanted = (taste, k) => showing(taste, k).map((r) => r.id).sort();
const flat = (s) => s.replace(/\s+/g, ' ');
const typeName = () => findProps((p) => p.accessibilityRole === 'header' && p.adjustsFontSizeToFit).children; // "달콤한 오크파"

test('가장 두드러지는 맛이 골라진 채로 열린다. 맛을 누르면 그 맛이 나는 내 술로 바뀐다', async () => {
  await open();
  const t = mine(), k = strongest(t.sides), other = SIDES.findIndex((_, i) => i !== k && showing(t, i).length > 0 && wanted(t, i).join() !== wanted(t, k).join());
  assert.ok(flat(text()).includes('내 취향 · 마신 술 10개 기준') && flat(text()).includes(flat(say(t).full)) && text().includes(likeOf(k, null)), text());
  assert.deepEqual([picked(), shots(), typeName()], [k, wanted(t, k), typeOf(t)]);
  await pressSide(other);
  assert.deepEqual([picked(), shots(), text().includes(likeOf(other, null))], [other, wanted(t, other), true]);
});

test('그래프는 이름이 아니라 꼭짓점 둘레를 눌러도 그 맛이 골라진다', async () => {
  await open();
  const area = () => findProps((p) => p.accessible === false && p.importantForAccessibility === 'no' && p.onPress), { width: W, height: H } = findProps((p) => p.width > 200 && p.height > 200 && p.pointerEvents === 'none');
  const R = (H - 88) / 2;
  for (const k of [3, 0, 4, 1, 5, 2]) {
    const a = ((60 * k - 90) * Math.PI) / 180;
    await act(async () => { area().onPress({ nativeEvent: { locationX: W / 2 + R * 0.8 * Math.cos(a), locationY: R + 46 + R * 0.8 * Math.sin(a) } }); });
    assert.equal(picked(), k);
  }
});

test('주종을 고르면 그 주종만으로 다시 본다. 고른 맛도 그 주종에서 두드러지는 맛으로 바뀐다. 다시 누르면 전체', async () => {
  await open();
  for (const [chip, cat] of [['위스키 6', 'whisky'], ['사케 4', 'sake']]) {
    await pressSide((strongest(mine(cat).sides) + 1) % 6);
    await press(chip);
    const t = mine(cat), k = strongest(t.sides);
    assert.ok(text().includes(`마신 ${chip}개 기준`) && text().includes(likeOf(k, cat)) && flat(text()).includes(flat(say(t).full)), text());
    assert.deepEqual([typeName(), picked(), shots()], [typeOf(t), k, wanted(t, k)]);
  }
  await left(TASTED.slice(0, 6));
  assert.ok(text().includes('마신 술 6개 기준'), `고른 주종의 기록을 다 지우면 전체로: ${text()}`);
  await left(TASTED);
  await press('사케 4');
  assert.ok(text().includes('마신 술 10개 기준'));
  await left(TASTED.slice(0, 6));
  assert.ok(!button('전체') && !button('위스키 6'), '한 주종뿐이면 고를 것이 없다');
});

test('좋아요한 술이 셋이 되면 그 술들로 보고, 유형 이름도 그 자리에서 바뀐다', async () => {
  const whiskies = some(8, 'whisky').map(drink), likesOf = (ids) => Object.fromEntries(ids.map((id) => [id, 'like'])), name = (ids) => typeOf(tasteOf(ownOf(whiskies), likesOf(ids)));
  // 셋만 골라도 말이 달라지는 술들
  const three = whiskies.map((r) => r.id).flatMap((x, i, l) => l.slice(i + 1).flatMap((y, j) => l.slice(i + j + 2).map((z) => [x, y, z]))).find((l) => name(l) !== name([]));
  await open(whiskies);
  await like(three.slice(0, 2));
  assert.deepEqual([typeName(), text().includes('마신 술 8개 기준')], [name([]), true], '둘로는 모자란다');
  await like(three);
  assert.deepEqual([typeName(), text().includes('좋아요한 술 3개 기준')], [name(three), true]);
});

test('사진을 누르면 상세가 열린다. 닫으면 프로필 탭이다', async () => {
  await open();
  const [first] = showing(mine(), strongest(mine().sides));
  await press(displayName(first));
  assert.deepEqual([opened(), get().st.tab], [['detail', first.id, null], 'acct']);
});

test('그 맛이 나는 내 술이 없으면 없다고 한다', async () => {
  await open(some(400, 'beer').map(drink).filter((r) => showing(tasteOf(ownOf([r]), {}), 5).length === 0).slice(0, 3));
  await pressSide(5);
  assert.ok(text().includes('아직 이런 맛의 술은 만나지 않았어요'), text());
});

test('그래프는 보통에서 내 모양으로 벌어지고, 주종을 바꾸면 앞의 모양에서 이어서 바뀐다. 동작 줄이기면 바로', async (t) => {
  let clock = 1_000_000, queue = [];
  const now = Date.now, frames = async (ms) => { for (let i = 0; i < ms / 16 && queue.length; i++) { clock += 16; const l = queue; queue = []; await act(async () => { l.forEach((f) => f()); }); } };
  Date.now = () => clock;
  Object.assign(globalThis, { requestAnimationFrame: (f) => queue.push(f), cancelAnimationFrame: () => { queue = []; } });
  t.after(() => { Date.now = now; delete globalThis.requestAnimationFrame; delete globalThis.cancelAnimationFrame; reduce(true); });
  const lengths = () => { const { width: W, height: H } = findProps((p) => p.width > 200 && p.height > 200 && p.pointerEvents === 'none'), R = (H - 88) / 2; return findProps((p) => p.fill === 'url(#myTaste)').points.split(' ').map((p) => { const [x, y] = p.split(',').map(Number); return +(Math.hypot(x - W / 2, y - R - 46) / R).toFixed(2); }); };
  const want = (cat) => mine(cat).sides.map((d) => +reach(d).toFixed(2)), close = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 0.02);
  reduce(false);
  await open();
  assert.ok(close(lengths(), SIDES.map(() => 0.5)), `보통에서 시작한다: ${lengths()}`);
  await frames(1200);
  assert.ok(close(lengths(), want(null)), `${lengths()} ≠ ${want(null)}`);
  await press('사케 4');
  await frames(16);
  assert.ok(lengths().every((x, k) => Math.abs(x - want(null)[k]) < 0.1), `앞의 모양에서 시작한다: ${lengths()} ≠ ${want(null)}`);
  await frames(1200);
  assert.ok(close(lengths(), want('sake')) && queue.length === 0, `${lengths()} ≠ ${want('sake')}`);
  reduce(true);
  await press('위스키 6');
  assert.ok(close(lengths(), want('whisky')));
});

// ── 술병과 숫자 이야기 ──
const rec = (id, over = {}) => ({ id, n: id, cat: 'whisky', cl: 'sherry', abv: 43, iso: '826', at: 1, ...over });
const OLD = rec('Barolo 1998', { cat: 'wine', cl: 'red', iso: '380' });
const LOG = [rec('Alpha 12 Year Old'), rec('Beta 18 Year Old'), rec('Gamma'), OLD, rec('Rioja 2015', { cat: 'wine', cl: 'red', iso: '724' }), rec('Junmai', { cat: 'sake', cl: 'junmai', iso: '392' })];

test('위에서부터 숫자, 내 취향, 술병, 숫자 이야기, 나다운 술, 배지 차례로 놓인다', async () => {
  await open([...TASTED, ...LOG]);
  await like([TASTED[0], TASTED[1], TASTED[2]].map((r) => r.id));
  const places = ['게스트', '나라', '내 취향', '가장 자주 만났어요', '오크통에서 보낸 시간', '서울까지 건너온 거리', '가장 오래된 빈티지', '가장 나다운 한 병', '/ 7'].map((s) => text().indexOf(s));
  assert.ok(places.every((x, i) => x >= 0 && (!i || x > places[i - 1])), `${places.join()} ${text()}`);
});

test('술병은 주종마다 몇 개인지를, 숫자 이야기는 무엇을 센 것인지를 읽어 준다. 오래된 빈티지를 누르면 그 와인이 열린다', async () => {
  await open(LOG);
  assert.ok(labelled('위스키를 가장 자주 만났어요. 위스키 3, 와인 2, 사케 1') && labelled('오크통에서 보낸 시간, 30년, 내 위스키 2병의 나이를 더하면') && labelled('서울까지 건너온 거리, '), text());
  await press('가장 오래된 빈티지, 1998년, Barolo');
  assert.deepEqual(opened(), ['detail', OLD.id, null]);
});

test('할 말이 없는 칸은 놓지 않는다', async () => {
  await open([rec('Junmai', { cat: 'sake', cl: 'junmai', iso: '392' })]);
  assert.ok(text().includes('사케로 시작했어요'), text());
  for (const words of ['오크통에서', '서울까지', '빈티지', '나다운', '의외인']) assert.ok(!text().includes(words), words);
  await left([]);
  assert.ok(!text().includes('시작했어요') && !text().includes('내 취향') && button('배지, 0 / 7'), text());
});

test('좋아요한 술이 셋이 되면 나다운 술과 의외인 술이 나타난다. 누르면 그 술이 열린다', async () => {
  const list = [...some(5, 'whisky'), ...some(3, 'sake'), ...some(3, 'beer')].map(drink);
  const want = (ids) => pairOf(tasteOf(ownOf(list), Object.fromEntries(ids.map((id) => [id, 'like'])))), ids = list.map((r) => r.id), all = ids.flatMap((a, i) => ids.slice(i + 1).flatMap((b, j) => ids.slice(i + j + 2).map((c) => [a, b, c])));
  const [three, alone] = [all.find((l) => want(l)?.odd), all.find((l) => want(l) && !want(l).odd)], card = (title, r) => `${title}, ${displayName(r)}, ${title === '가장 나다운 한 병' ? '내 취향과 제일 닮은 맛' : '좋아하는데 제일 다른 맛'}`;
  await open(list);
  await like(three.slice(0, 2));
  assert.ok(!text().includes('나다운'), '둘로는 모자란다');
  await like(three);
  const { like: near, odd } = want(three);
  assert.ok(button(card('가장 나다운 한 병', near)), text());
  await press(card('가장 의외인 한 병', odd));
  assert.deepEqual(opened(), ['detail', odd.id, null]);
  await act(async () => { get().set({ page: null }); });
  await like(three, false);
  await like(alone);
  assert.ok(button(card('가장 나다운 한 병', want(alone).like)) && !text().includes('의외인'), `다 닮았으면 나다운 술만 놓는다: ${text()}`);
});

test('아래에 묻혀 있는 그림은 화면에 올라온 다음부터 움직인다. 동작 줄이기면 기다리지 않는다', async (t) => {
  Object.assign(globalThis, { requestAnimationFrame: () => 0, cancelAnimationFrame() {} }); // 취향 그래프는 여기서 움직이지 않는다
  t.after(() => { delete globalThis.requestAnimationFrame; delete globalThis.cancelAnimationFrame; reduce(true); });
  const on = () => [findProps((p) => p.kinds && 'on' in p).on, findProps((p) => p.list && 'on' in p).on];
  const boxes = () => allProps((p) => p.onLayout && p.style && !p.pointerEvents && p.children?.props?.children?.props && 'on' in p.children.props.children.props);
  const place = (i, y) => act(async () => { boxes()[i].onLayout({ nativeEvent: { layout: { y } } }); });
  const scroll = (y) => act(async () => { findProps((p) => p.onScroll && p.scrollEventThrottle).onScroll({ nativeEvent: { contentOffset: { y } } }); });
  await open(LOG);
  assert.deepEqual(on(), [true, true], '동작 줄이기');
  await unmount();
  reduce(false);
  await open(LOG); // 화면의 높이는 844
  assert.equal(boxes().length, 2);
  await place(0, 900); await place(1, 1300);
  assert.deepEqual(on(), [false, false]);
  await scroll(200);
  assert.deepEqual(on(), [false, false], '윗부분만 살짝 걸친 것으로는 모자란다');
  await scroll(300);
  assert.deepEqual(on(), [true, false]);
  await scroll(0);
  assert.deepEqual(on(), [true, false], '한 번 보인 것은 다시 시작하지 않는다');
  await scroll(700);
  assert.deepEqual(on(), [true, true]);
  await unmount();
  await open(LOG);
  await place(0, 500);
  assert.deepEqual(on(), [true, false], '처음부터 보이는 자리에 있으면 바로');
});

test('영어로도 같은 것을 읽는다', async () => {
  setLang('en');
  await open(LOG);
  assert.ok(labelled('You’ve met whisky most often. Whisky 3, Wine 2, Sake 1') && labelled('Time spent in oak, 30 years, Ages of my 2 whiskies') && button('Tasted 6') && button('Badges, 1 / 7'), text());
});

// ── 배지 ──
test('배지 — 다음 배지는 많이 온 것부터, 받은 배지는 그 아래. 저마다 어떻게 받는지 적혀 있다. 닫으면 프로필 탭', async () => {
  await open(Array.from({ length: 4 }, (_, i) => rec(`s${i}`)), BadgesScreen);
  const { quests, questDone } = computeQuestData(), next = quests.filter((q) => !q.done), got = quests.filter((q) => q.done), at = (s) => text().indexOf(s);
  assert.ok(questDone > 0 && next.length > 1 && text().includes(`7개 중 ${questDone}개를 받았어요`), text());
  for (const q of next) assert.ok(findProps((p) => p.accessible && p.accessibilityLabel === `${q.name}, ${q.d}, ${q.cur} / ${q.max}`), q.name);
  for (const q of got) assert.ok(findProps((p) => p.accessible && p.accessibilityLabel === `${q.name}, ${q.d}, 받음`), q.name);
  assert.ok(at('다음 배지') < at('셰리 순례자') && at('셰리 순례자') < at('세계 탐험가') && at('세계 탐험가') < at('받은 배지') && at('받은 배지') < at('첫 번째 별'), text());
  await act(async () => { get().set({ page: 'badges' }); });
  await press('← 닫기');
  assert.deepEqual([get().st.page, get().st.tab], [null, 'acct']);
  await left([]);
  assert.ok(text().includes('7개 중 0개를 받았어요') && !text().includes('받은 배지'), '비어 있는 묶음은 없다');
});
