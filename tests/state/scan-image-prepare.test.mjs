// 라벨 스캔 이미지 리사이즈(가로·세로·작은 사진·HEIC/PNG·실패·반올림·최종 치수 검증),
// 전송 타임아웃(30초/55초 분리), 세션 epoch 가드, 탭 이탈 무효화, 캐시 전용 정리, 검색 경합 회귀 테스트.
// 실행: npm run test:state
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import * as manipStub from '../auth/stubs/expo-image-manipulator.mjs';
import * as camStub from '../auth/stubs/expo-camera.mjs';
import * as pickerStub from '../auth/stubs/expo-image-picker.mjs';
import * as fsStub from '../auth/stubs/expo-file-system.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import * as secure from '../auth/stubs/expo-secure-store.mjs';
import { mockFetch, reply, loginBody, gate } from '../auth/helpers.mjs';

process.env.EXPO_PUBLIC_API_URL = 'https://api.bottleuniverse.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'https://api.bottleuniverse.test';

// 최소 DOM 환경 — ScannerScreen / ScanResult + BUProvider 마운트용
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
  searchWeb,
  setScanHttpTimeoutForTest,
  setLookupHttpTimeoutForTest,
  resetScanHttpTimeoutForTest,
  DEFAULT_SCAN_TIMEOUT_MS,
  DEFAULT_LOOKUP_TIMEOUT_MS,
} = await import('../../src/scan/recognizer.ts');
const {
  getAiConsent,
  setAiConsent,
  setAiConsentScope,
  __resetAiConsentForTest,
} = await import('../../src/legal/aiConsent.ts');
const {
  isAppCacheFileUri,
  deleteAppCacheFileUri,
  cleanupTempFileUri,
  trackTempFileUri,
  untrackTempFileUri,
  deleteTempFilesForAccount,
  getTrackedTempFiles,
  clearTrackedTempFilesMemory,
} = await import('../../src/auth/tempFiles.ts');
const session = await import('../../src/auth/session.ts');
const { AuthError } = await import('../../src/auth/errors.ts');
const { BUProvider, useBU } = await import('../../src/state/store.tsx');
const { default: ScannerScreen } = await import('../../src/screens/ScannerScreen.tsx');
const { default: ScanResult } = await import('../../src/screens/ScanResult.tsx');
const { setLang, getLang } = await import('../../src/i18n/index.ts');
const { accountId } = await import('../../src/data/db.ts');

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
  const {
    ignoreLoadOptions = false,
    outUriPrefix = 'file:///cache/ImageManipulator/out',
    failOn = null,
    omitBase64 = false,
    overrideSavedDims = null,
    initialRoundingDims = null,
  } = opts;
  return (_source, loadOptions, rec, { defaultBoundedSize }) => {
    let w = origW;
    let h = origH;
    if (initialRoundingDims) {
      w = initialRoundingDims.width;
      h = initialRoundingDims.height;
    } else if (!ignoreLoadOptions && (loadOptions?.maxWidth || loadOptions?.maxHeight)) {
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
      crop(rect) {
        rec.crops.push(rect);
        w = rect.width;
        h = rect.height;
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
            const outUri = `${outUriPrefix}-${rec.id}.jpg`;
            fsStub.files.add(outUri);
            const savedW = overrideSavedDims ? overrideSavedDims.width : w;
            const savedH = overrideSavedDims ? overrideSavedDims.height : h;
            return {
              uri: outUri,
              width: savedW,
              height: savedH,
              base64: omitBase64 || !saveOptions?.base64 ? undefined : `JPEG_B64_${rec.id}_${savedW}x${savedH}`,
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
  fsStub.__reset();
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
  fsStub.__reset();
  secure.__reset();
  asyncStore.__reset();
  clearTrackedTempFilesMemory();
  __resetAiConsentForTest();
  resetScanHttpTimeoutForTest();
  await session.clearSession();
});

// ── 1. computeScanResize 순수 계산 ──────────────────────────────────────────

test('computeScanResize: 가로·세로·정사각형·근사정사각형은 긴 변 1568px 정수로 축소, 작은 사진·경계값은 확대하지 않음(null)', () => {
  assert.equal(SCAN_MAX_LONG_EDGE, 1568);
  assert.equal(SCAN_JPEG_QUALITY, 0.8);

  // 가로 12MP (4032x3024)
  assert.deepEqual(computeScanResize(4032, 3024), { width: 1568, height: 1176 });
  // 세로 12MP (3024x4032)
  assert.deepEqual(computeScanResize(3024, 4032), { width: 1176, height: 1568 });
  // 정사각형 (2400x2400) 및 근사 정사각형 (10000x9999) → 반올림해도 1568 이하
  assert.deepEqual(computeScanResize(2400, 2400), { width: 1568, height: 1568 });
  assert.deepEqual(computeScanResize(10000, 9999), { width: 1568, height: 1568 });
  // 극단 비율도 짧은 변이 0이 되지 않고 1 이상
  assert.deepEqual(computeScanResize(50000, 10), { width: 1568, height: 1 });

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

// ── 2. prepareScanImage: 가로·세로·작은 사진·반올림·최종 치수 검증·실패 정리 ──

test('prepareScanImage: 가로 12MP(4032x3024)를 긴 변 1568px, JPEG 0.8 로 축소하고 네이티브 리소스를 해제한다', async () => {
  manipStub.__setHandler(makeFixedSizeHandler(4032, 3024));
  const out = await prepareScanImage('file:///cache/landscape.jpg', { width: 4032, height: 3024 });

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
  const out = await prepareScanImage('file:///cache/portrait.heic', { width: 3024, height: 4032 });

  assert.equal(out.width, 1176);
  assert.equal(out.height, 1568);
  assert.equal(out.base64, 'JPEG_B64_1_1176x1568');
  assert.deepEqual(manipStub.calls[0].saveOptions, { format: 'jpeg', compress: 0.8, base64: true });
});

test('prepareScanImage: 로더가 maxWidth/maxHeight 를 무시하거나 반올림 1569px 를 돌려줘도 정수 resize 로 1568px 이하로 보정한다', async () => {
  // 가로 폴백
  manipStub.__setHandler(makeFixedSizeHandler(4032, 3024, { ignoreLoadOptions: true }));
  const land = await prepareScanImage('file:///cache/land-fallback.jpg');
  assert.equal(land.width, 1568);
  assert.equal(land.height, 1176);
  assert.deepEqual(manipStub.calls[0].resizes, [{ width: 1568, height: 1176 }]);
  assert.equal(manipStub.calls[0].refReleaseCount, 2, '1차 ImageRef 와 2차 ImageRef 모두 해제');

  // 세로 폴백 (EXIF 회전 후 세로 3024x4032 로 복원된 케이스)
  manipStub.__setHandler(makeFixedSizeHandler(3024, 4032, { ignoreLoadOptions: true }));
  const port = await prepareScanImage('file:///cache/port-exif.jpg', { width: 4032, height: 3024 });
  assert.equal(port.width, 1176);
  assert.equal(port.height, 1568);
  assert.deepEqual(manipStub.calls[1].resizes, [{ width: 1176, height: 1568 }], 'ImageRef 의 EXIF 반영 세로 치수 기준');

  // [중요 5] 디코더 반올림으로 1569px 가 나와도 정상 사진이 거절되지 않고 1568px 로 보정됨
  manipStub.__setHandler(makeFixedSizeHandler(3024, 4032, { initialRoundingDims: { width: 1177, height: 1569 } }));
  const rounded = await prepareScanImage('file:///cache/rounded-1569.jpg');
  assert.equal(rounded.height, 1568);
  assert.ok(Math.max(rounded.width, rounded.height) <= 1568);
  assert.deepEqual(manipStub.calls[2].resizes, [{ width: 1176, height: 1568 }]);
});

test('prepareScanImage: 작은 사진(800x600 PNG / 600x900 HEIC)은 확대하지 않고 JPEG 0.8 로 변환한다', async () => {
  manipStub.__setHandler(makeFixedSizeHandler(800, 600, { ignoreLoadOptions: true }));
  const smallPng = await prepareScanImage('file:///cache/small.png', { width: 800, height: 600 });
  assert.equal(smallPng.width, 800);
  assert.equal(smallPng.height, 600);
  assert.deepEqual(manipStub.calls[0].resizes, [], '작은 사진은 resize 호출 없음(확대 금지)');
  assert.deepEqual(manipStub.calls[0].saveOptions, { format: 'jpeg', compress: 0.8, base64: true });

  manipStub.__setHandler(makeFixedSizeHandler(600, 900));
  const smallHeic = await prepareScanImage('file:///cache/small.heic', { width: 600, height: 900 });
  assert.equal(smallHeic.width, 600);
  assert.equal(smallHeic.height, 900);
  assert.deepEqual(manipStub.calls[1].resizes, []);
  assert.deepEqual(manipStub.calls[1].saveOptions, { format: 'jpeg', compress: 0.8, base64: true });
});

test('[중요 5 · 경미 1] prepareScanImage: 잘못된 최종 치수(0·음수·1568 초과) 또는 base64 누락 시 실패 처리하고 생성된 캐시 파일을 즉시 삭제한다', async () => {
  await assert.rejects(() => prepareScanImage(''), ScanImagePrepareError);
  await assert.rejects(() => prepareScanImage(null), ScanImagePrepareError);

  manipStub.__setHandler(makeFixedSizeHandler(3024, 4032, { failOn: 'render' }));
  await assert.rejects(() => prepareScanImage('file:///cache/corrupt.jpg'), ScanImagePrepareError);
  assert.equal(manipStub.calls[0].ctxReleased, true);

  manipStub.__setHandler(makeFixedSizeHandler(3024, 4032, { failOn: 'save' }));
  await assert.rejects(() => prepareScanImage('file:///cache/diskfull.jpg'), ScanImagePrepareError);
  assert.equal(manipStub.calls[1].ctxReleased, true);
  assert.equal(manipStub.calls[1].refReleaseCount, 1);

  // [경미 1] saved.uri 는 생성됐지만 base64 가 비어 있으면 고아 캐시 파일 삭제
  manipStub.__setHandler(makeFixedSizeHandler(3024, 4032, { omitBase64: true }));
  await assert.rejects(() => prepareScanImage('file:///cache/nob64.jpg'), ScanImagePrepareError);
  assert.equal(fsStub.files.has('file:///cache/ImageManipulator/out-3.jpg'), false, 'base64 누락 시 생성된 캐시 파일 삭제');
  assert.ok(fsStub.deleted.includes('file:///cache/ImageManipulator/out-3.jpg'));

  // [중요 5] 최종 저장 치수가 0 또는 음수인 경우 실패 + 생성 파일 삭제
  manipStub.__setHandler(makeFixedSizeHandler(800, 600, { overrideSavedDims: { width: 0, height: 600 } }));
  await assert.rejects(() => prepareScanImage('file:///cache/zero-dim.jpg'), ScanImagePrepareError);
  assert.equal(fsStub.files.has('file:///cache/ImageManipulator/out-4.jpg'), false, '0 치수 저장 파일 삭제');

  // [중요 5] 최종 저장 치수의 긴 변이 1568 초과인 경우 실패 + 생성 파일 삭제
  manipStub.__setHandler(makeFixedSizeHandler(800, 600, { overrideSavedDims: { width: 2048, height: 1536 } }));
  await assert.rejects(() => prepareScanImage('file:///cache/oversized-saved.jpg'), ScanImagePrepareError);
  assert.equal(fsStub.files.has('file:///cache/ImageManipulator/out-5.jpg'), false, '1568 초과 저장 파일 삭제');
});

// ── 3. recognizeImage 타임아웃(30s/55s 분리) & [중요 4] 세션 epoch 가드 ─────

test('recognizeImage: 기본 타임아웃은 30초이며, fetch 응답 정체·본문 정체 시 TIMEOUT 을 반환한다', async () => {
  assert.equal(DEFAULT_SCAN_TIMEOUT_MS, 30_000);
  await setAiConsent('granted');
  setScanHttpTimeoutForTest(40);

  let aborted = false;
  globalThis.fetch = (_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => {
      aborted = true;
      reject(new DOMException('aborted', 'AbortError'));
    }, { once: true });
  });
  const r1 = await recognizeImage('RESIZED_B64');
  assert.equal(r1.error, 'TIMEOUT');
  assert.equal(aborted, true);

  await session.setSession(loginBody({ access_token: 'ACC-T', refresh_token: 'REF-T', user: { id: 'u-to', email: 't@b.com', nickname: 'To' } }));
  await setAiConsentScope('u-to');
  await setAiConsent('granted');
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    text: () => new Promise(() => {}),
    json: () => new Promise(() => {}),
    clone() { return this; },
  });
  const r2 = await recognizeImage('RESIZED_B64');
  assert.equal(r2.error, 'TIMEOUT');
});

