// 프로필 탭의 내 취향 — 첫 화면의 카드와, 그것을 누르면 열리는 화면(육각 그래프, 그 맛이 나는 내 술, 나다운 술과 의외인 술). 그리고 배지 목록. 계산은 my-taste·my-log.test.mjs. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { act } from 'react';
import { mockFetch, reply } from '../auth/helpers.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import { AccessibilityInfo, Animated } from '../auth/stubs/react-native.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';
let reduce; // 동작 줄이기를 켜고 끈다. 테스트에서는 켜진 채로 시작한다
AccessibilityInfo.addEventListener = (_name, fn) => { reduce = fn; return { remove() {} }; };

const { allProps, button, findProps, mount, press, seen, settle, text, unmount } = await import('./mount.mjs');
const { default: AccountScreen } = await import('../../src/screens/AccountScreen.tsx');
const { BU } = await import('../../src/data/bottles.ts');
const { pairOf } = await import('../../src/data/myLog.ts');
const { SIDES, likeOf, ownOf, reach, say, showing, strongest, tasteOf, typeOf } = await import('../../src/data/myTaste.ts');
const { displayName } = await import('../../src/data/names.ts');
const { backStep } = await import('../../src/state/useHardwareBack.ts');
const { computeQuestData } = await import('../../src/data/quests.ts');
const { drinkFrom, scored } = await import('../../src/data/scores.ts');
const { FLAVOR_AXES } = await import('../../src/reviews/axes.ts');
const { clearRatings, keepRating } = await import('../../src/reviews/mine.ts');
const { setLang } = await import('../../src/i18n/index.ts');
const { C } = await import('../../src/theme/tokens.ts');
globalThis.require = createRequire(new URL('../../src/three/places.ts', import.meta.url)); // 앱에서는 Metro 가 읽어 주는 지도와 지역

const drink = (s, i) => { const { id, names, cat, cl, abv, iso } = drinkFrom(s); return { id, ...names, cat, cl, abv, iso, at: i + 1 }; };
const some = (n, cat) => scored().filter((s) => s.cat === cat).slice(0, n);
const TASTED = [...some(6, 'whisky'), ...some(4, 'sake')].map(drink);
let get;
const left = (list) => act(async () => { BU.resetTasted(list); get().set((s) => ({ introOn: false, tab: 'acct', dataVersion: s.dataVersion + 1 })); });
const like = async (ids, on = true) => { await act(async () => { for (const id of ids) get().setLike(id, on, 'atlas'); }); await settle(); };
async function open(tasted = TASTED) {
  get = await mount(AccountScreen);
  await left(tasted);
  await settle();
}
beforeEach(() => { setLang('ko'); asyncStore.__reset(); mockFetch(async () => reply(404, { error: { code: 'not_found' } })); });
afterEach(async () => { await unmount(); BU.resetTasted([]); clearRatings(); setLang('en'); });

const opened = () => [get().st.page, get().st.detailId, get().st.backTo], at = () => [get().st.tab, get().st.shelf];

