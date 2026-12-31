// 바틀 상세 화면 구성 — 섹션 순서, 접기·펼치기, 미시음 가림. 실행: npm run test:state
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { loginBody, mockFetch, reply } from '../auth/helpers.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import { Animated, BackHandler, Platform } from '../auth/stubs/react-native.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';

// 최소 DOM 환경 (텍스트 노드 수집 지원)
class FakeNode {}
class FakeElement extends FakeNode {}
globalThis.Node = FakeNode;
globalThis.Element = FakeElement;
globalThis.HTMLElement = FakeElement;
globalThis.HTMLIFrameElement = class extends FakeElement {};

function makeEl(tag) {
  const el = Object.assign(new FakeElement(), {
    nodeType: 1,
    tagName: tag.toUpperCase(),
    nodeName: tag.toUpperCase(),
    childNodes: [],
    children: [],
    style: {},
    ownerDocument: null,
    _text: '',
    appendChild(c) { this._text = ''; this.childNodes.push(c); c.parentNode = this; return c; },
    removeChild(c) { this.childNodes = this.childNodes.filter((x) => x !== c); c.parentNode = null; return c; },
    insertBefore(c, ref) {
      this._text = '';
      const idx = this.childNodes.indexOf(ref);
      if (idx >= 0) this.childNodes.splice(idx, 0, c);
      else this.childNodes.push(c);
      c.parentNode = this;
      return c;
    },
    addEventListener() {},
    removeEventListener() {},
    setAttribute() {},
    removeAttribute() {},
  });
  Object.defineProperty(el, 'textContent', {
    get() { return this._text; },
    set(v) { this.childNodes = []; this._text = v == null ? '' : String(v); },
  });
  return el;
}

const fakeDoc = {
  nodeType: 9,
  documentElement: makeEl('html'),
  body: makeEl('body'),
  activeElement: null,
  createElement: (t) => { const e = makeEl(t); e.ownerDocument = fakeDoc; return e; },
  createTextNode: (t) => ({ nodeType: 3, nodeValue: String(t), ownerDocument: fakeDoc }),
  createComment: (t) => ({ nodeType: 8, nodeValue: String(t), ownerDocument: fakeDoc }),
  createElementNS: (_ns, t) => { const e = makeEl(t); e.ownerDocument = fakeDoc; return e; },
  addEventListener() {},
  removeEventListener() {},
};
fakeDoc.documentElement.ownerDocument = fakeDoc;
fakeDoc.body.ownerDocument = fakeDoc;
globalThis.window = globalThis;
globalThis.document = fakeDoc;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function collectText(node) {
  if (!node) return '';
  if (node.nodeType === 3) return node.nodeValue || '';
  const parts = [];
  if (node._text) parts.push(node._text);
  for (const child of node.childNodes || []) parts.push(collectText(child));
  return parts.join(' ');
}

const { createRoot } = await import('react-dom/client');
const { clearKept } = await import('../../src/catalog/kept.ts');
const { BUProvider, useBU } = await import('../../src/state/store.tsx');
const { BU } = await import('../../src/data/bottles.ts');
const { clearSession, setSession } = await import('../../src/auth/session.ts');
const { setLang } = await import('../../src/i18n/index.ts');
const { FLAVOR_AXES, AXIS_INFO } = await import('../../src/reviews/axes.ts');
const { default: DetailScreen } = await import('../../src/screens/DetailScreen.tsx?flags=pub0,desc0');

const ID = 'beer_layout_test';
const PRODUCT = { id: ID, name: 'Westmalle Tripel', category: '맥주', style: 'Belgian Tripel', vintage: null, abv: 9.5, origin: { country: '영국', iso: '826', name_en: 'United Kingdom', region: 'Antwerp' }, is_active: true };
const FLAVOR = { axes: FLAVOR_AXES.map((axis, i) => ({ axis, average: 9 - i * 0.5, count: 3 })), review_count: 3, user_review_count: 3, ai_evaluation_count: 0, min_user_reviews: 3, insufficient_reviews: false, includes_ai: false };
const RECS = { status: 'ok', base: { known_axes: 15 }, items: [1, 2, 3, 4, 5].map((i) => ({ product: { id: `whisky_similar_${i}`, name: `Similar ${i}`, category: '위스키' }, similarity: 0.95 - i * 0.03, common_axes: 8, cross_category: false, reasons: [] })) };
const RADAR = [3, 2, 1, 3, 0, 2];