test('[중요 4] recognizeImage: 같은 UID 로 로그아웃·재로그인하면 늦은 401 뒤 새 토큰 재전송과 익명 폴백을 모두 차단하고, 정상 토큰 갱신은 통과한다', async () => {
  // (a) 정상 토큰 갱신(epoch 불변): 401 → refresh 200 → 새 액세스 토큰으로 재전송 성공
  await session.setSession(loginBody({ access_token: 'ACC-OLD', refresh_token: 'REF-1', user: { id: 'user-same', email: 's@b.com', nickname: 'Same' } }));
  await setAiConsentScope('user-same');
  await setAiConsent('granted');

  const normalCalls = mockFetch((req) => {
    if (req.path === '/scan_base64' && req.headers.Authorization === 'Bearer ACC-OLD') {
      return reply(401, { error: { code: 'invalid_access_token' } });
    }
    if (req.path === '/v1/auth/refresh') {
      return reply(200, loginBody({ access_token: 'ACC-REFRESHED', refresh_token: 'REF-2', user: { id: 'user-same', email: 's@b.com', nickname: 'Same' } }));
    }
    if (req.path === '/scan_base64' && req.headers.Authorization === 'Bearer ACC-REFRESHED') {
      return reply(200, {
        extraction: { producer: 'Glenfiddich', expression: '12', category: '위스키', country: 'Scotland', abv: 40, confidence: 0.9 },
        result: { status: 'HIT', score: 0.9, product: { id: 'whisky_1260', name: 'Glenfiddich 12', category: '위스키', country: 'Scotland', abv: 40 } },
      });
    }
    return reply(200, {});
  });

  const normalRes = await recognizeImage('PHOTO_B64');
  assert.equal(normalRes.error, undefined, '정상 토큰 갱신만으로 스캔이 중단되지 않아야 함');
  assert.equal(normalRes.candidates[0]?.id, 'whisky_1260');
  assert.equal(normalCalls.filter((c) => c.path === '/scan_base64').length, 2);

  // (b) 같은 UID 로 로그아웃 후 재로그인(epoch 변경) 중 늦은 401 도착 → 새 토큰 재전송·익명 폴백 모두 차단
  const first401Gate = gate();
  const reloginCalls = mockFetch(async (req) => {
    if (req.path === '/scan_base64' && req.headers.Authorization === 'Bearer ACC-REFRESHED') {
      await first401Gate.promise;
      return reply(401, { error: { code: 'invalid_access_token' } });
    }
    return reply(200, {});
  });

  const inFlight = recognizeImage('STALE_PHOTO_B64');
  await new Promise((r) => setTimeout(r, 15));

  // 같은 UID('user-same')로 로그아웃 → 재로그인 (동의도 여전히 granted)
  await session.clearSession();
  await session.setSession(loginBody({ access_token: 'ACC-NEW-LOGIN', refresh_token: 'REF-NEW', user: { id: 'user-same', email: 's@b.com', nickname: 'Same' } }));
  await setAiConsentScope('user-same');
  await setAiConsent('granted');

  first401Gate.open();
  const blockedRes = await inFlight;
  assert.equal(blockedRes.error, 'SESSION_CHANGED');
  assert.equal(reloginCalls.filter((c) => c.path === '/v1/auth/refresh').length, 0, '새 세션 토큰으로 refresh 시도 금지');
  assert.equal(reloginCalls.filter((c) => c.path === '/scan_base64').length, 1, '새 토큰 재전송·익명 폴백 모두 금지');
});

test('/scan_base64(30초)와 /lookup(55초) 타임아웃 분리 및 [경미 2] readLabel 유무별 ScanResult 안내 문구', async () => {
  const prevLang = getLang();
  assert.equal(DEFAULT_SCAN_TIMEOUT_MS, 30_000);
  assert.equal(DEFAULT_LOOKUP_TIMEOUT_MS, 55_000);
  assert.ok(DEFAULT_LOOKUP_TIMEOUT_MS > DEFAULT_SCAN_TIMEOUT_MS);

  await setAiConsent('granted');
  setScanHttpTimeoutForTest(30);
  setLookupHttpTimeoutForTest(250);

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
  assert.equal(scanRes.error, 'TIMEOUT');
  const textRes = await recognizeText('Ki One', null);
  assert.equal(textRes.error, undefined);
  assert.equal(textRes.candidates[0]?.n, 'Ki One Batch 1');
  const extRes = await searchWeb('', { brand: 'Ki One', name: 'Batch 1', category: '위스키', country: 'South Korea', abv: 46, confidence: 0.9, box: null });
  assert.equal(extRes.error, undefined);

  setLookupHttpTimeoutForTest(30);
  globalThis.fetch = async (url, init) => (!String(url).endsWith('/lookup') ? reply(200, {}) : new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true });
  }));
  assert.equal((await recognizeText('Slow Bottle', null)).error, 'LOOKUP_TIMEOUT');
  assert.equal((await searchWeb('', { brand: 'Slow', name: 'Bottle', category: '위스키', country: null, abv: null, confidence: 0.7, box: null })).error, 'LOOKUP_TIMEOUT');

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
    assert.ok(collectText(container).join(' ').includes('라벨 인식 시간이 초과되었어요'));

    // (2) 로그인 + readLabel 있음(직접 등록 버튼 존재) + /lookup 타임아웃 → 직접 등록 포함 문구
    await signIn(() => ctx);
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
      ctx.scanManualSearch('Slow Bottle');
      await new Promise((r) => setTimeout(r, 70));
    });
    assert.equal(ctx.st.scanResult?.error, 'LOOKUP_TIMEOUT');
    const withLabelKo = collectText(container).join(' ');
    assert.ok(withLabelKo.includes('검색 시간이 초과되었어요'));
    assert.ok(withLabelKo.includes('직접 등록해 보세요'));

    // (3) [경미 2] readLabel 없음(직접 등록 버튼 없음) + /lookup 타임아웃 → 직접 등록 언급 없이 다시 검색 안내
    await act(async () => {
      ctx.set({ scanResult: { candidates: [], source: 'manual', error: 'LOOKUP_TIMEOUT' }, scanResultOn: true });
    });
    const noLabelKo = collectText(container).join(' ');
    assert.ok(noLabelKo.includes('검색 시간이 초과되었어요. 잠시 후 다시 검색해 보세요.'));
    assert.ok(!noLabelKo.includes('직접 등록해 보세요'), '직접 등록 버튼이 없을 때는 직접 등록 안내 미노출');

    // (4) 영문 확인
    setLang('en');
    await act(async () => {
      ctx.set({ scanResult: { candidates: [], source: 'manual', error: 'LOOKUP_TIMEOUT' }, scanResultOn: true });
    });
    const noLabelEn = collectText(container).join(' ');
    assert.ok(noLabelEn.includes('Search timed out. Please try searching again in a moment.'));
    assert.ok(!noLabelEn.includes('add the bottle manually'));
  } finally {
    await act(async () => { root.unmount(); });
    setLang(prevLang);
  }
});

// ── 4. [중요 1] store.tsx 수동·웹 검색 경합 및 무효화 ───────────────────────

test('[중요 1] BUProvider: 늦게 끝난 이전 검색이 최신 결과를 덮지 않고, 결과창 닫기·재스캔 시 이전 검색을 무효화한다', async () => {
  await setAiConsent('granted');
  const slowGate = gate();
  const fastGate = gate();
  const afterCloseGate = gate();
  let callIdx = 0;

  mockFetch(async (req) => {
    if (req.path === '/lookup') {
      const idx = ++callIdx;
      if (idx === 1) {
        await slowGate.promise;
        return reply(200, { status: 'HIT', score: 0.8, product: { id: 'old_bottle', name: 'Old Slow Bottle', category: '위스키', country: 'Scotland', abv: 40 } });
      }
      if (idx === 2) {
        await fastGate.promise;
        return reply(200, { status: 'HIT', score: 0.95, product: { id: 'new_bottle', name: 'New Fast Bottle', category: '위스키', country: 'Japan', abv: 43 } });
      }
      await afterCloseGate.promise;
      return reply(200, { status: 'HIT', score: 0.9, product: { id: 'stale_after_close', name: 'Stale After Close', category: '위스키', country: 'Ireland', abv: 40 } });
    }
    return reply(200, {});
  });

  let ctx = null;
  function Probe() { ctx = useBU(); return null; }
  const container = fakeDoc.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(React.createElement(BUProvider, null, React.createElement(Probe)));
    });
    await act(async () => {
      ctx.set({
        scanResult: { candidates: [], source: 'vlm', extract: { brand: 'Web', name: 'Query', category: '위스키', country: null, abv: null, confidence: 0.8, box: null } },
        scanResultOn: true,
      });
    });

    // 1) 수동 검색(느림) 시작 → 곧바로 웹 검색(빠름) 시작
    await act(async () => {
      ctx.scanManualSearch('Old');
      ctx.scanWebSearch('');
      fastGate.open();
      await new Promise((r) => setTimeout(r, 25));
    });
    assert.equal(ctx.st.scanResult?.candidates[0]?.id, 'new_bottle', '최신 검색 결과 반영');

    // 느린 이전 검색이 뒤늦게 도착해도 최신 결과를 덮어쓰면 안 됨
    await act(async () => {
      slowGate.open();
      await new Promise((r) => setTimeout(r, 25));
    });
    assert.equal(ctx.st.scanResult?.candidates[0]?.id, 'new_bottle', '늦게 끝난 이전 검색 폐기');

    // 2) 검색 중 결과창 닫기(closeScanResult) → 늦게 도착한 검색 결과는 무효화
    await act(async () => {
      ctx.scanManualSearch('WillClose');
      ctx.closeScanResult();
      afterCloseGate.open();
      await new Promise((r) => setTimeout(r, 25));
    });
    assert.equal(ctx.st.scanResultOn, false);
    assert.equal(ctx.st.scanResult?.candidates[0]?.id, 'new_bottle', '닫기 전 시작된 검색이 결과를 덮지 않음');
  } finally {
    await act(async () => { root.unmount(); });
  }
});