// ── 내 취향 ──
const mine = (cat = null, likes = {}) => tasteOf(ownOf(TASTED), likes, cat), liked = (ids) => Object.fromEntries(ids.map((id) => [id, 'like']));
const card = () => seen((p) => p.onPress && p.accessibilityLabel?.startsWith('내 취향, ')); // 첫 화면의 카드
async function openTaste(tasted, likes = []) {
  await open(tasted);
  if (likes.length) await like(likes);
  await act(async () => { card().onPress(); });
  await settle();
}
const sideOf = (k) => seen((p) => p.onPress && p.accessibilityState && p.accessibilityLabel?.startsWith(`${SIDES[k].label}, 평균`));
const picked = () => SIDES.findIndex((_, k) => sideOf(k).accessibilityState.selected);
const pressSide = async (k) => { await act(async () => { sideOf(k).onPress(); }); await settle(); };
const shots = () => TASTED.filter((r) => button(displayName(r))).map((r) => r.id).sort();
const wanted = (taste, k) => showing(taste, k).map((r) => r.id).sort();
const flat = (s) => s.replace(/\s+/g, ' ');
const typeName = () => seen((p) => p.accessibilityRole === 'header' && p.adjustsFontSizeToFit).children; // "달콤한 오크파"
const canvas = () => { const { width: W, height: H } = seen((p) => p.width > 200 && p.height > 200 && p.pointerEvents === 'none'), top = card() ? 34 : 46; return { W, top, R: (H - top - (card() ? 34 : 42)) / 2 }; };
// 그래프에서 여섯 맛이 뻗은 길이
const lengths = () => { const { W, top, R } = canvas(); return seen((p) => p.points && p.fill?.startsWith('url(')).points.split(' ').map((p) => { const [x, y] = p.split(',').map(Number); return +(Math.hypot(x - W / 2, y - R - top) / R).toFixed(2); }); };
const want = (t) => t.sides.map((d) => +reach(d).toFixed(2)), close = (a, b) => a.every((x, i) => Math.abs(x - b[i]) < 0.02);
// 셋만 골라도 취향의 이름이 달라지는 위스키들. name(ids) 는 그 술을 좋아요했을 때의 이름
const WHISKIES = some(8, 'whisky').map(drink), name = (ids) => typeOf(tasteOf(ownOf(WHISKIES), liked(ids)));
const THREE = WHISKIES.map((r) => r.id).flatMap((x, i, l) => l.slice(i + 1).flatMap((y, j) => l.slice(i + j + 2).map((z) => [x, y, z]))).find((l) => name(l) !== name([]) && name(l.slice(0, 2)) === name([]));

test('첫 화면은 이름, 취향의 이름과 육각형, 목록뿐이다. 고르는 것과 술은 카드를 눌러 여는 화면에 있다', async () => {
  await open();
  const t = mine(), places = ['게스트', '내 취향', typeOf(t), '단맛', '좋아요 0', `배지 ${computeQuestData().questDone}`].map((s) => text().indexOf(s));
  assert.ok(places.every((x, i) => x >= 0 && (!i || x > places[i - 1])), `${places.join()} ${text()}`);
  assert.ok(card().accessibilityLabel === `내 취향, ${typeOf(t)}` && close(lengths(), want(t)), `${card().accessibilityLabel} ${lengths()}`);
  for (const gone of ['기준', '평균', '전체', likeOf(strongest(t.sides), null), '나다운']) assert.ok(!text().includes(gone), `${gone}: ${text()}`);
  assert.deepEqual([shots(), sideOf(0), findProps((p) => p.path && p.go)], [[], null, null], '길잡이도 없다');
  assert.deepEqual(SIDES.filter((s) => seen((p) => p.children === s.label && p.style?.color === C.gold)), [SIDES[strongest(t.sides)]], '두드러지는 맛에만 색을 넣는다');
  for (const back of [() => press('← 프로필'), () => act(async () => { assert.equal(backStep(get().st, get().set, () => {}), true); })]) {
    await press(`내 취향, ${typeOf(t)}`);
    assert.deepEqual([at(), card(), !!button('← 프로필')], [['acct', 'taste'], null, true]);
    await back(); await settle();
    assert.deepEqual([at(), !!card(), button('← 프로필')], [['acct', null], true, null]);
  }
});

test('가장 두드러지는 맛이 골라진 채로 열린다. 맛을 누르면 그 맛이 나는 내 술로 바뀐다', async () => {
  await openTaste();
  const t = mine(), k = strongest(t.sides), other = SIDES.findIndex((_, i) => i !== k && showing(t, i).length > 0 && wanted(t, i).join() !== wanted(t, k).join());
  assert.ok(flat(text()).includes('내 취향 마신 술 10개 기준') && flat(text()).includes(flat(say(t))) && text().includes(likeOf(k, null)), text());
  assert.deepEqual([picked(), shots(), typeName()], [k, wanted(t, k), typeOf(t)]);
  await pressSide(other);
  assert.deepEqual([picked(), shots(), text().includes(likeOf(other, null))], [other, wanted(t, other), true]);
});

