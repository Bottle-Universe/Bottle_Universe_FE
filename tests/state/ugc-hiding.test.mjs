// 화면 렌더링 수준 UGC·상품 설명 비노출 회귀 테스트 (App Store 1.0 가이드라인 1.2 대응).
// 실제 React 컴포넌트(ProductInfo, DetailScreen, UniverseScreen)를 마운트해
//  - PUBLIC_REVIEWS_ENABLED / PRODUCT_DESCRIPTION_ENABLED 의 false / true 각각을 플래그 모듈 대체로 독립 검증
//  - 외부 고객 리뷰가 섞인 상품 설명(서버·번들·기기 저장 시음 기록)과 타인 공개 리뷰 원문이 렌더링 결과에 없음을 확인
//  - 본인 리뷰 본문과 구조화된 카탈로그 필드(이름·스타일·빈티지·원산지·도수)는 그대로 유지됨을 확인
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
const { db } = await import('../../src/data/db.ts');
const { setSession, clearSession } = await import('../../src/auth/session.ts');
const { setLang } = await import('../../src/i18n/index.ts');

// 플래그 모듈 대체로 false / true 조합을 각각 독립 로드
const { ProductInfo: ProductInfoOff } = await import('../../src/screens/DetailServerSections.tsx?flags=pub0,desc0');
const { ProductInfo: ProductInfoOn } = await import('../../src/screens/DetailServerSections.tsx?flags=pub0,desc1');
const { default: DetailScreenAllOff } = await import('../../src/screens/DetailScreen.tsx?flags=pub0,desc0');
const { default: DetailScreenDescOnOnly } = await import('../../src/screens/DetailScreen.tsx?flags=pub0,desc1');
const { default: DetailScreenAllOn } = await import('../../src/screens/DetailScreen.tsx?flags=pub1,desc1');
const { default: UniverseScreenDescOff } = await import('../../src/screens/UniverseScreen.tsx?flags=pub0,desc0');
const { default: UniverseScreenDescOn } = await import('../../src/screens/UniverseScreen.tsx?flags=pub0,desc1');
const { default: SettingsScreenAllOff } = await import('../../src/screens/SettingsScreen.tsx?flags=pub0,desc0');
const { default: SettingsScreenDescOn } = await import('../../src/screens/SettingsScreen.tsx?flags=pub0,desc1');
const { default: SettingsScreenPubOn } = await import('../../src/screens/SettingsScreen.tsx?flags=pub1,desc0');
const { default: SettingsScreenAllOn } = await import('../../src/screens/SettingsScreen.tsx?flags=pub1,desc1');

const BUNDLED_EXT_REVIEW = 'BUNDLED_EXT_REVIEW: Color: Rich and deep in amber character, clearly contains caramel';
const SERVER_EXT_REVIEW = 'SERVER_EXT_REVIEW: Aroma: Fruity with notes of pear and banana, curiously sweet';
const EXT_SOURCE = 'Master of Malt';
const OTHER_USER_NICK = 'StrangerTaster99';
const OTHER_USER_REVIEW = 'OTHER_USER_PUBLIC_REVIEW: Best whisky I ever bought at Duty Free';
const MY_OWN_REVIEW = 'MY_OWN_TASTING_NOTE: Clean honey, citrus peel and gentle oak finish';

const TEST_ID = 'jpwhisky_ext_review_test';
const TEST_ID_SERVER_ONLY = 'jpwhisky_server_desc_only';

let root = null;
let container = null;

async function unmount() {
  if (root) {
    await act(async () => { root.unmount(); });
    root = null;
    container = null;
  }
}

beforeEach(async () => {
  Platform.OS = 'ios';
  setLang('ko');
  await clearSession();
  secure.__reset();
  asyncStore.__reset();
  BU.resetTasted([]);
  mockFetch(async () => reply(404, { error: { code: 'not_found' } }));
});

afterEach(async () => {
  await unmount();
  BU.resetTasted([]);
  setLang('ko');
});

