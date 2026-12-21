// 라벨 스캔 이미지 리사이즈(가로·세로·작은 사진·HEIC/PNG·실패 경로), 전송 타임아웃, ScannerScreen 통합 검증.
// 실행: npm run test:state
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import * as manipStub from '../auth/stubs/expo-image-manipulator.mjs';
import * as camStub from '../auth/stubs/expo-camera.mjs';
import * as pickerStub from '../auth/stubs/expo-image-picker.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';
import { mockFetch, reply, loginBody, gate } from '../auth/helpers.mjs';

process.env.EXPO_PUBLIC_API_URL = 'https://api.bottleuniverse.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'https://api.bottleuniverse.test';

// 최소 DOM 환경 — ScannerScreen + BUProvider 마운트용
class FakeNode {}
class FakeElement extends FakeNode {}
globalThis.Node = FakeNode;
globalThis.Element = FakeElement;
globalThis.HTMLElement = FakeElement;
globalThis.HTMLIFrameElement = class extends FakeElement {};
const makeEl = (tag) => Object.assign(new FakeElement(), {
  nodeType: 1,
  tagName: tag.toUpperCase(),
  nodeName: tag.toUpperCase(),
  childNodes: [],
  children: [],
  style: {},
  props: {},
  ownerDocument: null,
  appendChild(c) { this.childNodes.push(c); c.parentNode = this; return c; },
  removeChild(c) { this.childNodes = this.childNodes.filter((x) => x !== c); c.parentNode = null; return c; },
  insertBefore(c) { this.childNodes.push(c); c.parentNode = this; return c; },
  addEventListener() {},
  removeEventListener() {},
  setAttribute(k, v) { this.props[k] = v; },
  removeAttribute(k) { delete this.props[k]; },
});
const fakeDoc = {
  nodeType: 9,
  documentElement: makeEl('html'),
  body: makeEl('body'),
  activeElement: null,
  createElement: (t) => { const e = makeEl(t); e.ownerDocument = fakeDoc; return e; },
  createTextNode: (t) => ({ nodeType: 3, nodeValue: t, ownerDocument: fakeDoc }),
  createComment: (t) => ({ nodeType: 8, nodeValue: t, ownerDocument: fakeDoc }),
  createElementNS: (_ns, t) => { const e = makeEl(t); e.ownerDocument = fakeDoc; return e; },
  addEventListener() {},
  removeEventListener() {},
};
fakeDoc.documentElement.ownerDocument = fakeDoc;
fakeDoc.body.ownerDocument = fakeDoc;
globalThis.window = globalThis;
globalThis.document = fakeDoc;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { createRoot } = await import('react-dom/client');
const {
  SCAN_MAX_LONG_EDGE,
  SCAN_JPEG_QUALITY,
  computeScanResize,
  prepareScanImage,
  ScanImagePrepareError,
} = await import('../../src/scan/prepareImage.ts');
const {
  recognizeImage,
  recognizeText,
  recognizeExtract,
  setScanHttpTimeoutForTest,
  setLookupHttpTimeoutForTest,
  resetScanHttpTimeoutForTest,
  DEFAULT_SCAN_TIMEOUT_MS,
  DEFAULT_LOOKUP_TIMEOUT_MS,
} = await import('../../src/scan/recognizer.ts');
const {
  setAiConsent,
  setAiConsentScope,
  __resetAiConsentForTest,
} = await import('../../src/legal/aiConsent.ts');
const { getTrackedTempFiles, clearTrackedTempFilesMemory } = await import('../../src/auth/tempFiles.ts');
const session = await import('../../src/auth/session.ts');
const { BUProvider, useBU } = await import('../../src/state/store.tsx');
const { default: ScannerScreen } = await import('../../src/screens/ScannerScreen.tsx');
const { default: ScanResult } = await import('../../src/screens/ScanResult.tsx');
const { setLang, getLang } = await import('../../src/i18n/index.ts');

const origFetch = globalThis.fetch;

function collectText(node, out = []) {
  if (!node) return out;
  if (node.nodeType === 3) {
    if (typeof node.nodeValue === 'string' && node.nodeValue) out.push(node.nodeValue);
    return out;
  }
  if (typeof node.textContent === 'string' && node.textContent && (!node.childNodes || node.childNodes.length === 0)) {
    out.push(node.textContent);
  }
  if (Array.isArray(node.childNodes)) {
    for (const c of node.childNodes) collectText(c, out);
  }
  return out;
}