// ── 5. ScannerScreen + BUProvider 통합 (중요 2 · 중요 3 포함) ────────────────

// 라벨 스캔은 로그인해야 쓸 수 있다. 세션이 없으면 로그인시키고, 테스트가 정해 둔 AI 동의를 그 계정으로 옮긴다.
async function signIn(getBU) {
  if (session.getSession()) return;
  const consent = getAiConsent();
  await act(async () => {
    await session.setSession(loginBody({ user: { id: 'user-scan', email: 'scan@b.com', nickname: 'Scan' } }));
    getBU().set({ profile: { name: 'Scan', sub: 'user-scan', joined: 1 } });
  });
  await act(async () => {
    await setAiConsentScope('user-scan');
    if (consent !== 'unset') await setAiConsent(consent);
  });
}

async function mountScanner({ signedIn = true } = {}) {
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
  if (signedIn) await signIn(() => ctx);
  await act(async () => {
    ctx.set({ tab: 'scan' });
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

test('[중요 3] 캐시 안전 가드: 앱 캐시 내부 파일만 삭제하고 사용자 사진첩 원본·경로 우회는 절대 삭제하지 않는다', async () => {
  const cacheFile = 'file:///cache/ImageManipulator/temp.jpg';
  const dcimFile = 'file:///var/mobile/Media/DCIM/100APPLE/IMG_0001.HEIC';
  const androidDcim = 'file:///storage/emulated/0/DCIM/Camera/P1.jpg';
  const traversal = 'file:///cache/../var/mobile/Media/DCIM/secret.jpg';
  const phUri = 'ph://CC95F08C-88C3-4012-9D6D-64A413D254B3/L0/001';

  fsStub.files.add(cacheFile);
  fsStub.files.add(dcimFile);
  fsStub.files.add(androidDcim);
  fsStub.files.add(traversal);

  assert.equal(await isAppCacheFileUri(cacheFile), true);
  assert.equal(await isAppCacheFileUri(dcimFile), false);
  assert.equal(await isAppCacheFileUri(androidDcim), false);
  assert.equal(await isAppCacheFileUri(traversal), false);
  assert.equal(await isAppCacheFileUri(phUri), false);

  assert.equal(await deleteAppCacheFileUri(dcimFile), false);
  assert.equal(await deleteAppCacheFileUri(androidDcim), false);
  assert.equal(await deleteAppCacheFileUri(traversal), false);
  assert.equal(await deleteAppCacheFileUri(phUri), false);
  assert.equal(fsStub.files.has(dcimFile), true, 'iOS 사진첩 원본 보존');
  assert.equal(fsStub.files.has(androidDcim), true, 'Android 사진첩 원본 보존');
  assert.equal(fsStub.files.has(traversal), true, '경로 우회 파일 삭제 금지');

  assert.equal(await deleteAppCacheFileUri(cacheFile), true);
  assert.equal(fsStub.files.has(cacheFile), false, '앱 캐시 임시 파일만 삭제');
});

test('[중요 3] ScannerScreen 촬영·앨범 경로: 성공 시 불필요 원본 캐시·교체 출력 정리, 활성 출력만 추적, 사진첩 원본은 미삭제', async () => {
  const prevLang = getLang();
  setLang('ko');
  await setAiConsent('granted');

  fsStub.files.add('file:///cache/camera/raw-capture.jpg');
  const userPhotoOriginal = 'file:///var/mobile/Media/DCIM/IMG_USER.HEIC';
  fsStub.files.add(userPhotoOriginal);
  pickerStub.__setPickImpl(async () => ({
    canceled: false,
    assets: [{ uri: userPhotoOriginal, width: 4032, height: 3024, mimeType: 'image/heic' }],
  }));

  const scanRequests = [];
  mockFetch((req) => {
    if (req.path === '/scan_base64') {
      scanRequests.push(req.body);
      return reply(200, {
        extraction: { producer: 'Glenfiddich', expression: '12', category: '위스키', country: 'Scotland', abv: 40, confidence: 0.92 },
        result: { status: 'HIT', score: 0.9, product: { id: 'whisky_1260', name: 'Glenfiddich 12', category: '위스키', country: 'Scotland', abv: 40 } },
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
    await act(async () => {
      shutter.onPress();
      await new Promise((r) => setTimeout(r, 30));
    });

    assert.equal(camStub.takePictureCalls.length, 1);
    assert.equal(camStub.takePictureCalls[0].base64, false);
    assert.equal(scanRequests.length, 1);
    assert.equal(scanRequests[0].image_base64, 'JPEG_B64_1_1176x1568');

    // 더 쓰지 않는 원본 카메라 캐시 파일은 즉시 정리되고, 활성 리사이즈 출력만 추적됨
    assert.equal(fsStub.files.has('file:///cache/camera/raw-capture.jpg'), false, '불필요한 원본 카메라 캐시 즉시 삭제');
    const acct = accountId(getBU().st.profile);
    const trackedAfterCam = await getTrackedTempFiles(acct);
    assert.deepEqual(trackedAfterCam, ['file:///cache/ImageManipulator/cam-1.jpg']);

    await act(async () => { await new Promise((r) => setTimeout(r, 350)); });
    await act(async () => { getBU().set({ scanning: false, scanResultOn: false }); });

    // 2) 앨범 선택 1회차 (사용자 사진첩 원본은 절대 삭제하지 않음)
    manipStub.__setHandler(makeFixedSizeHandler(4032, 3024, { outUriPrefix: 'file:///cache/ImageManipulator/album' }));
    const photosBtn = findButtonByLabel(container, (s) => s.includes('사진첩'));
    await act(async () => {
      photosBtn.onPress();
      await new Promise((r) => setTimeout(r, 30));
    });
    assert.equal(fsStub.files.has(userPhotoOriginal), true, '사용자 사진첩 원본은 절대 삭제하지 않음');
    assert.equal(getBU().st.photo, 'file:///cache/ImageManipulator/album-2.jpg');

    // 3) 앨범 선택 2회차 → 교체된 이전 출력(album-2.jpg) 삭제·추적 해제
    const photosBtn2 = findButtonByLabel(container, (s) => s.includes('다른 사진'));
    await act(async () => {
      photosBtn2.onPress();
      await new Promise((r) => setTimeout(r, 30));
    });
    assert.equal(getBU().st.photo, 'file:///cache/ImageManipulator/album-3.jpg');
    assert.equal(fsStub.files.has('file:///cache/ImageManipulator/album-2.jpg'), false, '교체된 이전 출력 즉시 삭제');
    const trackedAfterReplace = await getTrackedTempFiles(acct);
    assert.equal(trackedAfterReplace.includes('file:///cache/ImageManipulator/album-2.jpg'), false, '교체된 출력 추적 해제');
    assert.equal(trackedAfterReplace.includes('file:///cache/ImageManipulator/album-3.jpg'), true);

    // 영역을 고르지 않고 스캔 → 사진 전체를 최신 복사본에서 1568px 로 줄여 전송
    const shutter2 = findButtonByLabel(container, (s) => s.includes('사진 전체 스캔'));
    await act(async () => {
      shutter2.onPress();
      await new Promise((r) => setTimeout(r, 30));
    });
    assert.equal(scanRequests.length, 2);
    assert.equal(scanRequests[1].image_base64, 'JPEG_B64_4_1568x1176');
  } finally {
    await unmount();
    setLang(prevLang);
  }
});

test('ScannerScreen 리사이즈 실패: 원본을 조용히 보내지 않고 다시 시도 안내를 띄운다(촬영·앨범 모두)', async () => {
  const prevLang = getLang();
  setLang('ko');
  await setAiConsent('granted');

  fsStub.files.add('file:///cache/camera/raw-capture.jpg');
  fsStub.files.add('file:///cache/picker/picked-photo.heic');

  const scanCalls = mockFetch(() => reply(200, {}));
  manipStub.__setHandler(makeFixedSizeHandler(3024, 4032, { failOn: 'render' }));

  const { container, getBU, unmount } = await mountScanner();
  try {
    const shutter = findButtonByLabel(container, (s) => s.includes('라벨 스캔'));
    await act(async () => {
      shutter.onPress();
      await new Promise((r) => setTimeout(r, 30));
    });
    assert.equal(scanCalls.filter((c) => c.path === '/scan_base64').length, 0);
    assert.equal(getBU().st.scanning, false);
    assert.equal(fsStub.files.has('file:///cache/camera/raw-capture.jpg'), false, '실패 시 불필요 카메라 캐시 정리');
    assert.ok(collectText(container).join(' ').includes('다시 시도해 주세요'));

    const photosBtn = findButtonByLabel(container, (s) => s.includes('사진첩'));
    await act(async () => {
      photosBtn.onPress();
      await new Promise((r) => setTimeout(r, 30));
    });
    assert.equal(scanCalls.filter((c) => c.path === '/scan_base64').length, 0);
    assert.equal(getBU().st.photo, null);
    assert.equal(fsStub.files.has('file:///cache/picker/picked-photo.heic'), false, '실패 시 앱 캐시 복사본 정리');
    assert.ok(collectText(container).join(' ').includes('다시 시도해 주세요'));
  } finally {
    await unmount();
    setLang(prevLang);
  }
});

test('[중요 2] ScannerScreen: 탭 전환 애니메이션 중(마운트 유지) 스캔 탭을 떠나면 촬영·앨범 모두 무효화되고 다시 돌아와도 살아나지 않는다', async () => {
  const prevLang = getLang();
  setLang('ko');
  await setAiConsent('granted');

  // 1) 촬영 중 스캔 탭 이탈 → 복귀 후 완료되어도 전송 금지 + 생성 파일 즉시 삭제
  const camGate = gate();
  manipStub.__setHandler((_src, _opts, rec) => ({
    resize() { return this; },
    release() { rec.ctxReleased = true; },
    async renderAsync() {
      await camGate.promise;
      return {
        width: 1176,
        height: 1568,
        release() { rec.refReleaseCount += 1; },
        async saveAsync() {
          const uri = `file:///cache/ImageManipulator/aborted-cam-${rec.id}.jpg`;
          fsStub.files.add(uri);
          return { uri, width: 1176, height: 1568, base64: 'ABORTED_CAM_B64' };
        },
      };
    },
  }));

  const scanCalls = mockFetch(() => reply(200, {}));
  const { container, getBU, unmount } = await mountScanner();
  try {
    const shutter = findButtonByLabel(container, (s) => s.includes('라벨 스캔'));
    await act(async () => {
      shutter.onPress();
      await new Promise((r) => setTimeout(r, 20));
    });

    // 스캔 탭 이탈 (화면은 언마운트하지 않음 — 탭 전환 애니메이션 모사) 후 곧바로 스캔 탭 복귀
    await act(async () => { getBU().set({ tab: 'universe' }); });
    await act(async () => { getBU().set({ tab: 'scan' }); });

    await act(async () => {
      camGate.open();
      await new Promise((r) => setTimeout(r, 30));
    });

    assert.equal(scanCalls.filter((c) => c.path === '/scan_base64').length, 0, '탭 이탈 뒤 복귀해도 이전 촬영은 살아나지 않음');
    assert.equal(getBU().st.scanning, false);
    assert.equal(fsStub.files.has('file:///cache/ImageManipulator/aborted-cam-1.jpg'), false, '폐기된 촬영 출력 즉시 삭제');

    // 2) 앨범 선택 리사이즈 중 스캔 탭 이탈 → photo 미반영 + 생성 파일 즉시 삭제
    const albumGate = gate();
    manipStub.__setHandler((_src, _opts, rec) => ({
      resize() { return this; },
      release() { rec.ctxReleased = true; },
      async renderAsync() {
        await albumGate.promise;
        return {
          width: 1568,
          height: 1176,
          release() { rec.refReleaseCount += 1; },
          async saveAsync() {
            const uri = `file:///cache/ImageManipulator/aborted-album-${rec.id}.jpg`;
            fsStub.files.add(uri);
            return { uri, width: 1568, height: 1176, base64: 'ABORTED_ALBUM_B64' };
          },
        };
      },
    }));

    const photosBtn = findButtonByLabel(container, (s) => s.includes('사진첩'));
    await act(async () => {
      photosBtn.onPress();
      await new Promise((r) => setTimeout(r, 20));
    });
    await act(async () => { getBU().set({ tab: 'atlas' }); });
    await act(async () => {
      albumGate.open();
      await new Promise((r) => setTimeout(r, 30));
    });
    assert.equal(getBU().st.photo, null, '탭 이탈 후 완료된 앨범 선택은 상태에 반영하지 않음');
    assert.equal(fsStub.files.has('file:///cache/ImageManipulator/aborted-album-2.jpg'), false, '폐기된 앨범 출력 즉시 삭제');
  } finally {
    await unmount();
    setLang(prevLang);
  }
});

test('[중요 3] ScannerScreen 중복 촬영 방지 및 탈퇴·계정 전환 후 늦게 생성된 JPEG 는 이전 계정 목록에 재등록하지 않고 즉시 삭제한다', async () => {
  const prevLang = getLang();
  setLang('ko');
  await session.setSession(loginBody({ access_token: 'ACC-A', refresh_token: 'REF-A', user: { id: 'user-A', email: 'a@b.com', nickname: 'A' } }));
  await setAiConsentScope('user-A');
  await setAiConsent('granted');

  fsStub.files.add('file:///cache/camera/raw-capture.jpg');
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
          const uri = 'file:///cache/ImageManipulator/delayed-a.jpg';
          fsStub.files.add(uri);
          return { uri, width: 1176, height: 1568, base64: 'DELAYED_A_B64' };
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
      shutter.onPress();
      shutter.onPress();
      await new Promise((r) => setTimeout(r, 20));
    });
    assert.equal(camStub.takePictureCalls.length, 1, '중복 셔터 탭 차단');

    // 리사이즈 완료 전 다른 계정(user-B)으로 전환(또는 user-A 탈퇴 정리 완료 후)
    await act(async () => {
      await session.setSession(loginBody({ access_token: 'ACC-B', refresh_token: 'REF-B', user: { id: 'user-B', email: 'b@b.com', nickname: 'B' } }));
      await setAiConsentScope('user-B');
      await setAiConsent('granted');
      resizeGate.open();
      await new Promise((r) => setTimeout(r, 30));
    });

    assert.equal(scanCalls.filter((c) => c.path === '/scan_base64').length, 0, '계정 전환 뒤 도착한 리사이즈 결과는 폐기');
    assert.equal(getBU().st.scanning, false);

    // [중요 3] 폐기된 결과물은 이전 계정(user-A) 목록에 다시 등록하지 않고, 캐시에서 즉시 삭제
    const userAFiles = await getTrackedTempFiles('user-A');
    assert.deepEqual(userAFiles, [], '폐기된 JPEG 는 이전 계정 임시 파일 목록에 재등록 금지');
    assert.equal(fsStub.files.has('file:///cache/camera/raw-capture.jpg'), false, '원본 캐시 즉시 삭제');
    assert.equal(fsStub.files.has('file:///cache/ImageManipulator/delayed-a.jpg'), false, '늦게 생성된 JPEG 즉시 삭제');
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
    assert.equal(camStub.takePictureCalls.length, 0);
    assert.equal(pickerStub.pickCalls.length, 0);
    assert.equal(manipStub.calls.length, 0);
    assert.equal(scanCalls.filter((c) => c.path === '/scan_base64').length, 0);
  } finally {
    await unmount();
    setLang(prevLang);
  }
});

test('[재리뷰 1] iOS /var 와 /private/var 를 같은 경로로 정규화하고, await 중 탭 전환 시 이전 상태·파일을 보존한 채 새 파일만 버린다', async () => {
  const prevCacheUri = fsStub.Paths.cache.uri;
  const prevLang = getLang();
  setLang('ko');
  await setAiConsent('granted');

  // (a) iOS /var ↔ /private/var 정규화 확인
  try {
    fsStub.Paths.cache.uri = 'file:///var/mobile/Containers/Data/Application/APP/Library/Caches/';
    const privCacheFile = 'file:///private/var/mobile/Containers/Data/Application/APP/Library/Caches/ImageManipulator/ios.jpg';
    const privDcim = 'file:///private/var/mobile/Media/DCIM/100APPLE/IMG_0001.HEIC';
    fsStub.files.add(privCacheFile);
    fsStub.files.add(privDcim);

    assert.equal(await isAppCacheFileUri(privCacheFile), true, '/private/var 캐시 경로를 /var 캐시로 인식');
    assert.equal(await isAppCacheFileUri(privDcim), false, '/private/var/mobile/Media/DCIM 은 캐시 밖');
    assert.equal(await deleteAppCacheFileUri(privCacheFile), true);
    assert.equal(fsStub.files.has(privCacheFile), false);
    assert.equal(fsStub.files.has(privDcim), true);

    // 반대 방향: Paths.cache.uri 가 /private/var 이고 파일 URI 가 /var 인 경우
    fsStub.Paths.cache.uri = 'file:///private/var/mobile/Containers/Data/Application/APP/Library/Caches/';
    const varCacheFile = 'file:///var/mobile/Containers/Data/Application/APP/Library/Caches/ImageManipulator/ios2.jpg';
    assert.equal(await isAppCacheFileUri(varCacheFile), true);
  } finally {
    fsStub.Paths.cache.uri = prevCacheUri;
  }

  // (b) 기존 사진(prevPhoto)이 화면에 표시된 상태에서 새 사진 준비 await 중 탭 전환 →
  //     이전 사진과 st.photo 는 그대로 보존되고 새 파일만 삭제된다.
  const prevPhoto = 'file:///cache/ImageManipulator/keep-prev.jpg';
  fsStub.files.add(prevPhoto);

  const pickGate = gate();
  manipStub.__setHandler((_src, _opts, rec) => ({
    resize() { return this; },
    release() { rec.ctxReleased = true; },
    async renderAsync() {
      await pickGate.promise;
      return {
        width: 1568,
        height: 1176,
        release() { rec.refReleaseCount += 1; },
        async saveAsync() {
          const uri = `file:///cache/ImageManipulator/new-discard-${rec.id}.jpg`;
          fsStub.files.add(uri);
          return { uri, width: 1568, height: 1176, base64: 'NEW_B64' };
        },
      };
    },
  }));

  mockFetch(() => reply(200, {}));
  const { container, getBU, unmount } = await mountScanner();
  try {
    await act(async () => {
      getBU().set({ photo: prevPhoto, photoSize: { width: 1568, height: 1176 } });
    });
    const photosBtn = findButtonByLabel(container, (s) => s.includes('다른 사진'));
    await act(async () => {
      photosBtn.onPress();
      await new Promise((r) => setTimeout(r, 20));
    });

    // prepareScanImage await 중 스캔 탭 이탈
    await act(async () => { getBU().set({ tab: 'universe' }); });
    await act(async () => {
      pickGate.open();
      await new Promise((r) => setTimeout(r, 30));
    });

    assert.equal(getBU().st.photo, prevPhoto, '무효화된 교체 시 이전 st.photo 유지');
    assert.equal(fsStub.files.has(prevPhoto), true, '무효화된 교체 시 이전 파일은 절대 먼저 지우지 않음');
    assert.equal(fsStub.files.has('file:///cache/ImageManipulator/new-discard-1.jpg'), false, '새 파일만 폐기·삭제');
  } finally {
    await unmount();
    setLang(prevLang);
  }
});

test('[재리뷰 2] 임시 파일 목록 직렬 큐: removeItem 지연 뒤 재시작해도 새 파일이 보존되고, 삭제 실패 시 추적을 유지하며 비정상 출력 실패도 활성 계정에만 추적한다', async () => {
  // (a) removeItem 지연 경합: untrack(old) → track(new) 직렬화 후 재시작(메모리 초기화)
  const acct = 'user-queue';
  const oldUri = 'file:///cache/ImageManipulator/old.jpg';
  const newUri = 'file:///cache/ImageManipulator/new.jpg';
  await trackTempFileUri(acct, oldUri);

  const removeGate = gate();
  asyncStore.hooks.onRemove = async (k) => {
    if (k === `bu:temp-files:v1:${acct}`) {
      await removeGate.promise;
    }
  };

  const pUntrack = untrackTempFileUri(acct, oldUri);
  const pTrack = trackTempFileUri(acct, newUri);
  await new Promise((r) => setTimeout(r, 20));
  removeGate.open();
  await Promise.all([pUntrack, pTrack]);
  asyncStore.hooks.onRemove = null;

  // 앱 재시작 시뮬레이션(메모리 캐시 비움) → 저장소에서 newUri 가 반드시 살아 있어야 함
  clearTrackedTempFilesMemory();
  assert.deepEqual(await getTrackedTempFiles(acct), [newUri], '지연된 removeItem 이 뒤따른 track 을 지우지 못함');

  // (b) 삭제 실패 시 추적 유지, 이미 없는 파일은 삭제 성공으로 보고 추적 해제
  const stuckUri = 'file:///cache/ImageManipulator/stuck.jpg';
  const alreadyGoneUri = 'file:///cache/ImageManipulator/already-gone.jpg';
  fsStub.files.add(stuckUri);
  fsStub.failDelete.add(stuckUri);
  await trackTempFileUri(acct, stuckUri);
  await trackTempFileUri(acct, alreadyGoneUri);

  assert.equal(await cleanupTempFileUri(acct, stuckUri), false);
  assert.equal((await getTrackedTempFiles(acct)).includes(stuckUri), true, '삭제 실패한 파일은 목록에 유지');

  assert.equal(await cleanupTempFileUri(acct, alreadyGoneUri), true, '이미 없는 파일은 삭제 성공으로 간주');
  assert.equal((await getTrackedTempFiles(acct)).includes(alreadyGoneUri), false, '이미 없는 파일은 추적 해제');

  // 이후 장애 해제 → 탈퇴 정리에서 재시도 삭제 성공
  fsStub.failDelete.delete(stuckUri);
  const delOut = await deleteTempFilesForAccount(acct);
  assert.deepEqual(delOut.failedUris, []);
  assert.equal(fsStub.files.has(stuckUri), false);

  // (c) prepareImage 비정상 출력(base64 누락)의 삭제 실패: 활성 계정에서는 추적되고, 탈퇴·전환 계정은 부활하지 않음
  const prevLang = getLang();
  setLang('ko');
  await setAiConsent('granted');
  mockFetch(() => reply(200, {}));

  const orphanUri = 'file:///cache/ImageManipulator/orphan-1.jpg';
  fsStub.failDelete.add(orphanUri);
  manipStub.__setHandler(makeFixedSizeHandler(3024, 4032, { outUriPrefix: 'file:///cache/ImageManipulator/orphan', omitBase64: true }));

  const { container, getBU, unmount } = await mountScanner();
  try {
    const shutter = findButtonByLabel(container, (s) => s.includes('라벨 스캔'));
    await act(async () => {
      shutter.onPress();
      await new Promise((r) => setTimeout(r, 30));
    });
    const activeAcct = accountId(getBU().st.profile);
    assert.ok((await getTrackedTempFiles(activeAcct)).includes(orphanUri), '활성 계정에서 비정상 출력 삭제 실패 시 추적 목록에 등록');
  } finally {
    await unmount();
    setLang(prevLang);
  }
});

test('[재리뷰 3] authorizedFetch: 첫 토큰(ensureFreshSession) 대기 중 A→B 계정 전환 시 전송을 차단하고, 정상 만료 갱신은 통과한다', async () => {
  // (a) 만료된 세션 A 가 ensureFreshSession 에서 refresh 를 기다리는 동안 A→B 전환
  await session.setSession(loginBody({ access_token: 'ACC-A-EXP', refresh_token: 'REF-A', expires_in: 0, user: { id: 'user-A', email: 'a@b.com', nickname: 'A' } }));

  const refreshGate = gate();
  const apiCalls = [];
  mockFetch(async (req) => {
    if (req.path === '/v1/auth/refresh') {
      await refreshGate.promise;
      return reply(200, loginBody({ access_token: 'ACC-A-NEW', refresh_token: 'REF-A2', expires_in: 900, user: { id: 'user-A', email: 'a@b.com', nickname: 'A' } }));
    }
    apiCalls.push(req);
    return reply(200, { ok: true });
  });

  const pending = session.authorizedFetch('https://api.bottleuniverse.test/v1/users/me/scans');
  await new Promise((r) => setTimeout(r, 15));

  // A → B 전환 (epoch 변경)
  await session.setSession(loginBody({ access_token: 'ACC-B', refresh_token: 'REF-B', expires_in: 900, user: { id: 'user-B', email: 'b@b.com', nickname: 'B' } }));
  refreshGate.open();

  await assert.rejects(
    () => pending,
    (e) => e instanceof AuthError && (e.code === 'session_changed' || e.code === 'invalid_refresh_token'),
  );
  assert.equal(apiCalls.length, 0, 'A→B 전환 뒤 A 또는 B 토큰으로 보호 API 요청이 나가면 안 됨');

  // (b) 정상 만료 갱신(같은 세션 B, epoch 불변): ensureFreshSession 갱신 후 정상 전송
  await session.setSession(loginBody({ access_token: 'ACC-B-EXP', refresh_token: 'REF-B-EXP', expires_in: 0, user: { id: 'user-B', email: 'b@b.com', nickname: 'B' } }));
  const okCalls = mockFetch((req) => {
    if (req.path === '/v1/auth/refresh') {
      return reply(200, loginBody({ access_token: 'ACC-B-FRESH', refresh_token: 'REF-B-2', expires_in: 900, user: { id: 'user-B', email: 'b@b.com', nickname: 'B' } }));
    }
    return reply(200, { items: [] });
  });

  const okRes = await session.authorizedFetch('https://api.bottleuniverse.test/v1/users/me/scans');
  assert.equal(okRes.status, 200);
  const scanCall = okCalls.find((c) => c.path === '/v1/users/me/scans');
  assert.equal(scanCall?.headers.Authorization, 'Bearer ACC-B-FRESH');
});

test('[최종 1건] A→로그아웃→B 및 셔터 소유자 가드: A 가 고른 사진은 로그아웃 시 비워지고 원래 계정 기준으로 정리되며 B 토큰으로 전송되지 않는다', async () => {
  const prevLang = getLang();
  setLang('ko');
  await session.setSession(loginBody({ access_token: 'ACC-A', refresh_token: 'REF-A', user: { id: 'user-A', email: 'a@b.com', nickname: 'A' } }));
  await setAiConsentScope('user-A');
  await setAiConsent('granted');

  const scanCalls = [];
  mockFetch((req) => {
    if (req.path === '/v1/auth/me') {
      return reply(200, { id: 'user-A', email: 'a@b.com', display_name: 'A', nickname: 'A', is_email_verified: true });
    }
    if (req.path === '/scan_base64') {
      scanCalls.push(req);
      return reply(200, { extraction: {}, result: { status: 'MISS' } });
    }
    return reply(200, {});
  });

  manipStub.__setHandler(makeFixedSizeHandler(4032, 3024, { outUriPrefix: 'file:///cache/ImageManipulator/a-pick' }));
  const { container, getBU, unmount } = await mountScanner();
  try {
    const deadline = Date.now() + 1000;
    while (getBU().st.profile?.sub !== 'user-A' && Date.now() < deadline) {
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    }
    assert.equal(getBU().st.profile?.sub, 'user-A');
    await act(async () => {
      await setAiConsentScope('user-A');
      await setAiConsent('granted');
    });

    // A 가 앨범 사진 선택
    const photosBtn = findButtonByLabel(container, (s) => s.includes('사진첩'));
    await act(async () => {
      photosBtn.onPress();
      await new Promise((r) => setTimeout(r, 30));
    });
    const aPhotoUri = 'file:///cache/ImageManipulator/a-pick-1.jpg';
    assert.equal(getBU().st.photo, aPhotoUri);
    assert.equal(getBU().st.photoOwner?.accountId, 'user-A');
    assert.equal(fsStub.files.has(aPhotoUri), true);

    // A 로그아웃 → photo·photoOwner·capture·scanResult 비워지고 A 계정 기준으로 캐시 파일 삭제
    await act(async () => {
      getBU().logout();
      await new Promise((r) => setTimeout(r, 40));
    });
    assert.equal(getBU().st.photo, null);
    assert.equal(getBU().st.photoOwner, null);
    assert.equal(getBU().st.capture, null);
    assert.equal(getBU().st.scanResult, null);
    assert.equal(fsStub.files.has(aPhotoUri), false, '로그아웃 시 A 의 임시 사진 캐시 삭제');
    assert.deepEqual(await getTrackedTempFiles('user-A'), [], '로그아웃 시 A 의 임시 파일 추적 해제');

    // B 로그인 (카메라 off 상태에서 셔터를 눌러도 A 사진은 전송되지 않음)
    await act(async () => {
      await session.setSession(loginBody({ access_token: 'ACC-B', refresh_token: 'REF-B', user: { id: 'user-B', email: 'b@b.com', nickname: 'B' } }));
      await setAiConsentScope('user-B');
      await setAiConsent('granted');
      getBU().set({ profile: { name: 'B', sub: 'user-B', joined: Date.now() }, camOn: false });
      await new Promise((r) => setTimeout(r, 30));
    });

    // 방어선 2: 설령 photo 에 A 소유 URI 가 남아 있더라도 셔터 전송 직전 소유자·epoch 불일치로 차단 + 원래 계정 정리
    const staleAUri = 'file:///cache/ImageManipulator/stale-a.jpg';
    fsStub.files.add(staleAUri);
    await trackTempFileUri('user-A', staleAUri);
    await act(async () => {
      getBU().set({ photo: staleAUri, photoSize: { width: 1568, height: 1176 }, photoOwner: { accountId: 'user-A', epoch: session.getSessionEpoch() - 1 } });
    });
    const shutterB = findButtonByLabel(container, (s) => s.includes('사진 전체 스캔'));
    await act(async () => {
      shutterB.onPress();
      await new Promise((r) => setTimeout(r, 30));
    });
    assert.equal(scanCalls.length, 0, 'B 토큰으로 A 의 사진이 /scan_base64 에 전송되면 안 됨');
    assert.equal(getBU().st.photo, null);
    assert.equal(fsStub.files.has(staleAUri), false, '불일치 감지 시 원래 계정(A) 기준으로 캐시 정리');
    assert.deepEqual(await getTrackedTempFiles('user-A'), []);
  } finally {
    await unmount();
    setLang(prevLang);
  }
});

test('[최종 1건] 로그아웃하지 않고 다른 계정으로 로그인: 앞 계정이 고른 사진은 넘어가지 않고 앞 계정 기준으로 정리된다', async () => {
  const prevLang = getLang();
  setLang('ko');
  await setAiConsent('granted');

  const scanCalls = [];
  mockFetch((req) => {
    if (req.path === '/v1/auth/email/login') {
      return reply(200, loginBody({ access_token: 'ACC-C', refresh_token: 'REF-C', user: { id: 'user-C', email: 'c@b.com', nickname: 'C' } }));
    }
    if (req.path === '/scan_base64') {
      scanCalls.push(req);
      return reply(200, { extraction: {}, result: { status: 'MISS' } });
    }
    return reply(200, {});
  });

  manipStub.__setHandler(makeFixedSizeHandler(4032, 3024, { outUriPrefix: 'file:///cache/ImageManipulator/first-pick' }));
  const { container, getBU, unmount } = await mountScanner();
  try {
    const photosBtn = findButtonByLabel(container, (s) => s.includes('사진첩'));
    await act(async () => {
      photosBtn.onPress();
      await new Promise((r) => setTimeout(r, 30));
    });
    const uri = 'file:///cache/ImageManipulator/first-pick-1.jpg';
    const acct = accountId(getBU().st.profile);
    assert.equal(getBU().st.photo, uri);
    assert.equal(getBU().st.photoOwner?.accountId, acct);
    assert.equal(fsStub.files.has(uri), true);

    await act(async () => {
      getBU().set({ authEmail: 'c@b.com', authPassword: 'Password123!' });
    });
    await act(async () => {
      await getBU().emailLogin();
      await new Promise((r) => setTimeout(r, 40));
    });

    assert.equal(getBU().st.profile?.sub, 'user-C');
    assert.equal(getBU().st.photo, null, '앞 계정이 고른 사진은 로그인 후 비워짐');
    assert.equal(getBU().st.photoOwner, null);
    assert.equal(getBU().st.capture, null);
    assert.equal(getBU().st.scanResult, null);
    assert.equal(fsStub.files.has(uri), false, '앞 계정의 임시 사진 삭제');
    assert.deepEqual(await getTrackedTempFiles(acct), [], '앞 계정의 임시 파일 추적 해제');
    assert.equal(scanCalls.length, 0);
  } finally {
    await unmount();
    setLang(prevLang);
  }
});

test('[최종 1건] 같은 세션 탭 복귀: 탭을 오가며 언마운트·리마운트되고 정상 토큰 갱신이 일어나도 사진이 유지되어 정상 스캔된다', async () => {
  const prevLang = getLang();
  setLang('ko');
  await session.setSession(loginBody({ access_token: 'ACC-1', refresh_token: 'REF-1', user: { id: 'user-stay', email: 's@b.com', nickname: 'Stay' } }));
  await setAiConsentScope('user-stay');
  await setAiConsent('granted');

  const scanCalls = [];
  mockFetch((req) => {
    if (req.path === '/v1/auth/me') {
      return reply(200, { id: 'user-stay', email: 's@b.com', display_name: 'Stay', nickname: 'Stay', is_email_verified: true });
    }
    if (req.path === '/scan_base64' && req.headers.Authorization === 'Bearer ACC-1') {
      scanCalls.push(req);
      return reply(401, { error: { code: 'invalid_access_token' } });
    }
    if (req.path === '/v1/auth/refresh') {
      return reply(200, loginBody({ access_token: 'ACC-2', refresh_token: 'REF-2', user: { id: 'user-stay', email: 's@b.com', nickname: 'Stay' } }));
    }
    if (req.path === '/scan_base64' && req.headers.Authorization === 'Bearer ACC-2') {
      scanCalls.push(req);
      return reply(200, {
        extraction: { producer: 'Glenfiddich', expression: '12', category: '위스키', country: 'Scotland', abv: 40, confidence: 0.92 },
        result: { status: 'HIT', score: 0.9, product: { id: 'whisky_1260', name: 'Glenfiddich 12', category: '위스키', country: 'Scotland', abv: 40 } },
      });
    }
    return reply(200, {});
  });

  manipStub.__setHandler(makeFixedSizeHandler(4032, 3024, { outUriPrefix: 'file:///cache/ImageManipulator/stay' }));

  let ctx = null;
  function Probe() { ctx = useBU(); return null; }
  function TabHost() {
    const { st } = useBU();
    return st.tab === 'scan' ? React.createElement(ScannerScreen) : null;
  }
  const container = fakeDoc.createElement('div');
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(React.createElement(BUProvider, null, React.createElement(Probe), React.createElement(TabHost)));
    });
    const deadline = Date.now() + 1000;
    while (ctx.st.profile?.sub !== 'user-stay' && Date.now() < deadline) {
      await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    }
    await act(async () => {
      await setAiConsentScope('user-stay');
      await setAiConsent('granted');
      ctx.set({ tab: 'scan' });
    });

    // 1) 스캔 탭에서 사진 선택
    const photosBtn = findButtonByLabel(container, (s) => s.includes('사진첩'));
    await act(async () => {
      photosBtn.onPress();
      await new Promise((r) => setTimeout(r, 30));
    });
    const firstUri = 'file:///cache/ImageManipulator/stay-1.jpg';
    assert.equal(ctx.st.photo, firstUri);
    assert.equal(ctx.st.photoOwner?.accountId, 'user-stay');

    // 2) 같은 세션에서 다른 탭으로 이동(ScannerScreen 언마운트 → 메모리 base64 초기화) 후 스캔 탭 복귀
    await act(async () => { ctx.set({ tab: 'universe' }); });
    await act(async () => { ctx.set({ tab: 'scan' }); });
    assert.equal(ctx.st.photo, firstUri, '같은 세션 탭 복귀 시 선택한 사진 유지');

    // 3) 스캔 실행 → 전송용 준비 + 401 정상 토큰 갱신(epoch 유지) 후 ACC-2 로 전송 성공
    const shutter = findButtonByLabel(container, (s) => s.includes('사진 전체 스캔'));
    await act(async () => {
      shutter.onPress();
      await new Promise((r) => setTimeout(r, 40));
    });
    assert.equal(scanCalls.length, 2, '401 후 정상 토큰 갱신 재전송 포함 2회');
    assert.equal(scanCalls[1].headers.Authorization, 'Bearer ACC-2');
    assert.equal(scanCalls[1].body.image_base64, 'JPEG_B64_2_1568x1176');
    assert.equal(fsStub.files.has(firstUri), true, '영역을 다시 맞출 수 있게 고른 사진은 보존');
  } finally {
    await act(async () => { root.unmount(); });
    setLang(prevLang);
  }
});

test('startScan: 서버 응답이 타임아웃되면 무한 로딩 없이 scanning=false 와 TIMEOUT 결과로 종료한다', async () => {
  await setAiConsent('granted');
  setScanHttpTimeoutForTest(40);
  globalThis.fetch = (_url, init) => new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true });
  });

  const { getBU, unmount } = await mountScanner({ signedIn: false });
  try {
    await act(async () => {
      getBU().startScan('RESIZED_B64', 'file:///cache/ImageManipulator/t.jpg');
    });
    assert.equal(getBU().st.scanning, true);

    const deadline = Date.now() + 4500;
    while (getBU().st.scanning && Date.now() < deadline) {
      await act(async () => { await new Promise((r) => setTimeout(r, 100)); });
    }
    assert.equal(getBU().st.scanning, false);
    assert.equal(getBU().st.scanResultOn, true);
    assert.equal(getBU().st.scanResult?.error, 'TIMEOUT');
  } finally {
    await unmount();
  }
});