test('[상세 소개 ProductInfo] PRODUCT_DESCRIPTION_ENABLED=false 는 서버 상품 설명·출처를 숨기고, true 는 표시한다', async () => {
  const remote = {
    data: {
      id: TEST_ID,
      name: 'Hibiki Japanese Harmony',
      brand: 'Suntory',
      category: '위스키',
      country: 'Japan',
      region: 'Kyoto',
      abv: 43,
      imageUrl: null,
      nameOrig: null,
      variety: 'Blended Whisky',
      // 한국어 화면은 영어로만 된 스타일명을 숨기므로(styleShown) 한국어 원문으로 둔다
      style: '재패니즈 위스키',
      vintage: 2018,
      abvEstimated: false,
      origin: { country: 'Japan', iso: '392', nameEn: 'Japan', region: 'Kyoto' },
      description: SERVER_EXT_REVIEW,
      attributes: {},
      source: EXT_SOURCE,
      isActive: true,
      me: null,
    },
    loading: false,
    error: null,
    reload: () => {},
  };

  // 1) PRODUCT_DESCRIPTION_ENABLED=false → 구조화 필드(스타일·빈티지·원산지)만 보이고 설명·출처 원문은 비노출
  container = fakeDoc.createElement('div');
  root = createRoot(container);
  await act(async () => {
    root.render(React.createElement(ProductInfoOff, { remote }));
  });
  const offText = collectText(container);
  assert.ok(offText.includes('재패니즈 위스키'), '구조화 필드(style) 유지');
  assert.ok(offText.includes('2018'), '구조화 필드(vintage) 유지');
  assert.ok(offText.includes('Kyoto'), '구조화 필드(region) 유지');
  assert.ok(!offText.includes(SERVER_EXT_REVIEW), 'desc=false 에서 서버 description 비노출');
  assert.ok(!offText.includes(EXT_SOURCE), 'desc=false 에서 외부 source 비노출');
  await unmount();

  // 2) PRODUCT_DESCRIPTION_ENABLED=true → 설명·출처가 정상 렌더링
  container = fakeDoc.createElement('div');
  root = createRoot(container);
  await act(async () => {
    root.render(React.createElement(ProductInfoOn, { remote }));
  });
  const onText = collectText(container);
  assert.ok(onText.includes(SERVER_EXT_REVIEW), 'desc=true 에서 서버 description 노출');
  assert.ok(onText.includes(EXT_SOURCE), 'desc=true 에서 source 노출');
});