function findFiberNodes(rootContainer, predicate) {
  const key = Object.keys(rootContainer).find((k) => k.startsWith('__reactContainer$'));
  const raw = key ? rootContainer[key] : null;
  const rootFiber = raw?.stateNode?.current ?? raw;
  const found = [];
  const visit = (f) => {
    if (!f) return;
    if (predicate(f)) found.push(f);
    visit(f.child);
    visit(f.sibling);
  };
  visit(rootFiber);
  return found;
}

function makeFixedSizeHandler(origW, origH, opts = {}) {
  const { ignoreLoadOptions = false, outUriPrefix = 'file:///cache/ImageManipulator/out', failOn = null, omitBase64 = false } = opts;
  return (_source, loadOptions, rec, { defaultBoundedSize }) => {
    let w = origW;
    let h = origH;
    if (!ignoreLoadOptions && (loadOptions?.maxWidth || loadOptions?.maxHeight)) {
      const b = defaultBoundedSize(w, h, loadOptions.maxWidth, loadOptions.maxHeight);
      w = b.width;
      h = b.height;
    }
    const ctx = {
      resize(size) {
        rec.resizes.push(size);
        if (size.width && size.height) {
          w = size.width;
          h = size.height;
        } else if (size.width) {
          h = Math.max(1, Math.round((h * size.width) / w));
          w = size.width;
        } else if (size.height) {
          w = Math.max(1, Math.round((w * size.height) / h));
          h = size.height;
        }
        return ctx;
      },
      release() { rec.ctxReleased = true; },
      async renderAsync() {
        if (failOn === 'render') throw new Error('decode error');
        return {
          width: w,
          height: h,
          release() { rec.refReleaseCount += 1; },
          async saveAsync(saveOptions) {
            rec.saveOptions = saveOptions ?? null;
            if (failOn === 'save') throw new Error('disk full');
            return {
              uri: `${outUriPrefix}-${rec.id}.jpg`,
              width: w,
              height: h,
              base64: omitBase64 ? undefined : `JPEG_B64_${rec.id}_${w}x${h}`,
            };
          },
        };
      },
    };
    return ctx;
  };
}

beforeEach(async () => {
  manipStub.__reset();
  camStub.__reset();
  pickerStub.__reset();
  secure.__reset();
  asyncStore.__reset();
  clearTrackedTempFilesMemory();
  __resetAiConsentForTest();
  resetScanHttpTimeoutForTest();
  await session.clearSession();
});

afterEach(async () => {
  globalThis.fetch = origFetch;
  manipStub.__reset();
  camStub.__reset();
  pickerStub.__reset();
  secure.__reset();
  asyncStore.__reset();
  clearTrackedTempFilesMemory();
  __resetAiConsentForTest();
  resetScanHttpTimeoutForTest();
  await session.clearSession();
});

// ── 1. computeScanResize 순수 계산 ──────────────────────────────────────────

test('computeScanResize: 가로·세로·정사각형은 긴 변 1568px 로 축소, 작은 사진·경계값은 확대하지 않음(null)', () => {
  assert.equal(SCAN_MAX_LONG_EDGE, 1568);
  assert.equal(SCAN_JPEG_QUALITY, 0.8);

  // 가로 12MP (4032x3024)
  assert.deepEqual(computeScanResize(4032, 3024), { width: 1568 });
  // 세로 12MP (3024x4032)
  assert.deepEqual(computeScanResize(3024, 4032), { height: 1568 });
  // 정사각형 (2400x2400)
  assert.deepEqual(computeScanResize(2400, 2400), { width: 1568 });

  // 작은 사진 & 정확히 1568px 경계 → 확대 금지(null)
  assert.equal(computeScanResize(800, 600), null);
  assert.equal(computeScanResize(600, 800), null);
  assert.equal(computeScanResize(1568, 1176), null);
  assert.equal(computeScanResize(1176, 1568), null);
  assert.equal(computeScanResize(1568, 1568), null);

  // 유효하지 않은 값 → null
  assert.equal(computeScanResize(0, 1000), null);
  assert.equal(computeScanResize(-100, 2000), null);
  assert.equal(computeScanResize(null, undefined), null);
  assert.equal(computeScanResize(Number.NaN, 3000), null);
});