// ── 6. 사진첩 자르기 화면과 재스캔 흐름 (#19) ───────────────────────────────

const HIT = {
  extraction: { producer: 'Macallan', expression: '17', category: '위스키', country: 'Scotland', abv: 43, confidence: 0.95 },
  result: { status: 'HIT', score: 0.95, product: { id: 'whisky_wd_0031', name: 'The Macallan 17', category: '위스키', country: 'Scotland', abv: 43 } },
};
const settle = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const press = async (container, label) => {
  const btn = findButtonByLabel(container, (s) => s.includes(label));
  assert.ok(btn, `버튼 없음: ${label}`);
  await act(async () => { btn.onPress(); });
  await settle();
};
// 스캐너와 결과창을 앱처럼 함께 띄운다(결과창 → 스캐너 동작 전달까지 확인)
async function mountScanFlow({ Toast } = {}) {
  setLang('ko');
  await setAiConsent('granted');
  let ctx = null;
  const Probe = () => { ctx = useBU(); return null; };
  const Host = () => {
    const { st } = useBU();
    return React.createElement(React.Fragment, null,
      st.tab === 'scan' ? React.createElement(ScannerScreen) : null,
      st.scanResultOn ? React.createElement(ScanResult) : null,
      Toast && Toast.showScanReady(st) ? React.createElement(Toast.ScanReadyToast) : null);
  };
  const container = fakeDoc.createElement('div');
  const root = createRoot(container);
  await act(async () => {
    root.render(React.createElement(BUProvider, null, React.createElement(Probe), React.createElement(Host)));
  });
  await settle();
  await signIn(() => ctx);
  await act(async () => { ctx.set({ tab: 'scan' }); });
  await settle();
  return { container, getBU: () => ctx, unmount: () => act(async () => { root.unmount(); }) };
}
const waitResult = async (getBU) => {
  const end = Date.now() + 5000;
  while (!getBU().st.scanResultOn && Date.now() < end) await settle(50);
  assert.equal(getBU().st.scanResultOn, true);
};