test('그래프는 이름이 아니라 꼭짓점 둘레를 눌러도 그 맛이 골라진다', async () => {
  await openTaste();
  const area = () => seen((p) => p.accessible === false && p.importantForAccessibility === 'no' && p.onPress), { W, R, top } = canvas();
  for (const k of [3, 0, 4, 1, 5, 2]) {
    const a = ((60 * k - 90) * Math.PI) / 180;
    await act(async () => { area().onPress({ nativeEvent: { locationX: W / 2 + R * 0.8 * Math.cos(a), locationY: R + top + R * 0.8 * Math.sin(a) } }); });
    assert.equal(picked(), k);
  }
});

test('주종을 고르면 그 주종만으로 다시 본다. 고른 맛도 그 주종에서 두드러지는 맛으로 바뀐다. 전체를 누르면 모두', async () => {
  await openTaste();
  for (const [name, n, cat] of [['위스키', 6, 'whisky'], ['사케', 4, 'sake']]) {
    await pressSide((strongest(mine(cat).sides) + 1) % 6);
    await press(name);
    const t = mine(cat), k = strongest(t.sides);
    assert.ok(text().includes(`마신 ${name} ${n}개 기준`) && text().includes(likeOf(k, cat)) && flat(text()).includes(flat(say(t))), text());
    assert.deepEqual([typeName(), picked(), shots()], [typeOf(t), k, wanted(t, k)]);
  }
  await left(TASTED.slice(0, 6));
  assert.ok(text().includes('마신 술 6개 기준'), `고른 주종의 기록을 다 지우면 전체로: ${text()}`);
  await left(TASTED);
  await press('사케'); await press('전체');
  assert.ok(text().includes('마신 술 10개 기준'), text());
  await left(TASTED.slice(0, 6));
  assert.ok(!button('전체') && !button('위스키'), '한 주종뿐이면 고를 것이 없다');
});

test('좋아요한 술이 셋이 되면 그 술들로 보고, 취향의 이름도 그 자리에서 바뀐다', async () => {
  await open(WHISKIES);
  await like(THREE.slice(0, 2));
  assert.equal(card().accessibilityLabel, `내 취향, ${name([])}`, '둘로는 모자란다');
  await like(THREE);
  assert.equal(card().accessibilityLabel, `내 취향, ${name(THREE)}`);
  await press(card().accessibilityLabel);
  assert.deepEqual([typeName(), text().includes('좋아요한 술 3개 기준')], [name(THREE), true]);
});

test('목록에서 좋아요를 끄는 동안에는 밑에 깔린 카드가 그대로고, 돌아오면 바뀌어 있다', async () => {
  await open(WHISKIES);
  await like(THREE);
  await press('좋아요 3');
  await press(`${displayName(WHISKIES.find((r) => r.id === THREE[2]))} 좋아요`);
  assert.ok(text().includes('좋아요한 술 2개') && text().includes(name(THREE)) && findProps((p) => p.accessibilityLabel === '좋아요 3'), text());
  await press('← 프로필');
  assert.deepEqual([card().accessibilityLabel, !!button('좋아요 2')], [`내 취향, ${name([])}`, true]);
});

test('사진을 누르면 상세가 열리고, 닫으면 보던 내 취향이다. 상세에서 좋아요를 끄는 동안에는 그대로고, 돌아오면 바뀌어 있다', async () => {
  await openTaste(WHISKIES, THREE);
  const [first] = showing(tasteOf(ownOf(WHISKIES), liked(THREE)), picked());
  await press(displayName(first));
  assert.deepEqual([opened(), at()], [['detail', first.id, null], ['acct', 'taste']]);
  await like(THREE.slice(2), false);
  assert.deepEqual([typeName(), text().includes('좋아요한 술 3개 기준')], [name(THREE), true]);
  await act(async () => { get().set({ page: null }); }); await settle();
  assert.deepEqual([at(), typeName(), text().includes('마신 술 8개 기준')], [['acct', 'taste'], name([]), true], text());
});

test('그 맛이 나는 내 술이 없으면 없다고 한다', async () => {
  await openTaste(some(400, 'beer').map(drink).filter((r) => showing(tasteOf(ownOf([r]), {}), 5).length === 0).slice(0, 3));
  await pressSide(5);
  assert.ok(text().includes('아직 이런 맛의 술은 만나지 않았어요'), text());
});