// ── 2. prepareScanImage: 가로·세로·작은 사진·HEIC/PNG·실패 경로 ─────────────

test('prepareScanImage: 가로 12MP(4032x3024)를 긴 변 1568px, JPEG 0.8 로 축소하고 네이티브 리소스를 해제한다', async () => {
  manipStub.__setHandler(makeFixedSizeHandler(4032, 3024));
  const out = await prepareScanImage('file:///tmp/landscape.jpg', { width: 4032, height: 3024 });

  assert.equal(out.width, 1568);
  assert.equal(out.height, 1176);
  assert.equal(out.uri, 'file:///cache/ImageManipulator/out-1.jpg');
  assert.equal(out.base64, 'JPEG_B64_1_1568x1176');

  assert.equal(manipStub.calls.length, 1);
  assert.deepEqual(manipStub.calls[0].loadOptions, { maxWidth: 1568, maxHeight: 1568 });
  assert.deepEqual(manipStub.calls[0].saveOptions, { format: 'jpeg', compress: 0.8, base64: true });
  assert.equal(manipStub.calls[0].ctxReleased, true);
  assert.equal(manipStub.calls[0].refReleaseCount, 1);
});

test('prepareScanImage: 세로 12MP(3024x4032)를 긴 변 1568px(1176x1568), JPEG 0.8 로 축소한다', async () => {
  manipStub.__setHandler(makeFixedSizeHandler(3024, 4032));
  const out = await prepareScanImage('file:///tmp/portrait.heic', { width: 3024, height: 4032 });

  assert.equal(out.width, 1176);
  assert.equal(out.height, 1568);
  assert.equal(out.base64, 'JPEG_B64_1_1176x1568');
  assert.deepEqual(manipStub.calls[0].saveOptions, { format: 'jpeg', compress: 0.8, base64: true });
});

test('prepareScanImage: 로더가 maxWidth/maxHeight 를 무시해도 renderAsync 후 가로·세로 각각 resize 폴백으로 1568px 축소를 보장한다', async () => {
  // 가로 폴백
  manipStub.__setHandler(makeFixedSizeHandler(4032, 3024, { ignoreLoadOptions: true }));
  const land = await prepareScanImage('file:///tmp/land-fallback.jpg');
  assert.equal(land.width, 1568);
  assert.equal(land.height, 1176);
  assert.deepEqual(manipStub.calls[0].resizes, [{ width: 1568 }]);
  assert.equal(manipStub.calls[0].refReleaseCount, 2, '1차 ImageRef 와 2차 ImageRef 모두 해제');

  // 세로 폴백 (EXIF 회전 후 세로 3024x4032 로 복원된 케이스)
  manipStub.__setHandler(makeFixedSizeHandler(3024, 4032, { ignoreLoadOptions: true }));
  const port = await prepareScanImage('file:///tmp/port-exif.jpg', { width: 4032, height: 3024 });
  assert.equal(port.width, 1176);
  assert.equal(port.height, 1568);
  assert.deepEqual(manipStub.calls[1].resizes, [{ height: 1568 }], 'ImageRef 의 EXIF 반영 세로 치수 기준');
});

test('prepareScanImage: 작은 사진(800x600 PNG / 600x900 HEIC)은 확대하지 않고 JPEG 0.8 로 변환한다', async () => {
  manipStub.__setHandler(makeFixedSizeHandler(800, 600, { ignoreLoadOptions: true }));
  const smallPng = await prepareScanImage('file:///tmp/small.png', { width: 800, height: 600 });
  assert.equal(smallPng.width, 800);
  assert.equal(smallPng.height, 600);
  assert.deepEqual(manipStub.calls[0].resizes, [], '작은 사진은 resize 호출 없음(확대 금지)');
  assert.deepEqual(manipStub.calls[0].saveOptions, { format: 'jpeg', compress: 0.8, base64: true });

  manipStub.__setHandler(makeFixedSizeHandler(600, 900));
  const smallHeic = await prepareScanImage('file:///tmp/small.heic', { width: 600, height: 900 });
  assert.equal(smallHeic.width, 600);
  assert.equal(smallHeic.height, 900);
  assert.deepEqual(manipStub.calls[1].resizes, []);
  assert.deepEqual(manipStub.calls[1].saveOptions, { format: 'jpeg', compress: 0.8, base64: true });
});