test('[#19] 고른 부분만 원본 해상도에서 잘라 보내고, 영역 다시 맞추기로 돌아오면 사진과 상자가 그대로 남는다', async () => {
  const prevLang = getLang();
  const sent = [];
  mockFetch((req) => { if (req.path === '/scan_base64') { sent.push(req.body.image_base64); return reply(200, HIT); } return reply(200, {}); });
  manipStub.__setHandler(makeFixedSizeHandler(4032, 3024));
  const { container, getBU, unmount } = await mountScanFlow();
  try {
    await press(container, '사진첩');
    const source = getBU().st.photo;
    assert.deepEqual(getBU().st.photoSize, { width: 4032, height: 3024 }, '작업용 복사본은 12MP 를 줄이지 않는다');
    assert.equal(manipStub.calls[0].saveOptions.base64, false, '고르기만 한 사진은 base64 를 만들지 않는다');
    assert.equal(sent.length, 0, '고르기만 해서는 아무것도 전송하지 않는다');

    await act(async () => { getBU().set({ photoCrop: { x: 0.25, y: 0.25, w: 0.25, h: 0.5 } }); });
    await press(container, '이 부분 스캔');
    assert.equal(manipStub.calls[1].source, source);
    assert.equal(manipStub.calls[1].loadOptions, null, '자르기 전에는 디코딩 축소를 하지 않는다');
    assert.deepEqual(manipStub.calls[1].crops, [{ originX: 1008, originY: 756, width: 1008, height: 1512 }]);
    assert.deepEqual(sent, ['JPEG_B64_2_1008x1512'], '잘라 낸 조각만 전송');
    await waitResult(getBU);
    const firstCapture = getBU().st.capture;
    assert.notEqual(firstCapture, source);

    await press(container, '영역 다시 맞추기');
    assert.equal(getBU().st.scanResultOn, false);
    assert.equal(getBU().st.photo, source);
    assert.deepEqual(getBU().st.photoCrop, { x: 0.25, y: 0.25, w: 0.25, h: 0.5 });
    assert.equal(sent.length, 1, '돌아오기만 해서는 다시 보내지 않는다');

    await act(async () => { getBU().set({ photoCrop: { x: 0.5, y: 0.25, w: 0.25, h: 0.5 } }); });
    await press(container, '이 부분 스캔');
    assert.equal(manipStub.calls[2].crops[0].originX, 2016);
    assert.equal(fsStub.files.has(firstCapture), false, '이전에 보낸 조각은 정리');
    assert.equal(fsStub.files.has(source), true);
    await waitResult(getBU);

    // 등록하면 사진·조각을 모두 비운다
    const lastCapture = getBU().st.capture;
    await act(async () => { getBU().pickCandidate(getBU().st.scanResult.candidates[0]); });
    await settle();
    const { photo, photoOwner, photoSize, photoCrop, capture } = getBU().st;
    assert.deepEqual({ photo, photoOwner, photoSize, photoCrop, capture }, { photo: null, photoOwner: null, photoSize: null, photoCrop: null, capture: null });
    assert.equal(fsStub.files.has(source), false);
    assert.equal(fsStub.files.has(lastCapture), false);
  } finally { await unmount(); setLang(prevLang); }
});

