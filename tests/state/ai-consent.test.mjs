// 외부 AI(Anthropic) 데이터 전송 동의(Apple 가이드라인 5.1.2(i)) — 영속 저장·철회·초기화 및 스캔 전송 차단 검증.
// 실행: npm run test:state
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { store } from '../auth/stubs/async-storage.mjs';
import { mockFetch, reply } from '../auth/helpers.mjs';

process.env.EXPO_PUBLIC_API_URL = 'https://api.bottleuniverse.test';

const {
  loadAiConsent,
  getAiConsent,
  hasAiConsent,
  isAiConsentLoaded,
  setAiConsent,
  clearAiConsent,
  subscribeAiConsent,
  __resetAiConsentForTest,
} = await import('../../src/legal/aiConsent.ts');
const { recognizeImage } = await import('../../src/scan/recognizer.ts');

const origFetch = globalThis.fetch;

beforeEach(() => {
  store.clear();
  __resetAiConsentForTest();
});

afterEach(() => {
  globalThis.fetch = origFetch;
  store.clear();
  __resetAiConsentForTest();
});

test('loadAiConsent: 기본값은 unset이고 저장된 granted/denied를 복원하며 알 수 없는 값은 unset으로 처리', async () => {
  assert.equal(getAiConsent(), 'unset');
  assert.equal(hasAiConsent(), false);
  assert.equal(isAiConsentLoaded(), false);

  assert.equal(await loadAiConsent(), 'unset');
  assert.equal(isAiConsentLoaded(), true);

  store.set('bu:ai-consent:v1', 'granted');
  assert.equal(await loadAiConsent(), 'granted');
  assert.equal(hasAiConsent(), true);

  store.set('bu:ai-consent:v1', 'denied');
  assert.equal(await loadAiConsent(), 'denied');
  assert.equal(hasAiConsent(), false);

  store.set('bu:ai-consent:v1', 'unexpected-value');
  assert.equal(await loadAiConsent(), 'unset');
  assert.equal(hasAiConsent(), false);
});

test('setAiConsent / clearAiConsent: 기기 저장·동의 철회·구독 알림이 즉시 반영된다', async () => {
  const seen = [];
  const off = subscribeAiConsent(() => seen.push(getAiConsent()));

  await setAiConsent('granted');
  assert.equal(getAiConsent(), 'granted');
  assert.equal(hasAiConsent(), true);
  assert.equal(store.get('bu:ai-consent:v1'), 'granted');

  // 설정에서 동의 철회
  await setAiConsent('denied');
  assert.equal(getAiConsent(), 'denied');
  assert.equal(hasAiConsent(), false);
  assert.equal(store.get('bu:ai-consent:v1'), 'denied');

  // 회원 탈퇴 등으로 초기화
  await clearAiConsent();
  assert.equal(getAiConsent(), 'unset');
  assert.equal(hasAiConsent(), false);
  assert.equal(store.has('bu:ai-consent:v1'), false);

  off();
  await setAiConsent('granted');
  assert.deepEqual(seen, ['granted', 'denied', 'unset']);
});

test('recognizeImage: 동의 전(unset) 또는 거부(denied) 상태에서는 사진을 서버로 전혀 전송하지 않는다', async () => {
  const calls = mockFetch(() => reply(200, {}));

  // 미설정 상태
  const unsetRes = await recognizeImage('ZmFrZS1pbWFnZS1iYXNlNjQ=');
  assert.equal(unsetRes.error, 'AI_CONSENT_REQUIRED');
  assert.deepEqual(unsetRes.candidates, []);
  assert.equal(calls.length, 0);

  // 명시적 거부 상태
  await setAiConsent('denied');
  const deniedRes = await recognizeImage('ZmFrZS1pbWFnZS1iYXNlNjQ=');
  assert.equal(deniedRes.error, 'AI_CONSENT_REQUIRED');
  assert.deepEqual(deniedRes.candidates, []);
  assert.equal(calls.length, 0);
});

test('recognizeImage: 동의(granted) 후에는 /scan_base64로 전송하고, 철회(denied)하면 다시 차단한다', async () => {
  const calls = mockFetch(() =>
    reply(200, {
      extraction: { producer: 'Glenfiddich', expression: '12 Year Old', category: '위스키', country: 'Scotland', abv: 40, confidence: 0.93 },
      result: {
        status: 'HIT',
        score: 0.9,
        product: { id: 'whisky_1260', name: 'Glenfiddich 12 Year Old', category: '위스키', country: 'Scotland', abv: 40 },
      },
    }),
  );

  await setAiConsent('granted');
  const res = await recognizeImage('ZmFrZS1pbWFnZS1iYXNlNjQ=');
  assert.equal(res.error, undefined);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/scan_base64');
  assert.equal(calls[0].body.image_base64, 'ZmFrZS1pbWFnZS1iYXNlNjQ=');
  assert.equal(res.candidates.length, 1);
  assert.equal(res.candidates[0].id, 'whisky_1260');

  // 설정에서 철회 후 즉시 차단
  await setAiConsent('denied');
  const blocked = await recognizeImage('ZmFrZS1pbWFnZS1iYXNlNjQ=');
  assert.equal(blocked.error, 'AI_CONSENT_REQUIRED');
  assert.equal(calls.length, 1);
});