test('prepareScanImage: 실패 경로(빈 URI, 렌더 실패, 저장 실패, base64 누락)는 ScanImagePrepareError 를 던지고 리소스를 해제한다', async () => {
  await assert.rejects(() => prepareScanImage(''), ScanImagePrepareError);
  await assert.rejects(() => prepareScanImage(null), ScanImagePrepareError);

  manipStub.__setHandler(makeFixedSizeHandler(3024, 4032, { failOn: 'render' }));
  await assert.rejects(() => prepareScanImage('file:///tmp/corrupt.jpg'), ScanImagePrepareError);
  assert.equal(manipStub.calls[0].ctxReleased, true);

  manipStub.__setHandler(makeFixedSizeHandler(3024, 4032, { failOn: 'save' }));
  await assert.rejects(() => prepareScanImage('file:///tmp/diskfull.jpg'), ScanImagePrepareError);
  assert.equal(manipStub.calls[1].ctxReleased, true);
  assert.equal(manipStub.calls[1].refReleaseCount, 1);

  manipStub.__setHandler(makeFixedSizeHandler(3024, 4032, { omitBase64: true }));
  await assert.rejects(() => prepareScanImage('file:///tmp/nob64.jpg'), ScanImagePrepareError);
  assert.equal(manipStub.calls[2].ctxReleased, true);
  assert.equal(manipStub.calls[2].refReleaseCount, 1);
});

// ── 3. recognizeImage 전송 타임아웃(무한 로딩 방지) ─────────────────────────

test('recognizeImage: 기본 타임아웃은 30초이며, fetch 응답 정체·본문 정체 시 TIMEOUT 을 반환한다', async () => {
  assert.equal(DEFAULT_SCAN_TIMEOUT_MS, 30_000);
  await setAiConsent('granted');
  setScanHttpTimeoutForTest(40);

  // (a) 비로그인: fetch 자체가 응답하지 않고 멈춤
  let aborted = false;
  globalThis.fetch = (_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => {
      aborted = true;
      reject(new DOMException('aborted', 'AbortError'));
    }, { once: true });
  });
  const r1 = await recognizeImage('RESIZED_B64');
  assert.equal(r1.error, 'TIMEOUT');
  assert.equal(aborted, true, 'AbortController signal 이 중단되어야 함');

  // (b) 로그인 상태(authorizedFetch): 헤더 200 뒤 본문(text)이 멈춤
  await session.setSession(loginBody({ access_token: 'ACC-T', refresh_token: 'REF-T', user: { id: 'u-to', email: 't@b.com', nickname: 'To' } }));
  await setAiConsentScope('u-to');
  await setAiConsent('granted');
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    text: () => new Promise(() => {}), // 본문 무한 대기
    json: () => new Promise(() => {}),
    clone() { return this; },
  });
  const r2 = await recognizeImage('RESIZED_B64');
  assert.equal(r2.error, 'TIMEOUT');
});