let root = null; let container = null; let paths = [];
const mount = async (patch) => {
  let ctx = null;
  const Host = () => { ctx = useBU(); return ctx.st.page === 'detail' ? React.createElement(DetailScreen, { key: ctx.st.detailId }) : null; }; // 앱(Pages)처럼 바틀마다 새 화면
  container = fakeDoc.createElement('div');
  root = createRoot(container);
  await act(async () => { root.render(React.createElement(BUProvider, null, React.createElement(Host))); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  await act(async () => { ctx.set({ page: 'detail', ...patch }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  return ctx;
};
const text = () => collectText(container);
// 라벨이 붙은 SectionHeader 버튼을 누른다
const pressRight = async (title, right) => {
  const key = Object.keys(container).find((k) => k.startsWith('__reactContainer$'));
  let hit = null;
  const visit = (f) => { if (!f || hit) return; const p = f.memoizedProps; if (p?.title === title && p?.onRight) hit = p; visit(f.child); visit(f.sibling); };
  visit(container[key].stateNode.current);
  assert.equal(hit?.right, right, `${title} 버튼`);
  await act(async () => { hit.onRight(); });
};
// 접근성 이름으로 누를 수 있는 요소를 찾아 누른다(⋯ 메뉴 등)
const pressLabel = async (label) => {
  const key = Object.keys(container).find((k) => k.startsWith('__reactContainer$'));
  let hit = null;
  const visit = (f) => { if (!f || hit) return; const p = f.memoizedProps; if (p?.accessibilityLabel === label && p?.onPress) hit = p; visit(f.child); visit(f.sibling); };
  visit(container[key].stateNode.current);
  assert.ok(hit, `${label} 버튼`);
  await act(async () => { hit.onPress(); });
};
const serve = (over = {}) => mockFetch(async (req) => {
  paths.push(req.path);
  if (over[req.path]) return over[req.path](req);
  if (req.path === `/v1/products/${ID}`) return reply(200, PRODUCT);
  if (req.path === `/v1/products/${ID}/flavor`) return reply(200, FLAVOR);
  if (req.path === `/v1/products/${ID}/recommendations`) return reply(200, RECS);
  return reply(404, { error: { code: 'not_found' } });
});
const taste = () => BU.resetTasted([{ id: ID, iso: '826', cat: 'beer', cl: 'belgian', abv: 9.5, n: 'Westmalle Tripel', at: Date.now(), radar: RADAR }]);

beforeEach(async () => { Platform.OS = 'ios'; setLang('ko'); paths = []; await clearSession(); secure.__reset(); asyncStore.__reset(); await clearKept(); });
afterEach(async () => { if (root) await act(async () => { root.unmount(); }); root = null; BU.resetTasted([]); });

test('섹션 순서: 내 리뷰 → 향미 → 기본 정보 → 비슷한 바틀. 지구본·시음 취소는 아래에 없다', async () => {
  serve();
  const ctx = await mount({});
  taste();
  await act(async () => { ctx.set({ detailId: ID }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  const t = text();
  const at = ['Westmalle Tripel', '내 리뷰', '전체 보기', '기본 정보', '비슷한 바틀'].map((s) => t.indexOf(s));
  assert.ok(at.every((v) => v >= 0), JSON.stringify(at));
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
  // 나라는 위쪽 줄(누르면 지구본)에만, 기본 정보에는 지역만. 한국어 화면에서 영어 스타일명은 숨긴다
  assert.ok(t.slice(0, at[0]).includes('United Kingdom'), '위쪽 나라 이름');
  assert.ok(t.slice(at[3], at[4]).includes('Antwerp') && !t.slice(at[3], at[4]).includes('United Kingdom'), '기본 정보는 지역만');
  assert.ok(!t.includes('Belgian Tripel'), '영어 스타일명 숨김');
  for (const gone of ['지구본에서 보기', '시음 기록에서 지우기']) assert.ok(!t.includes(gone), gone);
  assert.ok(t.includes('⋯'), '⋯ 메뉴');
});

test('향미는 강한 순 5개(세기 표현), 펼치면 모두. 비슷한 바틀은 가로 카드로 모두. 다른 바틀로 옮기면 다시 접힌다', async () => {
  serve();
  const ctx = await mount({});
  taste();
  await act(async () => { ctx.set({ detailId: ID }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  const label = (i) => AXIS_INFO[FLAVOR_AXES[i]].label;
  assert.ok(text().includes(label(4)) && text().includes('꽤 달콤'), '다섯 번째까지 + 세기 표현');
  assert.ok(!text().includes(label(5)), '여섯 번째부터는 접힌다');
  for (const i of [1, 2, 3, 4, 5]) assert.ok(text().includes(`Similar ${i}`), `비슷한 바틀 ${i}`);
  assert.ok(text().includes('92%'), '유사도');
  await pressRight('향미', '전체 보기');
  assert.ok(text().includes(label(5)) && text().includes(label(14)));
  await pressRight('향미', '접기');
  assert.ok(!text().includes(label(5)));
  await pressRight('향미', '전체 보기');
  await act(async () => { ctx.set({ detailId: 'whisky_other' }); });
  await act(async () => { ctx.set({ detailId: ID }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  assert.ok(!text().includes(label(5)), '다시 열면 접힌 상태');
});

test('서버 향미를 받지 못하면 앱의 육각 그래프를 바로 보여 주고, 미시음 바틀은 이름·향미를 가린 채 서버를 부르지 않는다', async () => {
  serve({ [`/v1/products/${ID}/flavor`]: () => reply(404, { error: { code: 'not_found' } }) });
  const ctx = await mount({});
  taste();
  await act(async () => { ctx.set({ detailId: ID }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  assert.ok(text().includes('스파이스'), '육각 그래프 축 이름');
  assert.ok(!text().includes('불러오는 중') && !text().includes('전체 보기'));

  paths = [];
  const id = 'whisky_masked_test';
  await act(async () => { ctx.set({ detailId: id, detailBottle: { id, n: 'Secret Bottle', iso: '826', cat: 'whisky', cl: 'peat', abv: 46, rg: 'Islay', radar: RADAR } }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  const t = text();
  assert.ok(t.includes('???') && t.includes('Islay') && t.includes('스캐너로 등록하기'));
  for (const hidden of ['Secret Bottle', '스파이스', '내 리뷰', '비슷한 바틀']) assert.ok(!t.includes(hidden), hidden);
  assert.deepEqual(paths.filter((p) => p.includes(id)), []);
});

test('비슷한 바틀은 아직 마시지 않았어도 이름과 정보를 모두 보여 준다. 거기서 또 비슷한 바틀로 넘어가도 그렇다', async () => {
  const [a, b] = ['whisky_similar_2', 'whisky_similar_4'], known = [a, b].flatMap((id) => [
    [`/v1/products/${id}`, () => reply(200, { ...PRODUCT, id, name: `Similar ${id.at(-1)}`, category: '위스키', variety: '버번', style: 'Bourbon', abv: 46, origin: { ...PRODUCT.origin, region: 'Islay' } })],
    [`/v1/products/${id}/flavor`, () => reply(200, FLAVOR)],
    [`/v1/products/${id}/recommendations`, () => reply(200, RECS)],
  ]);
  serve(Object.fromEntries(known));
  const ctx = await mount({});
  taste();
  await act(async () => { ctx.set({ detailId: ID }); });
  const wait = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  await wait();
  const card = (i) => findProps((p) => p?.onPress && p.accessibilityLabel?.startsWith(`Similar ${i},`)).accessibilityLabel;
  for (const [i, id] of [[2, a], [4, b]]) {
    await pressLabel(card(i)); await wait();
    const t = text();
    assert.ok(/위스키\s+·\s+United Kingdom\s+·\s+46% vol/.test(t) && t.includes('버번'), `나라와 도수, 스타일은 상품 정보에서: ${t}`);
    for (const shown of [`Similar ${i}`, 'Islay', '기록하기', AXIS_INFO[FLAVOR_AXES[0]].label, '비슷한 바틀']) assert.ok(t.includes(shown), `${shown}: ${t}`);
    assert.ok(!t.includes('???') && !t.includes('미시음') && !t.includes('스캐너로 등록하기'), t);
    assert.ok(paths.includes(`/v1/products/${id}/flavor`));
  }
});

test('이름: 앱 언어 이름 다음에 라벨의 원래 이름, 언어를 바꾸면 따라 바뀌고, 시음 전에는 세 이름을 모두 가린다', async () => {
  const names = { n: '獺祭', nk: '닷사이', ne: 'Dassai' };
  const id = 'sake_names_test';
  serve({
    [`/v1/products/${id}/recommendations`]: () => reply(200, { status: 'ok', base: {}, items: [{ product: { id: 'sake_similar', name: '久保田', name_ko: '쿠보타', name_en: 'Kubota', category: '사케' }, similarity: 0.9, reasons: [] }] }),
  });
  const ctx = await mount({});
  BU.resetTasted([{ id, iso: '392', cat: 'sake', cl: 'ginjo', abv: 16, ...names, at: Date.now() }]);
  await act(async () => { ctx.set({ detailId: id }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  const inOrder = (...words) => { const at = words.map((w) => text().indexOf(w)); assert.ok(at.every((v, i) => v >= 0 && (!i || v > at[i - 1])), `${words} → ${at}`); };
  inOrder('닷사이', '獺祭', '쿠보타', '久保田');
  assert.ok(!text().includes('Dassai') && !text().includes('Kubota'));
  setLang('en');
  await act(async () => { ctx.set({}); });
  inOrder('Dassai', '獺祭', 'Kubota', '久保田');
  assert.ok(!text().includes('닷사이') && !text().includes('쿠보타'));

  const secret = 'sake_masked_names';
  await act(async () => { ctx.set({ detailId: secret, detailBottle: { id: secret, ...names, iso: '392', cat: 'sake', cl: 'ginjo', abv: 16, rg: '야마구치현' } }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  assert.ok(text().includes('???'));
  for (const hidden of Object.values(names)) assert.ok(!text().includes(hidden), hidden);
});

test('주종·시음·나라는 한 번만: 서버 주종 원문이 부제에 겹치지 않고, 시음일은 한 줄, 나라는 위쪽 줄에만', async () => {
  serve();
  // sub = 서버 주종 원문("맥주") — 예전에는 부제 첫 칸에 들어가 윗줄 주종과 겹쳤다
  const ctx = await mount({});
  BU.resetTasted([{ id: ID, iso: '826', cat: 'beer', cl: 'belgian', abv: 9.5, n: 'Westmalle Tripel', sub: '맥주', at: new Date(2026, 11, 20, 12).getTime(), radar: RADAR }]);
  await act(async () => { ctx.set({ detailId: ID }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  const t = text();
  assert.ok(t.includes('벨지안 에일'), '부제는 스타일만');
  assert.ok(!t.includes('맥주 · 벨지안'), '부제에 주종이 다시 나오지 않음');
  assert.ok(!t.includes('시음함') && !t.includes('시음일'), '시음 표시는 날짜 줄 하나');
  assert.ok(/✦ 2026\D+12\D+20\D*시음/.test(t), t.slice(0, 200));
  assert.equal(t.split('United Kingdom').length - 1, 1, '나라는 한 번');
  assert.ok(t.includes('지역') && t.includes('Antwerp'), '기본 정보에는 지역');
});

test('⋯ 메뉴: 시음 기록에서 지우기 → 한 번 더 확인 → 지우면 상세가 닫힌다', async () => {
  serve();
  const ctx = await mount({});
  taste();
  await act(async () => { ctx.set({ detailId: ID }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  await pressLabel('더 보기');
  assert.ok(text().includes('시음 기록에서 지우기'));
  await pressLabel('메뉴 닫기');
  assert.ok(!text().includes('시음 기록에서 지우기'), '바깥을 누르면 닫힘');
  await pressLabel('더 보기');
  const key = Object.keys(container).find((k) => k.startsWith('__reactContainer$'));
  const find = (pred) => { let hit = null; const visit = (f) => { if (!f || hit) return; if (pred(f.memoizedProps)) hit = f.memoizedProps; visit(f.child); visit(f.sibling); }; visit(container[key].stateNode.current); return hit; };
  await pressLabel('시음 기록에서 지우기');
  assert.ok(text().includes('시음 기록에서 이 바틀을 지울까요?'), '확인 문구');
  const rm = find((p) => p?.label === '지우기' && p?.onPress);
  await act(async () => { rm.onPress(); });
  assert.equal(text().trim(), '', '상세가 닫힘');
  assert.ok(!BU.getTasted(ID), '시음 기록에서 빠짐');
});

// 이름 없이 props 모양으로 요소를 찾는다(닫기 막대·스크롤 영역 등)
const findProps = (pred) => {
  const key = Object.keys(container).find((k) => k.startsWith('__reactContainer$'));
  let hit = null;
  const visit = (f) => { if (!f || hit) return; if (pred(f.memoizedProps)) hit = f.memoizedProps; visit(f.child); visit(f.sibling); };
  visit(container[key].stateNode.current);
  return hit;
};

test('닫기 막대: 배경을 칠하지 않고 화면 위에 떠 있다. 내용이 밑으로 들어가면 흐림이 켜지고, 맨 위로 오면 꺼진다', async () => {
  serve();
  const ctx = await mount({});
  taste();
  await act(async () => { ctx.set({ detailId: ID }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  const bar = () => findProps((p) => p && typeof p === 'object' && 'scrolled' in p && typeof p.onPress === 'function');
  const scroll = findProps((p) => p?.onScroll && p?.contentContainerStyle);
  assert.equal(bar().scrolled, false);
  assert.equal(scroll.contentContainerStyle.paddingTop, 58 + 44 + 4, '내용은 막대 높이만큼 내려서 시작');
  await act(async () => { scroll.onScroll({ nativeEvent: { contentOffset: { y: 60 } } }); });
  assert.equal(bar().scrolled, true);
  await act(async () => { scroll.onScroll({ nativeEvent: { contentOffset: { y: 0 } } }); });
  assert.equal(bar().scrolled, false);
});

test('내 리뷰: 카드 대신 섹션 제목 + 수정 링크, 삭제는 ⋯ 메뉴의 리뷰 지우기 → 확인 → 지우면 다시 리뷰 쓰기 버튼', async () => {
  await setSession(loginBody());
  const scores = Object.fromEntries(FLAVOR_AXES.map((a) => [a, null]));
  FLAVOR_AXES.slice(0, 4).forEach((a, i) => { scores[a] = 3 + i; });
  let deleted = 0;
  serve({
    [`/v1/products/${ID}/reviews/me`]: (req) => {
      if (req.method === 'DELETE') { deleted += 1; return new Response(null, { status: 204 }); }
      if (deleted) return reply(404, { error: { code: 'review_not_found' } });
      return reply(200, {
        id: 'rev-1', product_id: ID, type: 'short', body: null, scores,
        analysis: { status: 'not_required', attempts: 0, error_code: null, analyzed_at: null },
        created_at: '2026-12-20T00:00:00Z', updated_at: '2026-12-20T00:00:00Z',
      });
    },
  });
  const ctx = await mount({ introOn: false, authReady: true, profile: { name: 'BottleFriend', email: 'a@b.com', joined: Date.now(), sub: 'user-uuid-1' } });
  taste();
  await act(async () => { ctx.set({ detailId: ID }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
  const t = text();
  assert.ok(t.includes('간단 리뷰') && t.includes('향미 4개를 평가했어요'), t.slice(0, 300));
  const header = findProps((p) => p?.title === '내 리뷰');
  assert.equal(header?.right, '수정', '제목 오른쪽 수정 링크');
  assert.ok(!t.includes('삭제'), '본문에는 삭제 버튼이 없다');

  await pressLabel('더 보기');
  assert.ok(text().includes('리뷰 지우기') && text().includes('시음 기록에서 지우기'));
  await pressLabel('리뷰 지우기');
  assert.ok(text().includes('이 바틀에 쓴 내 리뷰를 지울까요?'));
  const rm = findProps((p) => p?.label === '지우기' && p?.onPress);
  await act(async () => { rm.onPress(); await new Promise((r) => setTimeout(r, 30)); });
  assert.equal(deleted, 1, 'DELETE 한 번');
  const after = text();
  assert.ok(!after.includes('리뷰 지우기'), '메뉴가 닫힘');
  assert.ok(!after.includes('내 리뷰') && !after.includes('어떤 맛') && !after.includes('글로 쓰기'), '리뷰가 없으면 제목 없이 버튼 하나만');
  await act(async () => { findProps((p) => p?.label === '리뷰 쓰기' && p?.onPress).onPress(); });
  assert.ok(text().includes('어떤 맛을 느꼈나요?'), '버튼을 누르면 작성 창이 열린다');
  assert.ok(BU.getTasted(ID), '시음 기록은 그대로');
});

test('리뷰 작성 창: 열려 있는 동안만 Android 뒤로가기를 받는다. 물러나는 동안에 한 번 더 누른 것은 뒤의 화면 몫이다', async (t) => {
  const on = [], real = BackHandler.addEventListener, timing = Animated.timing;
  BackHandler.addEventListener = (_name, fn) => { on.push(fn); return { remove: () => on.splice(on.indexOf(fn), 1) }; };
  t.after(() => { BackHandler.addEventListener = real; Animated.timing = timing; });
  await setSession(loginBody());
  serve({ [`/v1/products/${ID}/reviews/me`]: () => reply(404, { error: { code: 'review_not_found' } }) });
  const ctx = await mount({ introOn: false, authReady: true, profile: { name: 'BottleFriend', email: 'a@b.com', joined: Date.now(), sub: 'user-uuid-1' } });
  taste();
  await act(async () => { ctx.set({ detailId: ID }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 60)); });
  const before = on.length;
  await act(async () => { findProps((p) => p?.label === '리뷰 쓰기' && p?.onPress).onPress(); });
  assert.equal(on.length, before + 1);
  Animated.timing = () => ({ start() {}, stop() {} }); // 물러나는 움직임을 붙들어 둔다
  await act(async () => { assert.equal(on.at(-1)(), true); });
  assert.ok(text().includes('어떤 맛을 느꼈나요?'), '아직 물러나는 중이다');
  assert.equal(on.length, before);
});

test('위쪽 배치: 사진이 없으면 병 그림, 있으면 같은 크기 칸에 사진. 사진을 누르면 크게 보고 닫는다', async () => {
  const IMG = 'https://img.test/bottle.jpg';
  let withPhoto = false;
  serve({ [`/v1/products/${ID}`]: () => reply(200, { ...PRODUCT, image_url: withPhoto ? IMG : null }) });
  const ctx = await mount({});
  taste();
  const slot = () => findProps((p) => p?.style?.width === 116 && p?.style?.height === 148);
  const photo = () => findProps((p) => p?.source === IMG && p?.onLoad);
  await act(async () => { ctx.set({ detailId: ID }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  assert.ok(slot(), '사진 없는 술의 그림 칸');
  assert.equal(photo(), null);

  withPhoto = true; await clearKept();
  await act(async () => { ctx.set({ detailId: 'whisky_wp_0274' }); });
  await act(async () => { ctx.set({ detailId: ID }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  assert.ok(slot(), '사진 있는 술도 같은 칸');
  const big = 'Westmalle Tripel 사진 크게 보기';
  assert.equal(findProps((p) => p?.accessibilityLabel === big), null, '사진이 뜨기 전에는 누를 수 없다');
  await act(async () => { photo().onLoad(); });
  await pressLabel(big);
  assert.equal(findProps((p) => p?.onRequestClose)?.visible, true);
  await pressLabel('사진 닫기');
  assert.equal(findProps((p) => p?.onRequestClose)?.visible, false);
  // 사진 주소가 깨졌으면 병 그림으로 돌아간다
  await act(async () => { photo().onError(); });
  assert.equal(photo(), null);
  assert.ok(slot());
});

test('서버 추천이 없으면 앱이 고른 바틀: 같은 스타일은 비슷한 바틀, 같은 스타일이 없으면 다른 주종 이름으로', async () => {
  serve({ [`/v1/products/${ID}/recommendations`]: () => reply(200, { status: 'insufficient_flavor_data', base: { known_axes: 0 }, items: [] }) });
  const ctx = await mount({});
  taste();
  await act(async () => { ctx.set({ detailId: ID }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  assert.ok(text().includes('비슷한 바틀') && text().includes('Chimay Grande Réserve (Blue)'), text().slice(-200));
  assert.ok(!text().includes('다른 맥주'));

  BU.resetTasted([{ id: 'beer_lager_test', iso: '203', cat: 'beer', cl: 'lager', abv: 4.4, n: 'Test Pils', at: Date.now() }]);
  await act(async () => { ctx.set({ detailId: 'beer_lager_test' }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  assert.ok(text().includes('다른 맥주') && !text().includes('비슷한 바틀'), text().slice(-200));
});