test('[시음 상세 DetailScreen] 플래그 false 시 기기·번들·서버 상품 설명과 타인 리뷰는 비노출·미요청, 본인 리뷰만 유지된다', async () => {
  const session = await setSession(loginBody());
  const uid = session.user.id;
  await db.setProfile({ name: 'BottleFriend', email: 'friend@example.com', joined: Date.now(), sub: uid });

  // 기기에 이미 저장된 시음 기록(외부 리뷰가 섞인 desc/src 포함)
  const tastedWithDesc = {
    id: TEST_ID,
    iso: '392',
    cat: 'whisky',
    cl: 'light',
    abv: 43,
    n: 'Hibiki Harmony Stored',
    at: Date.now(),
    sub: 'Japanese Whisky',
    rg: 'Kyoto',
    desc: BUNDLED_EXT_REVIEW,
    src: EXT_SOURCE,
  };
  // 로컬 desc 없이 서버 description 만 있는 바틀
  const tastedServerOnly = {
    id: TEST_ID_SERVER_ONLY,
    iso: '392',
    cat: 'whisky',
    cl: 'light',
    abv: 43,
    n: 'Yamazaki Server Desc Only',
    at: Date.now(),
    sub: 'Single Malt',
    rg: 'Osaka',
    desc: null,
    src: null,
  };
  await db.setTasted(uid, [tastedWithDesc, tastedServerOnly]);

  const makeMock = () => mockFetch(async (req) => {
    if (req.path === `/v1/products/${TEST_ID}` || req.path === `/v1/products/${TEST_ID_SERVER_ONLY}`) {
      const id = req.path.split('/').pop();
      return reply(200, {
        id,
        name: id === TEST_ID ? 'Hibiki Harmony Stored' : 'Yamazaki Server Desc Only',
        brand: 'Suntory',
        category: '위스키',
        style: 'Japanese Whisky',
        abv: 43,
        origin: { country: 'Japan', iso: '392', name_en: 'Japan', region: 'Kyoto' },
        description: SERVER_EXT_REVIEW,
        source: EXT_SOURCE,
        is_active: true,
      });
    }
    if (req.path.endsWith('/reviews/me')) {
      return reply(200, {
        id: 'my-rev-1',
        product_id: TEST_ID,
        type: 'long',
        body: MY_OWN_REVIEW,
        scores: { sweet: 7 },
        analysis: { status: 'succeeded', attempts: 1, error_code: null },
        updated_at: '2026-12-20T00:00:00Z',
      });
    }
    if (req.path.endsWith('/reviews')) {
      return reply(200, {
        items: [{
          id: 'pub-rev-1',
          product_id: TEST_ID,
          type: 'long',
          body: OTHER_USER_REVIEW,
          scores: { sweet: 8 },
          analysis: { status: 'succeeded', attempts: 1, error_code: null },
          author: { nickname: OTHER_USER_NICK },
          created_at: '2026-12-19T00:00:00Z',
          updated_at: '2026-12-19T00:00:00Z',
        }],
        next_cursor: null,
      });
    }
    if (req.path === '/v1/auth/me') return reply(200, session.user);
    if (req.path === '/v1/users/me/products' || req.path.startsWith('/v1/users/me/products?')) return reply(200, { items: [], next_cursor: null });
    return reply(404, { error: { code: 'not_found' } });
  });

  async function renderDetail(DetailComp, detailId) {
    let api;
    function Driver() {
      api = useBU();
      return React.createElement(DetailComp);
    }
    container = fakeDoc.createElement('div');
    root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(BUProvider, null, React.createElement(Driver)));
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await act(async () => {
      BU.addTastedRec(tastedWithDesc);
      BU.addTastedRec(tastedServerOnly);
      api.set({ detailId, page: 'detail', dataVersion: api.st.dataVersion + 1 });
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    return collectText(container);
  }

  // 1) pub0 + desc0 (로컬 desc 있는 바틀): 로컬 desc, 서버 desc, 출처, 타인 리뷰 모두 비노출 + 본인 리뷰는 표시
  const callsOff = makeMock();
  const txtOff = await renderDetail(DetailScreenAllOff, TEST_ID);
  assert.ok(txtOff.includes('Hibiki Harmony Stored'), '상품명 유지');
  assert.ok(txtOff.includes('Kyoto'), '원산지 지역 유지');
  assert.ok(txtOff.includes(MY_OWN_REVIEW), '본인 리뷰 본문은 유지');
  assert.ok(!txtOff.includes(BUNDLED_EXT_REVIEW), '기기/번들 desc 원문 비노출');
  assert.ok(!txtOff.includes(SERVER_EXT_REVIEW), '서버 description 원문 비노출');
  assert.ok(!txtOff.includes(EXT_SOURCE), '외부 출처 비노출');
  assert.ok(!txtOff.includes(OTHER_USER_NICK), '타인 작성자 닉네임 비노출');
  assert.ok(!txtOff.includes(OTHER_USER_REVIEW), '타인 공개 리뷰 본문 비노출');
  assert.equal(callsOff.filter((c) => c.path === `/v1/products/${TEST_ID}/reviews`).length, 0, '공개 리뷰 API 미호출');
  assert.ok(callsOff.some((c) => c.path === `/v1/products/${TEST_ID}/reviews/me`), '내 리뷰 API 는 정상 호출');
  await unmount();

  // 2) pub0 + desc0 (로컬 desc 없는 바틀 → 서버 ProductInfo 경로): 서버 description 역시 비노출
  makeMock();
  const txtServerOff = await renderDetail(DetailScreenAllOff, TEST_ID_SERVER_ONLY);
  assert.ok(txtServerOff.includes('Yamazaki Server Desc Only'));
  assert.ok(!txtServerOff.includes(SERVER_EXT_REVIEW), 'ProductInfo 경로 서버 description 비노출');
  assert.ok(!txtServerOff.includes(EXT_SOURCE));
  await unmount();

  // 3) pub0 + desc1: 서버 description 만 열리고 타인 공개 리뷰는 여전히 비노출·미요청
  const callsDescOnly = makeMock();
  const txtDescOnly = await renderDetail(DetailScreenDescOnOnly, TEST_ID_SERVER_ONLY);
  assert.ok(txtDescOnly.includes(SERVER_EXT_REVIEW), 'desc=true 시 서버 description 표시');
  assert.ok(!txtDescOnly.includes(OTHER_USER_REVIEW), 'pub=false 시 타인 리뷰 비노출 유지');
  assert.equal(callsDescOnly.filter((c) => c.path === `/v1/products/${TEST_ID_SERVER_ONLY}/reviews`).length, 0);
  await unmount();

  // 4) pub1 + desc1: 두 플래그 모두 true 면 로컬 desc, 출처, 타인 공개 리뷰, 본인 리뷰 모두 표시
  const callsAllOn = makeMock();
  const txtAllOn = await renderDetail(DetailScreenAllOn, TEST_ID);
  assert.ok(txtAllOn.includes(BUNDLED_EXT_REVIEW), 'desc=true 시 시음 상세 설명 표시');
  assert.ok(txtAllOn.includes(EXT_SOURCE), 'desc=true 시 출처 표시');
  assert.ok(txtAllOn.includes(OTHER_USER_NICK), 'pub=true 시 타인 닉네임 표시');
  assert.ok(txtAllOn.includes(OTHER_USER_REVIEW), 'pub=true 시 타인 리뷰 본문 표시');
  assert.ok(txtAllOn.includes(MY_OWN_REVIEW), '본인 리뷰 유지');
  assert.ok(callsAllOn.some((c) => c.path === `/v1/products/${TEST_ID}/reviews`), 'pub=true 시 공개 리뷰 API 호출');
});

test('[우주 카드 UniverseScreen] PRODUCT_DESCRIPTION_ENABLED=false 는 선택 카드에서 desc 스니펫을 숨기고, true 는 표시한다', async () => {
  const tasted = {
    id: TEST_ID,
    iso: '392',
    cat: 'whisky',
    cl: 'light',
    abv: 43,
    n: 'Hibiki Card Bottle',
    at: Date.now(),
    sub: 'Japanese Whisky',
    rg: 'Kyoto',
    desc: BUNDLED_EXT_REVIEW,
    src: EXT_SOURCE,
  };

  async function renderUniverseCard(UniverseComp) {
    let api;
    function Driver() {
      api = useBU();
      return React.createElement(UniverseComp);
    }
    container = fakeDoc.createElement('div');
    root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(BUProvider, null, React.createElement(Driver)));
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await act(async () => {
      BU.addTastedRec(tasted);
      api.set({ sel: TEST_ID, introOn: false, authReady: true, dataVersion: api.st.dataVersion + 1 });
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    return collectText(container);
  }

  // 1) PRODUCT_DESCRIPTION_ENABLED=false → 카드에 이름만 보이고(세부 종류는 상세에서 본다) desc 스니펫은 비노출
  const offText = await renderUniverseCard(UniverseScreenDescOff);
  assert.ok(offText.includes('Hibiki Card Bottle'), '우주 카드 상품명 표시');
  assert.ok(!offText.includes('Japanese Whisky'), '마신 술의 카드에는 세부 종류를 적지 않는다');
  assert.ok(!offText.includes('BUNDLED_EXT_REVIEW'), 'desc=false 에서 우주 카드 설명 스니펫 비노출');
  await unmount();

  // 2) PRODUCT_DESCRIPTION_ENABLED=true → 카드에 desc 스니펫 표시
  const onText = await renderUniverseCard(UniverseScreenDescOn);
  assert.ok(onText.includes('BUNDLED_EXT_REVIEW'), 'desc=true 에서 우주 카드 설명 스니펫 표시');
  await unmount();

  // 3) 지구본 미시음 카드(selMasked): desc=false 시 '설명/description' 문구 대신 중립 문구(한/영)
  async function renderGlobeMasked(UniverseComp, lang) {
    setLang(lang);
    let api;
    function Driver() {
      api = useBU();
      return React.createElement(UniverseComp);
    }
    container = fakeDoc.createElement('div');
    root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(BUProvider, null, React.createElement(Driver)));
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await act(async () => {
      api.set({ sel: 'whisky_wp_0281', uniMode: 'globe', introOn: false, authReady: true });
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    return collectText(container);
  }

  const maskedOffKo = await renderGlobeMasked(UniverseScreenDescOff, 'ko');
  assert.ok(maskedOffKo.includes('미시음 바틀 — 힌트를 보거나 시음해 잠금을 해제해 보세요'));
  assert.ok(!maskedOffKo.includes('설명으로 추리'));
  await unmount();

  const maskedOffEn = await renderGlobeMasked(UniverseScreenDescOff, 'en');
  assert.ok(maskedOffEn.includes('Untasted bottle — check hints or taste to unlock'));
  assert.ok(!maskedOffEn.includes('infer from the description'));
  await unmount();

  const maskedOnKo = await renderGlobeMasked(UniverseScreenDescOn, 'ko');
  assert.ok(maskedOnKo.includes('정체불명 바틀 — 설명으로 추리해 보세요'));
  await unmount();

  const maskedOnEn = await renderGlobeMasked(UniverseScreenDescOn, 'en');
  assert.ok(maskedOnEn.includes('Unknown bottle — infer from the description'));
});

test('[설정 SettingsScreen] 언어 설정 안내 문구가 PUBLIC_REVIEWS_ENABLED·PRODUCT_DESCRIPTION_ENABLED 에 맞춰 한/영으로 표시된다', async () => {
  async function renderSettings(SettingsComp, lang) {
    setLang(lang);
    container = fakeDoc.createElement('div');
    root = createRoot(container);
    await act(async () => {
      root.render(React.createElement(BUProvider, null, React.createElement(SettingsComp)));
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    return collectText(container);
  }

  const cases = [
    [SettingsScreenAllOff, 'ko', '바틀 이름은 한국어 이름이 있으면 한국어로, 없으면 원래 이름으로 보여요.', ['원문 그대로']],
    [SettingsScreenAllOff, 'en', 'Bottle names appear in English when available; otherwise you see the original name.', ['stay as they are']],
    [SettingsScreenDescOn, 'ko', '바틀 이름은 한국어 이름이 있으면 한국어로, 없으면 원래 이름으로 보여요. 설명은 원문 그대로 보여요.', ['설명·리뷰']],
    [SettingsScreenDescOn, 'en', 'Bottle names appear in English when available; otherwise you see the original name. Descriptions stay as they are.', ['reviews stay']],
    [SettingsScreenPubOn, 'ko', '바틀 이름은 한국어 이름이 있으면 한국어로, 없으면 원래 이름으로 보여요. 리뷰는 원문 그대로 보여요.', ['설명·리뷰']],
    [SettingsScreenPubOn, 'en', 'Bottle names appear in English when available; otherwise you see the original name. Reviews stay as they are.', ['Descriptions']],
    [SettingsScreenAllOn, 'ko', '바틀 이름은 한국어 이름이 있으면 한국어로, 없으면 원래 이름으로 보여요. 설명·리뷰는 원문 그대로 보여요.', []],
    [SettingsScreenAllOn, 'en', 'Bottle names appear in English when available; otherwise you see the original name. Descriptions and reviews stay as they are.', []],
  ];

  for (const [Comp, lang, expected, forbidden] of cases) {
    const txt = await renderSettings(Comp, lang);
    assert.ok(txt.includes(expected), `${lang}: expected "${expected}"`);
    for (const bad of forbidden) {
      assert.ok(!txt.includes(bad), `${lang}: must not contain "${bad}"`);
    }
    await unmount();
  }
});