test('/scan_base64(30초)와 /lookup(55초) 타임아웃이 분리되어 있고 /lookup 초과 시 LOOKUP_TIMEOUT 과 검색 안내 문구가 표시된다', async () => {
  const prevLang = getLang();
  assert.equal(DEFAULT_SCAN_TIMEOUT_MS, 30_000);
  assert.equal(DEFAULT_LOOKUP_TIMEOUT_MS, 55_000);
  assert.ok(DEFAULT_LOOKUP_TIMEOUT_MS > DEFAULT_SCAN_TIMEOUT_MS);

  await setAiConsent('granted');
  setScanHttpTimeoutForTest(30);
  setLookupHttpTimeoutForTest(250);

  // 80ms 걸리는 응답: /scan_base64(30ms)는 시간 초과, /lookup(250ms)은 정상 성공
  globalThis.fetch = (url, init) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      if (String(url).endsWith('/lookup')) {
        resolve(reply(200, {
          status: 'ENRICHED',
          score: 0.85,
          product: { id: 'user:web_kione', name: 'Ki One Batch 1', category: '위스키', country: 'South Korea', abv: 46 },
        }));
      } else {
        resolve(reply(200, { extraction: {}, result: { status: 'MISS' } }));
      }
    }, 80);
    init?.signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('aborted', 'AbortError'));
    }, { once: true });
  });

  const scanRes = await recognizeImage('RESIZED_B64');
  assert.equal(scanRes.error, 'TIMEOUT', '스캔은 30ms 제한으로 중단');

  const textRes = await recognizeText('Ki One', null);
  assert.equal(textRes.error, undefined, '이름 검색(/lookup)은 250ms 제한이라 80ms 응답을 정상 수신');
  assert.equal(textRes.candidates[0]?.name ?? textRes.candidates[0]?.n, 'Ki One Batch 1');

  const extRes = await recognizeExtract({ brand: 'Ki One', name: 'Batch 1', category: '위스키', country: 'South Korea', abv: 46, confidence: 0.9, box: null });
  assert.equal(extRes.error, undefined, '웹에서 찾기(/lookup)도 80ms 응답을 정상 수신');
  assert.equal(extRes.candidates[0]?.n, 'Ki One Batch 1');

  // /lookup 제한 초과 시 recognizeText · recognizeExtract 모두 LOOKUP_TIMEOUT 반환
  setLookupHttpTimeoutForTest(30);
  globalThis.fetch = (_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true });
  });
  const textTo = await recognizeText('Slow Bottle', null);
  assert.equal(textTo.error, 'LOOKUP_TIMEOUT');
  const extTo = await recognizeExtract({ brand: 'Slow', name: 'Bottle', category: '위스키', country: null, abv: null, confidence: 0.7, box: null });
  assert.equal(extTo.error, 'LOOKUP_TIMEOUT');

  // ScanResult UI 문구: /lookup 시간 초과는 '라벨 인식 시간 초과'가 아닌 검색 안내 문구(한/영) 표시
  let ctx = null;
  function Probe() {
    ctx = useBU();
    return null;
  }
  const container = fakeDoc.createElement('div');
  const root = createRoot(container);
  try {
    setLang('ko');
    await act(async () => {
      root.render(React.createElement(BUProvider, null, React.createElement(Probe), React.createElement(ScanResult)));
    });

    // (1) 스캔 타임아웃 문구
    await act(async () => {
      ctx.set({ scanResult: { candidates: [], source: 'vlm', error: 'TIMEOUT' }, scanResultOn: true });
    });
    const scanHintKo = collectText(container).join(' ');
    assert.ok(scanHintKo.includes('라벨 인식 시간이 초과되었어요'), '스캔 타임아웃 한국어 문구');

    // (2) /lookup 타임아웃 문구(scanWebSearch 경로로 전파 확인)
    await act(async () => {
      ctx.set({
        scanResult: {
          candidates: [],
          source: 'vlm',
          extract: { brand: 'Ki One', name: 'Batch 1', category: '위스키', country: 'South Korea', abv: 46, confidence: 0.9, box: null },
        },
        scanResultOn: true,
      });
    });
    await act(async () => {
      ctx.scanWebSearch();
      await new Promise((r) => setTimeout(r, 70));
    });
    assert.equal(ctx.st.scanResult?.error, 'LOOKUP_TIMEOUT');
    const lookupHintKo = collectText(container).join(' ');
    assert.ok(lookupHintKo.includes('검색 시간이 초과되었어요'), '검색 타임아웃 한국어 문구');
    assert.ok(!lookupHintKo.includes('라벨 인식 시간이 초과되었어요'), '라벨 인식 시간 초과 문구 미노출');

    // (3) 영문 문구 확인
    setLang('en');
    await act(async () => {
      ctx.set({ scanResult: { candidates: [], source: 'manual', error: 'LOOKUP_TIMEOUT' }, scanResultOn: true });
    });
    const lookupHintEn = collectText(container).join(' ');
    assert.ok(lookupHintEn.includes('Search timed out'), '검색 타임아웃 영문 문구');
    assert.ok(!lookupHintEn.includes('Label recognition timed out'));
  } finally {
    await act(async () => { root.unmount(); });
    setLang(prevLang);
  }
});

