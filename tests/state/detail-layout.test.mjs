// 바틀 상세 화면 구성 — 섹션 순서, 접기·펼치기, 미시음 가림. 실행: npm run test:state
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { mockFetch, reply } from '../auth/helpers.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import { Platform } from '../auth/stubs/react-native.mjs';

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
const { BUProvider, useBU } = await import('../../src/state/store.tsx');
const { BU } = await import('../../src/data/bottles.ts');
const { clearSession } = await import('../../src/auth/session.ts');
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
  const Host = () => { ctx = useBU(); return ctx.st.page === 'detail' ? React.createElement(DetailScreen) : null; };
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
const serve = (over = {}) => mockFetch(async (req) => {
  paths.push(req.path);
  if (over[req.path]) return over[req.path]();
  if (req.path === `/v1/products/${ID}`) return reply(200, PRODUCT);
  if (req.path === `/v1/products/${ID}/flavor`) return reply(200, FLAVOR);
  if (req.path === `/v1/products/${ID}/recommendations`) return reply(200, RECS);
  return reply(404, { error: { code: 'not_found' } });
});
const taste = () => BU.resetTasted([{ id: ID, iso: '826', cat: 'beer', cl: 'belgian', abv: 9.5, n: 'Westmalle Tripel', at: Date.now(), radar: RADAR }]);

beforeEach(async () => { Platform.OS = 'ios'; setLang('ko'); paths = []; await clearSession(); secure.__reset(); asyncStore.__reset(); });
afterEach(async () => { if (root) await act(async () => { root.unmount(); }); root = null; BU.resetTasted([]); });

test('섹션 순서: 내 리뷰 → 향미 → 기본 정보 → 비슷한 바틀 → 지구본에서 보기', async () => {
  serve();
  const ctx = await mount({});
  taste();
  await act(async () => { ctx.set({ detailId: ID }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  const t = text();
  const at = ['Westmalle Tripel', '내 리뷰', '전체 보기', '기본 정보', '비슷한 바틀', '지구본에서 보기', '시음 기록에서 지우기'].map((s) => t.indexOf(s));
  assert.ok(at.every((v) => v >= 0), JSON.stringify(at));
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
  for (const s of ['United Kingdom', 'Antwerp', 'Belgian Tripel']) assert.ok(t.slice(at[3], at[4]).includes(s), `기본 정보에 ${s}`);
});

test('향미는 강한 순 5개, 비슷한 바틀은 3개만 보이고 펼치면 모두 보인다. 다른 바틀로 옮기면 다시 접힌다', async () => {
  serve();
  const ctx = await mount({});
  taste();
  await act(async () => { ctx.set({ detailId: ID }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  const label = (i) => AXIS_INFO[FLAVOR_AXES[i]].label;
  assert.ok(text().includes('7.0') && text().includes(label(4)));
  assert.ok(!text().includes('6.5'), '여섯 번째부터는 접힌다');
  assert.ok(text().includes('Similar 3') && !text().includes('Similar 4'));
  await pressRight('향미', '전체 보기');
  await pressRight('비슷한 바틀', '더 보기');
  assert.ok(text().includes('6.5') && text().includes(label(14)));
  assert.ok(text().includes('Similar 5'));
  await pressRight('향미', '접기');
  assert.ok(!text().includes('6.5'));
  await act(async () => { ctx.set({ detailId: 'whisky_other' }); });
  await act(async () => { ctx.set({ detailId: ID }); });
  await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
  assert.ok(!text().includes('Similar 4'), '다시 열면 접힌 상태');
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

test('주종·시음은 한 번만: 서버 주종 원문이 부제에 겹치지 않고, 시음일은 한 줄, 원산지·지역은 한 줄', async () => {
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
  assert.ok(t.includes('United Kingdom · Antwerp'), '원산지·지역 한 줄');
  assert.ok(!t.includes('지역'), '지역 줄은 따로 없음');
});