test('카드의 육각형은 보통에서 내 모양으로 벌어진다. 누르면 그 모양 그대로 이어지고, 주종을 바꾸면 앞의 모양에서 바뀐다. 동작 줄이기면 바로', async (t) => {
  let clock = 1_000_000, queue = [], moves = [];
  const now = Date.now, { timing } = Animated, frames = async (ms) => { for (let i = 0; i < ms / 16 && queue.length; i++) { clock += 16; const l = queue; queue = []; await act(async () => { l.forEach((f) => f()); }); } };
  Date.now = () => clock;
  Object.assign(globalThis, { requestAnimationFrame: (f) => queue.push(f), cancelAnimationFrame: () => { queue = []; } });
  Animated.timing = (v, to) => { moves.push(to); return timing(v, to); };
  t.after(() => { Date.now = now; Animated.timing = timing; delete globalThis.requestAnimationFrame; delete globalThis.cancelAnimationFrame; reduce(true); });
  reduce(false);
  await open();
  assert.ok(close(lengths(), SIDES.map(() => 0.5)), `보통에서 시작한다: ${lengths()}`);
  await frames(1200);
  assert.ok(close(lengths(), want(mine())) && queue.length === 0, `${lengths()} ≠ ${want(mine())}`);
  moves = [];
  await press(card().accessibilityLabel);
  assert.deepEqual([lengths(), queue.length], [want(mine()), 0], '카드에서 본 모양 그대로');
  const away = moves.find((m) => m.toValue === 0).duration, wait = Math.max(...moves.map((m) => m.delay ?? 0));
  assert.ok(away < 160 && wait > away / 2, `카드가 거의 다 물러난 다음에 떠오른다 — 육각형이 두 겹으로 보이지 않게: ${away}, ${wait}`);
  const fills = allProps((p) => p.points && p.fill?.startsWith('url(')).map((p) => p.fill), paints = allProps((p) => p.children?.props?.gradientUnits).map((p) => `url(#${p.children.props.id})`);
  assert.ok(fills.length === 2 && fills[0] !== fills[1] && fills.join() === paints.join(), `웹에서는 같은 이름의 색이 둘이면 앞의 것만 쓴다: ${fills} ${paints}`);
  await press('사케');
  await frames(16);
  assert.ok(lengths().every((x, k) => Math.abs(x - want(mine())[k]) < 0.1), `앞의 모양에서 시작한다: ${lengths()} ≠ ${want(mine())}`);
  await frames(1200);
  assert.ok(close(lengths(), want(mine('sake'))) && queue.length === 0, `${lengths()} ≠ ${want(mine('sake'))}`);
  reduce(true);
  await press('위스키');
  assert.ok(close(lengths(), want(mine('whisky'))));
});

test('점수표에 없는 술도 리뷰에서 맛을 매기면 내 취향에 들어온다. 그 리뷰를 지우면 볼 것이 없어 닫힌다', async () => {
  const odd = { id: 'user:x', n: '아무도 모르는 술', cat: 'whisky', cl: 'light', abv: null, iso: null, at: 1 };
  const rate = async (scores) => { await act(async () => { keepRating(odd.id, scores && { scores }); }); await settle(); };
  await open([odd]);
  assert.ok(!card() && text().includes('리뷰에서 맛을 매기면'), text());
  await rate(Object.fromEntries(FLAVOR_AXES.map((a) => [a, a === 'sweet' ? 9 : 4])));
  await press(card().accessibilityLabel);
  assert.deepEqual([at(), shots(), !!button(odd.n)], [['acct', 'taste'], [], true]);
  await rate(null);
  assert.deepEqual([at(), card(), text().includes('리뷰에서 맛을 매기면')], [['acct', null], null, true], text());
});

// ── 나다운 술과 의외인 술 ──
test('내 취향에는 위에서부터 무엇을 보았는지, 취향의 이름, 그래프, 주종, 그 맛이 나는 술, 나다운 술 차례로 놓인다', async () => {
  await openTaste(TASTED, TASTED.slice(0, 3).map((r) => r.id));
  const said = text().slice(text().lastIndexOf('내 취향')), places = ['내 취향', '좋아요한 술 3개 기준', typeName(), '평균', '전체', likeOf(picked(), null), '가장 나다운 한 병', '← 프로필'].map((s) => said.indexOf(s));
  assert.ok(places.every((x, i) => x >= 0 && (!i || x > places[i - 1])), `${places.join()} ${said}`);
});