test('[#19] 카메라로 돌아가기·카메라로 찍기는 사진을 비우고 카메라를 다시 보여 준다', async () => {
  const prevLang = getLang();
  mockFetch((req) => (req.path === '/scan_base64' ? reply(200, HIT) : reply(200, {})));
  manipStub.__setHandler(makeFixedSizeHandler(3024, 4032));
  const { container, getBU, unmount } = await mountScanFlow();
  try {
    await press(container, '사진첩');
    const first = getBU().st.photo;
    await press(container, '‹ 카메라');
    assert.equal(getBU().st.photo, null);
    assert.equal(fsStub.files.has(first), false);
    assert.ok(findButtonByLabel(container, (s) => s.includes('라벨 스캔')), '셔터가 다시 보인다');

    await press(container, '사진첩');
    await press(container, '사진 전체 스캔');
    await waitResult(getBU);
    await press(container, '카메라로 찍기');
    assert.equal(getBU().st.photo, null);
    assert.equal(getBU().st.scanResultOn, false);
    await press(container, '라벨 스캔');
    assert.equal(camStub.takePictureCalls.length, 1, '이전 사진이 아니라 새로 촬영한다');
  } finally { await unmount(); setLang(prevLang); }
});

test('[#19] 결과창: 서버 오류일 때만 같은 사진 재시도를 보여 주고, 다른 사진은 앨범을 다시 연다', async () => {
  const prevLang = getLang();
  let mode = 500;
  const sent = [];
  mockFetch((req) => {
    if (req.path !== '/scan_base64') return reply(200, {});
    sent.push(req.body.image_base64);
    return mode === 500 ? reply(500, {}) : reply(200, { extraction: {}, result: { status: 'MISS' } });
  });
  manipStub.__setHandler(makeFixedSizeHandler(3024, 4032));
  const { container, getBU, unmount } = await mountScanFlow();
  try {
    await press(container, '사진첩');
    await press(container, '사진 전체 스캔');
    await waitResult(getBU);
    mode = 200;
    await press(container, '같은 사진으로 다시 시도');
    assert.equal(sent.length, 2);
    assert.equal(getBU().st.scanIntent, null, '한 번만 실행');
    await waitResult(getBU);
    assert.equal(findButtonByLabel(container, (s) => s.includes('같은 사진으로 다시 시도')), null, '라벨을 못 읽은 경우에는 권하지 않는다');
    // 다른 탭에서 결과를 보다가 눌러도 스캔 탭으로 와서 앨범이 열린다
    await act(async () => { getBU().set({ tab: 'atlas' }); });
    await press(container, '다른 사진');
    assert.equal(getBU().st.tab, 'scan');
    assert.equal(pickerStub.pickCalls.length, 2);
    assert.equal(sent.length, 2);
  } finally { await unmount(); setLang(prevLang); }
});