// ── 4. ScannerScreen + BUProvider 통합 흐름 ─────────────────────────────────

async function mountScanner() {
  let ctx = null;
  function Probe() {
    ctx = useBU();
    return null;
  }
  const container = fakeDoc.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(
      React.createElement(
        BUProvider,
        null,
        React.createElement(Probe),
        React.createElement(ScannerScreen),
      ),
    );
  });
  return {
    container,
    getBU: () => ctx,
    unmount: async () => { await act(async () => { root.unmount(); }); },
  };
}

function findButtonByLabel(container, labelMatch) {
  const nodes = findFiberNodes(container, (f) => {
    if (typeof f.memoizedProps?.onPress !== 'function') return false;
    const al = f.memoizedProps?.accessibilityLabel;
    if (al && labelMatch(al)) return true;
    const labelText = extractPropsText(f.memoizedProps?.children);
    return labelMatch(labelText);
  });
  return nodes[0]?.memoizedProps ?? null;
}

function extractPropsText(children) {
  if (typeof children === 'string') return children;
  if (Array.isArray(children)) return children.map(extractPropsText).join(' ');
  if (children && typeof children === 'object' && children.props) {
    return extractPropsText(children.props.children);
  }
  return '';
}

test('ScannerScreen 촬영·앨범 경로: 원본과 리사이즈 임시 파일 모두 추적하고 리사이즈된 JPEG base64 만 전송한다', async () => {
  const prevLang = getLang();
  setLang('ko');
  await setAiConsent('granted');

  const scanRequests = [];
  mockFetch((req) => {
    if (req.path === '/scan_base64') {
      scanRequests.push(req.body);
      return reply(200, {
        extraction: { producer: 'Glenfiddich', expression: '12', category: '위스키', country: 'Scotland', abv: 40, confidence: 0.92 },
        result: {
          status: 'HIT',
          score: 0.9,
          product: { id: 'whisky_1260', name: 'Glenfiddich 12', category: '위스키', country: 'Scotland', abv: 40 },
        },
      });
    }
    return reply(200, {});
  });

  manipStub.__setHandler(makeFixedSizeHandler(3024, 4032, { outUriPrefix: 'file:///cache/ImageManipulator/cam' }));
  const { container, getBU, unmount } = await mountScanner();
  try {
    // 1) 카메라 촬영 경로
    assert.equal(getBU().st.camOn, true);
    const shutter = findButtonByLabel(container, (s) => s.includes('라벨 스캔'));
    assert.ok(shutter, '셔터 버튼 존재');

    await act(async () => {
      shutter.onPress();
      await new Promise((r) => setTimeout(r, 30));
    });

    assert.equal(camStub.takePictureCalls.length, 1);
    assert.equal(camStub.takePictureCalls[0].base64, false, '촬영 시 원본 대용량 base64 를 만들지 않음');
    assert.equal(scanRequests.length, 1);
    assert.equal(scanRequests[0].image_base64, 'JPEG_B64_1_1176x1568');

    const acct = getBU().st.profile?.ghost ? 'ghost' : 'anon';
    const trackedAfterCam = await getTrackedTempFiles(acct);
    assert.ok(trackedAfterCam.includes('file:///cache/camera/raw-capture.jpg'), '원본 촬영 임시 파일 추적');
    assert.ok(trackedAfterCam.includes('file:///cache/ImageManipulator/cam-1.jpg'), '리사이즈 임시 파일 추적');

    // 스캔 완료 대기 후 앨범 경로 검증
    await act(async () => {
      await new Promise((r) => setTimeout(r, 350));
    });
    await act(async () => { getBU().set({ scanning: false, scanResultOn: false }); });

    // 2) 앨범 선택 경로 (HEIC 4032x3024 → 1568x1176 JPEG)
    manipStub.__setHandler(makeFixedSizeHandler(4032, 3024, { outUriPrefix: 'file:///cache/ImageManipulator/album' }));
    const photosBtn = findButtonByLabel(container, (s) => s.includes('사진첩'));
    assert.ok(photosBtn, '사진첩 버튼 존재');
    await act(async () => {
      photosBtn.onPress();
      await new Promise((r) => setTimeout(r, 30));
    });

    assert.equal(pickerStub.pickCalls.length, 1);
    assert.equal(pickerStub.pickCalls[0].base64, false, '앨범 선택 시 원본 base64 를 만들지 않음');
    assert.equal(getBU().st.photo, 'file:///cache/ImageManipulator/album-2.jpg');

    const trackedAfterAlbum = await getTrackedTempFiles(acct);
    assert.ok(trackedAfterAlbum.includes('file:///cache/picker/picked-photo.heic'), '원본 앨범 임시 파일 추적');
    assert.ok(trackedAfterAlbum.includes('file:///cache/ImageManipulator/album-2.jpg'), '앨범 리사이즈 임시 파일 추적');

    // 선택한 사진으로 셔터 실행 → 리사이즈된 JPEG base64 전송
    const shutter2 = findButtonByLabel(container, (s) => s.includes('라벨 스캔'));
    await act(async () => {
      shutter2.onPress();
      await new Promise((r) => setTimeout(r, 30));
    });
    assert.equal(scanRequests.length, 2);
    assert.equal(scanRequests[1].image_base64, 'JPEG_B64_2_1568x1176');
  } finally {
    await unmount();
    setLang(prevLang);
  }
});