test('할 말이 없는 것은 놓지 않는다', async () => {
  await openTaste(TASTED.slice(0, 1));
  assert.ok(!text().includes('나다운') && !text().includes('의외인'), text());
  await left([]); await settle();
  assert.ok(at()[1] === null && !card() && !text().includes('내 취향') && !button('배지 0'), `기록을 모두 지우면 닫힌다: ${text()}`);
});

test('좋아요한 술이 셋이 되면 나다운 술과 의외인 술이 나타난다. 누르면 그 술이 열린다', async () => {
  const list = [...some(5, 'whisky'), ...some(3, 'sake'), ...some(3, 'beer')].map(drink);
  const want = (ids) => pairOf(tasteOf(ownOf(list), liked(ids))), ids = list.map((r) => r.id), all = ids.flatMap((a, i) => ids.slice(i + 1).flatMap((b, j) => ids.slice(i + j + 2).map((c) => [a, b, c])));
  const [three, alone] = [all.find((l) => want(l)?.odd), all.find((l) => want(l) && !want(l).odd)], row = (title, r) => `${title}, ${displayName(r)}`;
  await openTaste(list, three.slice(0, 2));
  assert.ok(!text().includes('나다운'), '둘로는 모자란다');
  await like(three);
  const { like: near, odd } = want(three);
  assert.ok(button(row('가장 나다운 한 병', near)), text());
  await press(row('가장 의외인 한 병', odd));
  assert.deepEqual(opened(), ['detail', odd.id, null]);
  await act(async () => { get().set({ page: null }); });
  await like(three, false);
  await like(alone);
  assert.ok(button(row('가장 나다운 한 병', want(alone).like)) && !text().includes('의외인'), `다 닮았으면 나다운 술만 놓는다: ${text()}`);
});

test('영어로도 같은 것을 읽는다', async () => {
  setLang('en');
  await open();
  await like(TASTED.slice(0, 3).map((r) => r.id));
  assert.ok(button('Liked 3') && text().includes('Guest'), text());
  await act(async () => { seen((p) => p.onPress && p.accessibilityLabel?.startsWith('My taste, ')).onPress(); }); await settle();
  assert.ok(flat(text()).includes('My taste 3 drinks you liked') && button('Whisky') && text().includes('Most like me') && button('← Profile'), text());
});

// ── 배지 ──
const rec = (id) => ({ id, n: id, cat: 'whisky', cl: 'sherry', abv: 43, iso: '826', at: 1 });
test('배지 — 다음 배지는 많이 온 것부터, 받은 배지는 그 아래. 저마다 어떻게 받는지 적혀 있다', async () => {
  await open(Array.from({ length: 4 }, (_, i) => rec(`s${i}`)));
  const { quests, questDone } = computeQuestData(), next = quests.filter((q) => !q.done), got = quests.filter((q) => q.done), at = (s) => text().indexOf(s);
  await press(`배지 ${questDone}`);
  assert.ok(questDone > 0 && next.length > 1 && text().includes(`7개 중 ${questDone}개를 받았어요`), text());
  for (const q of next) assert.ok(findProps((p) => p.accessible && p.accessibilityLabel === `${q.name}, ${q.d}, ${q.cur} / ${q.max}`), q.name);
  for (const q of got) assert.ok(findProps((p) => p.accessible && p.accessibilityLabel === `${q.name}, ${q.d}, 받음`), q.name);
  assert.ok(at('다음 배지') < at('셰리 순례자') && at('셰리 순례자') < at('세계 탐험가') && at('세계 탐험가') < at('받은 배지') && at('받은 배지') < at('첫 번째 별'), text());
  await press('← 프로필');
  assert.deepEqual([get().st.shelf, get().st.tab, !!button(`배지 ${questDone}`)], [null, 'acct', true]);
});