test('[#19] 사진 불러오는 중 표시·버튼 잠금·취소: 취소하면 바로 다시 쓸 수 있고 늦게 도착한 사진은 버린다', async () => {
  const prevLang = getLang();
  mockFetch(() => reply(200, {}));
  manipStub.__setHandler(makeFixedSizeHandler(4032, 3024));
  const slow = gate();
  const late = 'file:///cache/picker/late.heic';
  pickerStub.__setPickImpl(async () => {
    await slow.promise;
    fsStub.files.add(late);
    return { canceled: false, assets: [{ uri: late, width: 4032, height: 3024 }] };
  });
  const { container, getBU, unmount } = await mountScanFlow();
  try {
    await press(container, '사진첩');
    assert.ok(collectText(container).join(' ').includes('사진 불러오는 중'));
    assert.equal(findButtonByLabel(container, (s) => s.includes('라벨 스캔')).disabled, true);
    await press(container, '취소');
    assert.equal(collectText(container).join(' ').includes('사진 불러오는 중'), false);
    assert.equal(findButtonByLabel(container, (s) => s.includes('라벨 스캔')).disabled, false);
    await act(async () => { slow.open(); });
    await settle();
    assert.equal(getBU().st.photo, null);
    assert.equal(fsStub.files.has(late), false, '늦게 온 사진 파일 정리');
    assert.equal(manipStub.calls.length, 0);
    pickerStub.__setPickImpl(async () => ({ canceled: true, assets: null }));
    await press(container, '사진첩');
    assert.equal(pickerStub.pickCalls.length, 2);
    assert.equal(collectText(container).join(' ').includes('사진 불러오는 중'), false, '앨범을 그냥 닫으면 표시도 사라진다');
  } finally { await unmount(); setLang(prevLang); }
});

test('[#19] 자르기 상자를 실제로 끌면 손을 뗄 때 한 번 저장되고, 큰 영역은 자른 뒤 1568px 로 줄여 보낸다', async () => {
  const prevLang = getLang();
  const sent = [];
  mockFetch((req) => { if (req.path === '/scan_base64') { sent.push(req.body.image_base64); return reply(200, HIT); } return reply(200, {}); });
  manipStub.__setHandler(makeFixedSizeHandler(4032, 3024));
  const { container, getBU, unmount } = await mountScanFlow();
  const cropper = () => findFiberNodes(container, (f) => typeof f.memoizedProps?.onPanResponderGrant === 'function')[0].memoizedProps;
  const drag = async (from, moves) => {
    await act(async () => { cropper().onPanResponderGrant({ nativeEvent: { locationX: from.x, locationY: from.y } }); });
    for (const [dx, dy] of moves) await act(async () => { cropper().onPanResponderMove({}, { dx, dy }); });
  };
  const release = () => act(async () => { cropper().onPanResponderRelease(); });
  try {
    await press(container, '사진첩');
    // 테스트 플랫폼(Android)은 여백이 20 이라 사진은 (20,20) 에서 400x300 으로 보인다
    await act(async () => { cropper().onLayout({ nativeEvent: { layout: { width: 440, height: 340 } } }); });
    assert.equal(cropper().accessibilityValue.text, '사진 전체 선택됨');

    // 1pt(0.25%)만 움직이면 사진 전체로 되돌아온다
    await drag({ x: 420, y: 320 }, [[-1, -1]]);
    await release();
    assert.equal(getBU().st.photoCrop, null);
    const boxStyle = () => findFiberNodes(container, (f) => f.memoizedProps?.style?.borderWidth === 1 && f.memoizedProps.style.position === 'absolute' && f.memoizedProps.style.width > 100)[0].memoizedProps.style;
    assert.deepEqual([boxStyle().width, boxStyle().height], [400, 300], '화면의 상자도 전체로 맞춘다');

    // 오른쪽 아래 모서리를 끌어 3/4 크기로
    await drag({ x: 420, y: 320 }, [[-40, -30], [-100, -75]]);
    assert.equal(getBU().st.photoCrop, null, '끄는 동안에는 저장하지 않는다');
    await release();
    assert.deepEqual(getBU().st.photoCrop, { x: 0, y: 0, w: 0.75, h: 0.75 });
    assert.equal(cropper().accessibilityValue.text, '사진 일부 선택됨');

    await press(container, '이 부분 스캔');
    assert.deepEqual(manipStub.calls[1].crops, [{ originX: 0, originY: 0, width: 3024, height: 2268 }]);
    assert.deepEqual(sent, ['JPEG_B64_2_1568x1176'], '자른 비율 그대로 축소');
    assert.equal(cropper().onStartShouldSetPanResponder(), false, '스캔 중에는 상자를 잡을 수 없다');
    await waitResult(getBU);

    await press(container, '영역 다시 맞추기');
    await press(container, '초기화');
    assert.equal(getBU().st.photoCrop, null);
    assert.ok(findButtonByLabel(container, (s) => s.includes('사진 전체 스캔')));
    assert.equal(findButtonByLabel(container, (s) => s.includes('초기화')), null, '되돌릴 것이 없으면 눌리지 않는다');
  } finally { await unmount(); setLang(prevLang); }
});

test('[#19] 카메라로 찍기는 꺼져 있던 카메라를 다시 켜고, 다른 사진을 고르면 이전에 보낸 조각도 지운다', async () => {
  const prevLang = getLang();
  mockFetch((req) => (req.path === '/scan_base64' ? reply(200, HIT) : reply(200, {})));
  manipStub.__setHandler(makeFixedSizeHandler(3024, 4032));
  camStub.__setPermission({ granted: false });
  const { container, getBU, unmount } = await mountScanFlow();
  try {
    assert.equal(getBU().st.camErr, 'denied');
    await press(container, '사진첩');
    await press(container, '사진 전체 스캔');
    await waitResult(getBU);
    const { photo, capture } = getBU().st;
    await press(container, '다른 사진');
    assert.equal(getBU().st.capture, null);
    assert.equal(fsStub.files.has(photo), false);
    assert.equal(fsStub.files.has(capture), false, '이전에 보낸 조각 정리');
    assert.equal(fsStub.files.has(getBU().st.photo), true);

    await press(container, '사진 전체 스캔');
    await waitResult(getBU);
    camStub.__setPermission({ granted: true }); // 설정에서 권한을 허용하고 돌아온 상황
    await press(container, '카메라로 찍기');
    assert.equal(getBU().st.camOn, true);
    assert.equal(getBU().st.camErr, null);
    assert.equal(getBU().st.scanIntent, null);
  } finally { await unmount(); setLang(prevLang); }
});

// ── 7. 스캔 취소와 대기 표시 (#20) ──────────────────────────────────────────

test('[#20] 스캔 취소: 요청을 끊고 바로 다시 스캔할 수 있으며, 늦은 응답은 새 결과를 덮지 않는다', async () => {
  const prevLang = getLang();
  const first = gate();
  const signals = [];
  let n = 0;
  mockFetch(async (req) => {
    if (req.path !== '/scan_base64') return reply(200, {});
    n += 1;
    if (n === 1) { await first.promise; return reply(200, { extraction: {}, result: { status: 'MISS' } }); }
    return reply(200, HIT);
  });
  const inner = globalThis.fetch;
  globalThis.fetch = (url, init) => { if (String(url).includes('/scan_base64')) signals.push(init.signal); return inner(url, init); };
  manipStub.__setHandler(makeFixedSizeHandler(4032, 3024));
  const { container, getBU, unmount } = await mountScanFlow();
  try {
    await press(container, '사진첩');
    const source = getBU().st.photo;
    await act(async () => { getBU().set({ photoCrop: { x: 0.25, y: 0.25, w: 0.25, h: 0.5 } }); });
    await press(container, '이 부분 스캔');
    assert.equal(getBU().st.scanning, true);
    const piece = getBU().st.capture;
    await press(container, '취소');
    assert.equal(getBU().st.scanning, false);
    assert.equal(signals[0].aborted, true, '진행 중인 요청을 실제로 끊는다');
    assert.equal(fsStub.files.has(piece), false, '보낸 조각 정리');
    assert.equal(getBU().st.photo, source, '고른 사진과 영역은 유지');
    assert.deepEqual(getBU().st.photoCrop, { x: 0.25, y: 0.25, w: 0.25, h: 0.5 });
    await settle(700);
    assert.equal(getBU().st.scanResultOn, false, '취소한 스캔은 결과창을 띄우지 않는다');

    await press(container, '이 부분 스캔');
    await act(async () => { first.open(); });
    await waitResult(getBU);
    assert.equal(getBU().st.scanResult.candidates.length, 1);
    assert.equal(n, 2);
  } finally { await unmount(); setLang(prevLang); }
});

test('[#20] recognizeImage: 토큰 갱신을 기다리는 동안 취소하면 재전송도 익명 폴백도 보내지 않는다', async () => {
  await session.setSession(loginBody({ access_token: 'ACC-1', refresh_token: 'REF-1', user: { id: 'user-cancel', email: 'x@b.com', nickname: 'X' } }));
  await setAiConsentScope('user-cancel');
  await setAiConsent('granted');
  const refresh = gate();
  let scans = 0;
  mockFetch(async (req) => {
    if (req.path === '/scan_base64') { scans += 1; return reply(401, { error: { code: 'invalid_access_token' } }); }
    if (req.path === '/v1/auth/refresh') {
      await refresh.promise;
      return reply(200, loginBody({ access_token: 'ACC-2', refresh_token: 'REF-2', user: { id: 'user-cancel', email: 'x@b.com', nickname: 'X' } }));
    }
    return reply(200, {});
  });
  const ctrl = new AbortController();
  const pending = recognizeImage('B64', ctrl.signal);
  await new Promise((r) => setTimeout(r, 20));
  ctrl.abort();
  assert.equal((await pending).error, 'CANCELLED');
  refresh.open();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(scans, 1);
});