test('ScannerScreen 리사이즈 실패: 원본을 조용히 보내지 않고 다시 시도 안내를 띄운다(촬영·앨범 모두)', async () => {
  const prevLang = getLang();
  setLang('ko');
  await setAiConsent('granted');

  const scanCalls = mockFetch(() => reply(200, {}));
  manipStub.__setHandler(makeFixedSizeHandler(3024, 4032, { failOn: 'render' }));

  const { container, getBU, unmount } = await mountScanner();
  try {
    // 1) 카메라 리사이즈 실패
    const shutter = findButtonByLabel(container, (s) => s.includes('라벨 스캔'));
    await act(async () => {
      shutter.onPress();
      await new Promise((r) => setTimeout(r, 30));
    });
    assert.equal(scanCalls.filter((c) => c.path === '/scan_base64').length, 0, '리사이즈 실패 시 원본 전송 금지');
    assert.equal(getBU().st.scanning, false);
    assert.ok(collectText(container).join(' ').includes('다시 시도해 주세요'), '재시도 안내 표시');

    // 2) 앨범 리사이즈 실패
    const photosBtn = findButtonByLabel(container, (s) => s.includes('사진첩'));
    await act(async () => {
      photosBtn.onPress();
      await new Promise((r) => setTimeout(r, 30));
    });
    assert.equal(scanCalls.filter((c) => c.path === '/scan_base64').length, 0, '앨범 리사이즈 실패 시 전송 금지');
    assert.equal(getBU().st.photo, null, '실패한 원본 URI 를 photo 로 남기지 않음');
    assert.ok(collectText(container).join(' ').includes('다시 시도해 주세요'));
  } finally {
    await unmount();
    setLang(prevLang);
  }
});

