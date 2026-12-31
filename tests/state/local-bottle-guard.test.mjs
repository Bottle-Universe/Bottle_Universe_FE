// 로컬 전용 바틀(user:web_<sha256>, user:*) 서버 요청 차단 및 중립 안내 UI 회귀 테스트.
// 로그인 상태에서 user:web_* 바틀로 우주 카드(UniverseScreen)와 상세(DetailScreen)를 열었을 때
//  1) 해당 id 를 포함한 네트워크 요청이 0건임을 검증 (GET /v1/products/{id}*, /reviews/me, /reviews, /v1/users/me/products/{id} 등 전부 0건)
//  2) 오류 문구('리뷰를 쓸 수 없어요' 등) 대신 한/영 중립 안내를 표시하고 리뷰 작성·저장 버튼을 숨김을 검증
// 실행: npm run test:state
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { mockFetch, reply, loginBody } from '../auth/helpers.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import { Platform } from '../auth/stubs/react-native.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';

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
const { db } = await import('../../src/data/db.ts');
const { setSession, clearSession } = await import('../../src/auth/session.ts');
const { setLang } = await import('../../src/i18n/index.ts');

const { default: UniverseScreen } = await import('../../src/screens/UniverseScreen.tsx?flags=pub0,desc0');
const { default: DetailScreen } = await import('../../src/screens/DetailScreen.tsx?flags=pub0,desc0');
const { default: DetailScreenPubOn } = await import('../../src/screens/DetailScreen.tsx?flags=pub1,desc0');

const WEB_ID = 'user:web_9f86d081884c7d659a2feaa0c55ad015';
const ENCODED_WEB_ID = encodeURIComponent(WEB_ID);
const NEUTRAL_KO = '이 바틀은 이 기기에만 저장돼요. 계정 동기화와 리뷰는 지원하지 않아요.';
const NEUTRAL_EN = 'Saved on this device only. Account sync and reviews aren’t available for this bottle.';

let root = null;
let container = null;

async function unmount() {
  if (root) {
    await act(async () => { root.unmount(); });
    root = null;
    container = null;
  }
}

function requestsContainingLocalId(calls) {
  return calls.filter((c) => {
    const raw = `${c.url || ''} ${c.path || ''}`;
    return raw.includes(WEB_ID) || raw.includes(ENCODED_WEB_ID) || raw.includes('user:web_') || raw.includes('user%3Aweb_');
  });
}

beforeEach(async () => {
  Platform.OS = 'ios';
  setLang('ko');
  await clearSession();
  secure.__reset();
  asyncStore.__reset();
  BU.resetTasted([]);
});

afterEach(async () => {
  await unmount();
  BU.resetTasted([]);
  setLang('ko');
});

test('로그인 상태에서 user:web_* 바틀로 우주 카드와 상세를 열어도 해당 id 포함 네트워크 요청 0건 + 중립 안내(한/영)', async () => {
  const session = await setSession(loginBody());
  const uid = session.user.id;
  await db.setProfile({ name: 'BottleFriend', email: 'friend@example.com', joined: Date.now(), sub: uid });

  const webBottle = {
    id: WEB_ID,
    iso: '410',
    cat: 'whisky',
    cl: 'light',
    abv: 46,
    n: 'Ki One Batch 1 (Web)',
    at: Date.now(),
    sub: 'Single Malt Whisky',
    rg: 'Namyangju',
  };
  await db.setTasted(uid, [webBottle]);

  const calls = mockFetch(async (req) => {
    if (req.path === '/v1/auth/me') return reply(200, session.user);
    if (req.path === '/v1/users/me/products' || req.path.startsWith('/v1/users/me/products?')) {
      return reply(200, { items: [], next_cursor: null });
    }
    return reply(404, { error: { code: 'product_not_found' } });
  });

  async function mountAndSelect(Comp, patch, lang) {
    setLang(lang);
    let api;
    function Driver() {
      api = useBU();
      return React.createElement(Comp);
    }
    container = fakeDoc.createElement('div');
    root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(BUProvider, null, React.createElement(Driver)));
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await act(async () => {
      BU.addTastedRec(webBottle);
      api.set({ introOn: false, authReady: true, ...patch, dataVersion: api.st.dataVersion + 1 });
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    return collectText(container);
  }

  // 1) 우주 카드(한국어)
  const uniKo = await mountAndSelect(UniverseScreen, { sel: WEB_ID }, 'ko');
  assert.ok(uniKo.includes('Ki One Batch 1 (Web)'));
  assert.ok(uniKo.includes(NEUTRAL_KO), '우주 카드 한국어 중립 안내 표시');
  assert.ok(uniKo.includes('자세히') && !uniKo.includes('리뷰 쓰기'), '로컬 전용 바틀은 리뷰 쓰기 버튼 숨김');
  assert.ok(!uniKo.includes('리뷰를 쓸 수 없어요'), '오류 문구 비노출');
  await unmount();

  // 2) 우주 카드(영어)
  const uniEn = await mountAndSelect(UniverseScreen, { sel: WEB_ID }, 'en');
  assert.ok(uniEn.includes(NEUTRAL_EN), '우주 카드 영어 중립 안내 표시');
  assert.ok(uniEn.includes('Details') && !uniEn.includes('Write a review'));
  await unmount();

  // 3) 상세 화면(한국어, reviewIntent='add' 로 진입해도 ReviewSheet 를 열지 않음)
  const detKo = await mountAndSelect(DetailScreen, { detailId: WEB_ID, page: 'detail', reviewIntent: 'add' }, 'ko');
  assert.ok(detKo.includes('Ki One Batch 1 (Web)'));
  assert.ok(detKo.includes(NEUTRAL_KO), '상세 한국어 중립 안내 표시');
  assert.ok(!detKo.includes('☆ 저장'), '상세 관심 저장 버튼 숨김');
  assert.ok(!detKo.includes('리뷰를 쓸 수 없어요'), '404 오류 문구 비노출');
  assert.ok(!detKo.includes('리뷰 쓰기') && !detKo.includes('어떤 맛을 느꼈나요?'), '상세 리뷰 작성 버튼 숨김, ReviewSheet 미오픈');
  await unmount();

  // 4) 상세 화면(영어 + PUBLIC_REVIEWS_ENABLED=true 여도 user:web_* 요청 0건)
  const detEn = await mountAndSelect(DetailScreenPubOn, { detailId: WEB_ID, page: 'detail' }, 'en');
  assert.ok(detEn.includes(NEUTRAL_EN), '상세 영어 중립 안내 표시');
  assert.ok(!detEn.includes('Write a review'));
  assert.ok(!detEn.includes('☆ Save'));
  assert.ok(!detEn.includes('Reviews are not available for this bottle yet.'));
  await unmount();

  // 5) 전 과정에서 user:web_* id 를 포함한 네트워크 요청이 0건이어야 함
  const leaked = requestsContainingLocalId(calls);
  assert.deepEqual(
    leaked.map((c) => `${c.method} ${c.path}`),
    [],
    '로그인 상태에서 user:web_* id 가 어떤 요청 URL 에도 들어가면 안 됨',
  );
});