test('[#20] 다른 화면에서 스캔이 끝나면 결과창 대신 알림, 스캔 화면으로 돌아오면 결과창', async () => {
  const prevLang = getLang();
  const Toast = await import('../../src/components/ScanReadyToast.tsx');
  mockFetch((req) => (req.path === '/scan_base64' ? reply(200, HIT) : reply(200, {})));
  manipStub.__setHandler(makeFixedSizeHandler(3024, 4032));
  const { container, getBU, unmount } = await mountScanFlow({ Toast });
  const leaveWhileScanning = async () => {
    await press(container, '라벨 스캔');
    assert.equal(getBU().st.scanning, true);
    await act(async () => { getBU().set({ tab: 'atlas' }); });
    await settle(700);
    assert.equal(getBU().st.scanning, false);
    assert.equal(getBU().st.scanResultOn, false, '보던 화면을 덮지 않는다');
    assert.equal(getBU().st.scanReady, true);
  };
  try {
    await leaveWhileScanning();
    assert.ok(collectText(container).join(' ').includes('The Macallan 17'));
    await press(container, '결과 보기');
    assert.equal(getBU().st.tab, 'scan');
    assert.equal(getBU().st.scanReady, false);
    assert.equal(getBU().st.scanResultOn, true);
    await act(async () => { getBU().closeScanResult(); });

    await leaveWhileScanning();
    await act(async () => { getBU().set({ tab: 'scan' }); });
    await settle();
    assert.equal(getBU().st.scanResultOn, true, '직접 돌아와도 결과창을 연다');
    await act(async () => { getBU().closeScanResult(); });

    await leaveWhileScanning();
    await press(container, '알림 닫기');
    await act(async () => { getBU().set({ tab: 'scan' }); });
    await settle();
    assert.equal(getBU().st.scanResultOn, false, '닫은 알림의 결과는 다시 띄우지 않는다');

    await leaveWhileScanning();
    await act(async () => { getBU().logout(); });
    await settle();
    assert.equal(getBU().st.scanReady, false, '계정이 바뀌면 이전 계정의 알림도 사라진다');
    assert.equal(getBU().st.scanResult, null);
  } finally { await unmount(); setLang(prevLang); }
});

test('[#20] 로그인 화면에서는 알림을 숨기고, 닫으면 입력을 비운 뒤 보여 준다. 스캔 중 로그아웃하면 늦은 응답도 알리지 않는다', async () => {
  const prevLang = getLang();
  const { openAuthPatch, closeAuthPatch } = await import('../../src/state/authNav.ts');
  const Toast = await import('../../src/components/ScanReadyToast.tsx');
  let hold = null;
  mockFetch(async (req) => {
    if (req.path !== '/scan_base64') return reply(200, {});
    if (hold) await hold.promise;
    return reply(200, HIT);
  });
  manipStub.__setHandler(makeFixedSizeHandler(3024, 4032));
  const { container, getBU, unmount } = await mountScanFlow({ Toast });
  const shown = () => !!findButtonByLabel(container, (s) => s.includes('결과 보기'));
  try {
    await press(container, '라벨 스캔');
    await act(async () => { const { st, set } = getBU(); set({ tab: 'me', ...openAuthPatch(st), authPassword: 'typing' }); });
    await settle(700);
    assert.equal(getBU().st.scanReady, true);
    assert.equal(shown(), false, '비밀번호를 입력하는 화면 위에는 띄우지 않는다');
    await act(async () => { const { st, set } = getBU(); set(closeAuthPatch(st)); });
    assert.equal(shown(), true, '로그인 화면을 닫으면 보여 준다');
    assert.equal(getBU().st.authPassword, '');
    await press(container, '결과 보기');
    assert.equal(getBU().st.scanResultOn, true);
    await act(async () => { getBU().closeScanResult(); });

    hold = gate();
    await press(container, '라벨 스캔');
    await act(async () => { getBU().set({ tab: 'atlas' }); });
    await act(async () => { getBU().logout(); });
    await act(async () => { hold.open(); });
    await settle(700);
    assert.equal(getBU().st.scanReady, false);
    assert.equal(getBU().st.scanResult, null);
  } finally { await unmount(); setLang(prevLang); }
});

test('[#20] 지연 안내는 스캔을 시작한 시각 기준이라 다른 탭에 다녀와도 처음부터 다시 세지 않는다', async () => {
  const prevLang = getLang();
  const hold = gate();
  mockFetch(async (req) => { if (req.path === '/scan_base64') { await hold.promise; return reply(200, HIT); } return reply(200, {}); });
  manipStub.__setHandler(makeFixedSizeHandler(3024, 4032));
  const { container, getBU, unmount } = await mountScanFlow();
  const slow = () => collectText(container).join(' ').includes('오래 걸리고 있어요');
  try {
    await press(container, '라벨 스캔');
    assert.ok(Date.now() - getBU().st.scanStartedAt < 1000);
    assert.equal(slow(), false);
    await act(async () => { getBU().set({ tab: 'atlas', scanStartedAt: Date.now() - 7900 }); });
    await act(async () => { getBU().set({ tab: 'scan' }); });
    assert.equal(slow(), false);
    await settle(200);
    assert.equal(slow(), true, '남은 시간만 기다린다');
    await act(async () => { getBU().set({ tab: 'atlas' }); });
    await act(async () => { getBU().set({ tab: 'scan' }); });
    assert.equal(slow(), true, '이미 지났으면 돌아오자마자 보여 준다');
    await act(async () => { hold.open(); });
    await waitResult(getBU);
  } finally { await unmount(); setLang(prevLang); }
});

// ── [#27] 촬영한 사진 고정 ──────────────────────────────────────────────────
const frozenPhotos = (container) => [...new Set(findFiberNodes(container, (f) => f.memoizedProps?.accessibilityLabel === '촬영한 사진' && f.memoizedProps?.source)
  .map((f) => f.memoizedProps.source.uri))];

test('[#27] 촬영하면 전송 준비 중부터 결과창을 닫을 때까지 찍힌 사진을 보여 주고, 닫거나 취소하면 카메라로 돌아간다', async () => {
  const prevLang = getLang();
  const RAW = 'file:///cache/camera/raw-capture.jpg';
  const shutter = gate();
  const prepare = gate();
  mockFetch((req) => (req.path === '/scan_base64' ? reply(200, HIT) : reply(200, {})));
  const fixed = makeFixedSizeHandler(3024, 4032);
  manipStub.__setHandler((...args) => {
    const ctx = fixed(...args);
    const render = ctx.renderAsync;
    ctx.renderAsync = async () => { await prepare.promise; return render(); };
    return ctx;
  });
  camStub.__setTakePicture(async () => { await shutter.promise; return { uri: RAW, width: 3024, height: 4032 }; });
  const { container, getBU, unmount } = await mountScanFlow();
  try {
    await press(container, '라벨 스캔');
    assert.deepEqual(frozenPhotos(container), [], '아직 찍히지 않았으면 카메라를 그대로 보여 준다');
    assert.ok(collectText(container).join(' ').includes('사진 준비 중'), '누르자마자 버튼을 잠그고 진행을 알린다');
    await act(async () => { shutter.open(); });
    await settle();
    assert.deepEqual(frozenPhotos(container), [RAW], '전송 준비를 기다리지 않고 바로 멈춘다');
    await act(async () => { prepare.open(); });
    await settle();
    assert.equal(getBU().st.scanning, true);
    assert.deepEqual(frozenPhotos(container), [RAW, getBU().st.capture], '원본 파일이 지워져도 전송한 사진이 위에 남는다');
    await waitResult(getBU);
    assert.equal(frozenPhotos(container).length, 2);
    await act(async () => { getBU().closeScanResult(); });
    assert.deepEqual(frozenPhotos(container), [], '결과창을 닫으면 카메라');

    await press(container, '라벨 스캔');
    assert.equal(getBU().st.scanning, true);
    await act(async () => { getBU().set({ tab: 'atlas' }); });
    await act(async () => { getBU().set({ tab: 'scan' }); });
    assert.deepEqual(frozenPhotos(container), [getBU().st.capture], '다른 탭에 다녀와도 찍힌 사진이 보인다');
    await press(container, '취소');
    assert.deepEqual(frozenPhotos(container), [], '취소하면 카메라');
  } finally { await unmount(); setLang(prevLang); }
});

test('[#27] 다시 촬영할 때 이전 사진이 비치지 않고, 촬영에 실패하면 카메라에 남아 바로 다시 찍을 수 있다', async () => {
  const prevLang = getLang();
  mockFetch((req) => (req.path === '/scan_base64' ? reply(200, HIT) : reply(200, {})));
  manipStub.__setHandler(makeFixedSizeHandler(3024, 4032));
  const { container, getBU, unmount } = await mountScanFlow();
  try {
    await press(container, '라벨 스캔');
    await waitResult(getBU);
    await act(async () => { getBU().closeScanResult(); });
    const second = gate();
    camStub.__setTakePicture(async () => { await second.promise; throw new Error('camera'); });
    await press(container, '라벨 스캔');
    assert.deepEqual(frozenPhotos(container), [], '이전에 찍은 사진을 다시 띄우지 않는다');
    await act(async () => { second.open(); });
    await settle();
    assert.deepEqual(frozenPhotos(container), []);
    assert.ok(collectText(container).join(' ').includes('사진을 촬영하지 못했어요'));
    camStub.__reset();
    await press(container, '라벨 스캔');
    assert.equal(getBU().st.scanning, true);
  } finally { await unmount(); setLang(prevLang); }
});

test('[#33] 라벨을 누르면 그 자리에 상자가 생기고 그 부분만 보낸다. 다른 병을 누르면 옮겨 가고, 끌거나 시스템이 터치를 가져가면 누르기로 보지 않는다', async () => {
  const prevLang = getLang();
  mockFetch((req) => (req.path === '/scan_base64' ? reply(200, HIT) : reply(200, {})));
  manipStub.__setHandler(makeFixedSizeHandler(3000, 4000));
  const { container, getBU, unmount } = await mountScanFlow();
  const cropper = () => findFiberNodes(container, (f) => typeof f.memoizedProps?.onPanResponderGrant === 'function')[0].memoizedProps;
  const touch = async (x, y, end = 'onPanResponderRelease', move = null) => {
    await act(async () => { cropper().onPanResponderGrant({ nativeEvent: { locationX: x, locationY: y } }); });
    if (move) await act(async () => { cropper().onPanResponderMove({}, move); });
    await act(async () => { cropper()[end](); });
  };
  const HINT = '스캔할 병의 라벨을 눌러 주세요';
  try {
    await press(container, '사진첩');
    await act(async () => { cropper().onLayout({ nativeEvent: { layout: { width: 340, height: 440 } } }); });
    assert.ok(collectText(container).join(' ').includes(HINT));
    await touch(170, 220, 'onPanResponderTerminate');
    await touch(170, 220, 'onPanResponderRelease', { dx: 30, dy: 0 });
    assert.equal(getBU().st.photoCrop, null);

    await touch(170, 220, 'onPanResponderRelease', { dx: 2, dy: 1 });
    const first = getBU().st.photoCrop;
    assert.ok(Math.abs(first.x + first.w / 2 - 0.5) < 1e-9 && Math.abs(first.y + first.h / 2 - 0.5) < 1e-9, '누른 곳이 가운데');
    assert.ok(!collectText(container).join(' ').includes(HINT), '고른 뒤에는 안내를 치운다');
    await touch(170, 220);
    assert.deepEqual(getBU().st.photoCrop, first, '고른 상자 안을 눌러도 그대로');
    await touch(310, 60);
    const second = getBU().st.photoCrop;
    assert.deepEqual([second.w, second.h, second.y], [first.w, first.h, 0]);
    assert.ok(Math.abs(second.x + second.w - 1) < 1e-9, '사진 밖으로 나가지 않는다');

    await press(container, '이 부분 스캔');
    const [cut] = manipStub.calls[1].crops;
    assert.deepEqual([cut.originX + cut.width, cut.originY], [3000, 0]);
    await waitResult(getBU);
  } finally { await unmount(); setLang(prevLang); }
});