test('ScannerScreen 중복 촬영 방지 및 리사이즈 중 계정 전환 시 결과 폐기 + 기존 계정 임시 파일 추적', async () => {
  const prevLang = getLang();
  setLang('ko');
  await session.setSession(loginBody({ access_token: 'ACC-A', refresh_token: 'REF-A', user: { id: 'user-A', email: 'a@b.com', nickname: 'A' } }));
  await setAiConsentScope('user-A');
  await setAiConsent('granted');

  const resizeGate = gate();
  manipStub.__setHandler((_src, _opts, rec) => ({
    resize() { return this; },
    release() { rec.ctxReleased = true; },
    async renderAsync() {
      await resizeGate.promise;
      return {
        width: 1176,
        height: 1568,
        release() { rec.refReleaseCount += 1; },
        async saveAsync() {
          return { uri: 'file:///cache/ImageManipulator/delayed-a.jpg', width: 1176, height: 1568, base64: 'DELAYED_A_B64' };
        },
      };
    },
  }));

  const scanCalls = mockFetch((req) => {
    if (req.path === '/v1/auth/me') {
      return reply(200, { id: 'user-A', email: 'a@b.com', display_name: 'A', nickname: 'A', is_email_verified: true });
    }
    return reply(200, {});
  });
  const { container, getBU, unmount } = await mountScanner();
  try {
    // BUProvider 초기 세션 복원 완료 대기 (profile.sub === 'user-A')
    const waitDeadline = Date.now() + 1000;
    while (getBU().st.profile?.sub !== 'user-A' && Date.now() < waitDeadline) {
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    }
    assert.equal(getBU().st.profile?.sub, 'user-A');
    await act(async () => {
      await setAiConsentScope('user-A');
      await setAiConsent('granted');
    });

    const shutter = findButtonByLabel(container, (s) => s.includes('라벨 스캔'));
    await act(async () => {
      // 연속 2회 탭 → 중복 촬영 방지(takePictureAsync 1회만 호출)
      shutter.onPress();
      shutter.onPress();
      await new Promise((r) => setTimeout(r, 20));
    });
    assert.equal(camStub.takePictureCalls.length, 1, '중복 셔터 탭 차단');

    // 리사이즈 완료 전 다른 계정(user-B)으로 전환
    await act(async () => {
      await session.setSession(loginBody({ access_token: 'ACC-B', refresh_token: 'REF-B', user: { id: 'user-B', email: 'b@b.com', nickname: 'B' } }));
      await setAiConsentScope('user-B');
      await setAiConsent('granted');
      resizeGate.open();
      await new Promise((r) => setTimeout(r, 30));
    });

    assert.equal(scanCalls.filter((c) => c.path === '/scan_base64').length, 0, '계정 전환 뒤 도착한 리사이즈 결과는 폐기');
    assert.equal(getBU().st.scanning, false);

    // user-A 로 만든 원본·리사이즈 임시 파일은 user-A 계정 키로 추적됨
    const userAFiles = await getTrackedTempFiles('user-A');
    assert.ok(userAFiles.includes('file:///cache/camera/raw-capture.jpg'));
    assert.ok(userAFiles.includes('file:///cache/ImageManipulator/delayed-a.jpg'));
  } finally {
    await unmount();
    setLang(prevLang);
  }
});

test('ScannerScreen AI 동의 미허용: 촬영·앨범 모두 카메라/앨범 호출 전에 동의 모달로 차단된다', async () => {
  const prevLang = getLang();
  setLang('ko');
  const scanCalls = mockFetch(() => reply(200, {}));
  const { container, unmount } = await mountScanner();
  try {
    const shutter = findButtonByLabel(container, (s) => s.includes('라벨 스캔'));
    const photosBtn = findButtonByLabel(container, (s) => s.includes('사진첩'));
    await act(async () => {
      shutter.onPress();
      photosBtn.onPress();
      await new Promise((r) => setTimeout(r, 20));
    });
    assert.equal(camStub.takePictureCalls.length, 0, '미동의 시 촬영 호출 금지');
    assert.equal(pickerStub.pickCalls.length, 0, '미동의 시 앨범 호출 금지');
    assert.equal(manipStub.calls.length, 0, '미동의 시 리사이즈 호출 금지');
    assert.equal(scanCalls.filter((c) => c.path === '/scan_base64').length, 0);
  } finally {
    await unmount();
    setLang(prevLang);
  }
});

test('startScan: 서버 응답이 타임아웃되면 무한 로딩 없이 scanning=false 와 TIMEOUT 결과로 종료한다', async () => {
  await setAiConsent('granted');
  setScanHttpTimeoutForTest(40);
  globalThis.fetch = (_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true });
  });

  const { getBU, unmount } = await mountScanner();
  try {
    await act(async () => {
      getBU().startScan('RESIZED_B64', 'file:///cache/ImageManipulator/t.jpg');
    });
    assert.equal(getBU().st.scanning, true);

    // minDelay(~2.47s / SCAN_SPEED) 는 기본 2.5초 이내 — 완료될 때까지 폴링 대기(최대 4초)
    const deadline = Date.now() + 4500;
    while (getBU().st.scanning && Date.now() < deadline) {
      await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
    }
    assert.equal(getBU().st.scanning, false, '타임아웃 후 무한 로딩 없이 종료');
    assert.equal(getBU().st.scanResultOn, true);
    assert.equal(getBU().st.scanResult?.error, 'TIMEOUT');
  } finally {
    await unmount();
  }
});
