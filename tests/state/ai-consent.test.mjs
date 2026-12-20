// 외부 AI(Anthropic) 데이터 전송 동의(Apple 가이드라인 5.1.2(i)) — 사용자별 분리·철회 실패 안전성·전송 직전 재확인 검증.
// 실행: npm run test:state
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as asyncStore from '../auth/stubs/async-storage.mjs';
import { mockFetch, reply, loginBody, gate } from '../auth/helpers.mjs';

process.env.EXPO_PUBLIC_API_URL = 'https://api.bottleuniverse.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'https://api.bottleuniverse.test';

const {
  loadAiConsent,
  setAiConsentScope,
  getAiConsentScope,
  getAiConsent,
  hasAiConsent,
  isAiConsentLoaded,
  setAiConsent,
  clearAiConsent,
  subscribeAiConsent,
  __resetAiConsentForTest,
} = await import('../../src/legal/aiConsent.ts');
const { recognizeImage, recognizeText, recognizeExtract } = await import('../../src/scan/recognizer.ts');
const session = await import('../../src/auth/session.ts');

const origFetch = globalThis.fetch;

beforeEach(async () => {
  await session.clearSession();
  asyncStore.__reset();
  __resetAiConsentForTest();
});

afterEach(async () => {
  globalThis.fetch = origFetch;
  await session.clearSession();
  asyncStore.__reset();
  __resetAiConsentForTest();
});

test('loadAiConsent: 기본값은 unset이고 사용자/게스트 스코프별로 저장된 granted/denied를 복원한다', async () => {
  assert.equal(getAiConsentScope(), 'guest');
  assert.equal(getAiConsent(), 'unset');
  assert.equal(hasAiConsent(), false);
  assert.equal(isAiConsentLoaded(), false);

  assert.equal(await loadAiConsent(), 'unset');
  assert.equal(isAiConsentLoaded(), true);

  asyncStore.store.set('bu:ai-consent:v2:guest', 'granted');
  assert.equal(await loadAiConsent(), 'granted');
  assert.equal(hasAiConsent(), true);

  asyncStore.store.set('bu:ai-consent:v2:guest', 'denied');
  assert.equal(await loadAiConsent(), 'denied');
  assert.equal(hasAiConsent(), false);

  asyncStore.store.set('bu:ai-consent:v2:guest', 'unexpected-value');
  assert.equal(await loadAiConsent(), 'unset');
  assert.equal(hasAiConsent(), false);
});

test('[2차 4번] AI 동의는 사용자별(userId/guest)로 분리 저장되어 다른 사용자로 로그인하면 다시 동의를 받아야 한다', async () => {
  await setAiConsentScope('user-A');
  await setAiConsent('granted');
  assert.equal(hasAiConsent(), true);
  assert.equal(asyncStore.store.get('bu:ai-consent:v2:user:user-A'), 'granted');

  // 다른 사용자(user-B)로 전환 → 즉시 unset(차단)
  await setAiConsentScope('user-B');
  assert.equal(getAiConsent(), 'unset');
  assert.equal(hasAiConsent(), false);

  // 게스트로 전환 → 역시 별도 키(unset)
  await setAiConsentScope(null);
  assert.equal(getAiConsent(), 'unset');
  assert.equal(hasAiConsent(), false);

  // user-A 로 돌아오면 user-A 의 동의 복원
  await setAiConsentScope('user-A');
  assert.equal(getAiConsent(), 'granted');
  assert.equal(hasAiConsent(), true);
});

test('[2차 4번] 철회(denied) 저장이 실패해도 메모리 상태는 즉시 denied 로 고정되어 전송을 막는다', async () => {
  await setAiConsentScope('user-revoke');
  await setAiConsent('granted');
  assert.equal(hasAiConsent(), true);

  asyncStore.failSetKeys.add('bu:ai-consent:v2:user:user-revoke');
  await setAiConsent('denied');
  assert.equal(getAiConsent(), 'denied');
  assert.equal(hasAiConsent(), false);

  const calls = mockFetch(() => reply(200, {}));
  const res = await recognizeImage('ZmFrZS1pbWFnZS1iYXNlNjQ=');
  assert.equal(res.error, 'AI_CONSENT_REQUIRED');
  assert.equal(calls.length, 0);
});

test('setAiConsent / clearAiConsent: 기기 저장·동의 철회·구독 알림이 즉시 반영된다', async () => {
  const seen = [];
  const off = subscribeAiConsent(() => seen.push(getAiConsent()));

  await setAiConsent('granted');
  assert.equal(getAiConsent(), 'granted');
  assert.equal(asyncStore.store.get('bu:ai-consent:v2:guest'), 'granted');

  await setAiConsent('denied');
  assert.equal(getAiConsent(), 'denied');
  assert.equal(asyncStore.store.get('bu:ai-consent:v2:guest'), 'denied');

  await clearAiConsent();
  assert.equal(getAiConsent(), 'unset');
  assert.equal(asyncStore.store.has('bu:ai-consent:v2:guest'), false);

  off();
  await setAiConsent('granted');
  assert.deepEqual(seen, ['granted', 'denied', 'unset']);
});

test('recognizeImage / recognizeExtract: 미동의 또는 거부 상태에서는 네트워크 요청을 전혀 보내지 않는다', async () => {
  const calls = mockFetch(() => reply(200, {}));

  const unsetRes = await recognizeImage('ZmFrZS1pbWFnZS1iYXNlNjQ=');
  assert.equal(unsetRes.error, 'AI_CONSENT_REQUIRED');
  assert.equal(calls.length, 0);

  const extUnset = await recognizeExtract({ brand: 'Glenfiddich', name: '12', category: '위스키', country: 'Scotland', abv: 40, confidence: 0.9, box: null });
  assert.equal(extUnset.error, 'AI_CONSENT_REQUIRED');
  assert.equal(calls.length, 0);

  await setAiConsent('denied');
  const deniedRes = await recognizeImage('ZmFrZS1pbWFnZS1iYXNlNjQ=');
  assert.equal(deniedRes.error, 'AI_CONSENT_REQUIRED');
  assert.equal(calls.length, 0);
});

test('[2차 5번] recognizeImage: 토큰 갱신 중 동의가 철회되면 재전송도 익명 폴백도 보내지 않고 즉시 차단한다', async () => {
  await session.setSession(loginBody({ access_token: 'ACC-1', refresh_token: 'REF-1', user: { id: 'user-scan', email: 'a@b.com', nickname: 'Scan' } }));
  await setAiConsentScope('user-scan');
  await setAiConsent('granted');

  const calls = mockFetch(async (req) => {
    if (req.path === '/scan_base64' && req.headers.Authorization === 'Bearer ACC-1') {
      return reply(401, { error: { code: 'invalid_access_token' } });
    }
    if (req.path === '/v1/auth/refresh') {
      // refresh 도중 사용자가 설정에서 AI 동의를 철회함
      await setAiConsent('denied');
      return reply(200, loginBody({ access_token: 'ACC-2', refresh_token: 'REF-2', user: { id: 'user-scan', email: 'a@b.com', nickname: 'Scan' } }));
    }
    return reply(200, {});
  });

  const res = await recognizeImage('ZmFrZS1pbWFnZS1iYXNlNjQ=');
  assert.equal(res.error, 'AI_CONSENT_REQUIRED');
  assert.equal(calls.filter((c) => c.path === '/scan_base64').length, 1, '갱신 후 재전송·익명 폴백 모두 차단');
});

test('[2차 5번] recognizeImage: 익명 폴백 직전 동의가 철회되면 익명 /scan_base64 요청을 보내지 않는다', async () => {
  await session.setSession(loginBody({ access_token: 'ACC-1', refresh_token: 'REF-1', user: { id: 'user-anonfb', email: 'a@b.com', nickname: 'Scan' } }));
  await setAiConsentScope('user-anonfb');
  await setAiConsent('granted');

  const calls = mockFetch(async (req) => {
    if (req.path === '/scan_base64' && req.headers.Authorization === 'Bearer ACC-1') {
      return reply(401, { error: { code: 'invalid_access_token' } });
    }
    if (req.path === '/v1/auth/refresh') {
      // refresh 실패(401)와 동시에 사용자 동의가 철회됨 → 익명 폴백이 실행되면 안 됨
      await setAiConsent('denied');
      return reply(401, { error: { code: 'invalid_refresh_token' } });
    }
    return reply(200, {});
  });

  const res = await recognizeImage('ZmFrZS1pbWFnZS1iYXNlNjQ=');
  assert.equal(res.error, 'AI_CONSENT_REQUIRED');
  assert.equal(calls.filter((c) => c.path === '/scan_base64').length, 1, '익명 폴백 전송 차단');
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
  assert.equal(res.candidates[0].id, 'whisky_1260');

  await setAiConsent('denied');
  const blocked = await recognizeImage('ZmFrZS1pbWFnZS1iYXNlNjQ=');
  assert.equal(blocked.error, 'AI_CONSENT_REQUIRED');
  assert.equal(calls.length, 1);

  // 이름 검색(recognizeText)은 개인 데이터를 보내지 않으므로 동의를 거부해도 차단하지 않는다
  const textCalls = mockFetch(() =>
    reply(200, {
      status: 'HIT',
      score: 0.9,
      product: { id: 'whisky_1260', name: 'Glenfiddich 12 Year Old', category: '위스키', country: 'Scotland', abv: 40 },
    }),
  );
  const manual = await recognizeText('Glenfiddich 12', null);
  assert.equal(manual.error, undefined);
  assert.equal(textCalls.length, 1);
  assert.equal(textCalls[0].path, '/lookup');
});

// ── 최종 라운드 1번 & 구조 단순화 1번: AI 동의 철회 동기 반영·쓰기 버전·저장 중 읽기·저장 실패 ──

test('[최종 1a] 저장소 읽기가 끝나기 전에 철회하면 동기적으로 denied 가 되고 늦게 끝난 읽기가 덮어쓰지 못한다', async () => {
  asyncStore.store.set('bu:ai-consent:v2:user:user-race', 'granted');
  const g = gate();
  asyncStore.hooks.onGet = async (k) => {
    if (k === 'bu:ai-consent:v2:user:user-race') await g.promise;
  };

  const loadPromise = setAiConsentScope('user-race');
  // 저장소 읽기가 완료되기 전에 사용자가 철회 → await 전 동기적으로 메모리 상태가 denied 로 바뀐다
  const revokePromise = setAiConsent('denied');
  assert.equal(getAiConsent(), 'denied');
  assert.equal(hasAiConsent(), false);

  // 늦게 도착한 저장소 읽기('granted') 완료 후 이어서 철회 저장 완료
  g.open();
  await Promise.all([loadPromise, revokePromise]);
  assert.equal(getAiConsent(), 'denied', '늦은 읽기가 철회를 덮어쓰면 안 됨');
  assert.equal(hasAiConsent(), false);
});

test('[단순화 1] 철회 저장이 진행 중일 때 시작된 읽기가 이전 granted 를 되살리지 못한다', async () => {
  await setAiConsentScope('user-write-read');
  await setAiConsent('granted');
  assert.equal(asyncStore.store.get('bu:ai-consent:v2:user:user-write-read'), 'granted');

  const g = gate();
  asyncStore.hooks.onSet = async (k) => {
    if (k === 'bu:ai-consent:v2:user:user-write-read') await g.promise;
  };

  // 철회 시작 — storage.setItem 이 아직 끝나지 않아 저장소엔 'granted' 가 남아 있음
  const revokePromise = setAiConsent('denied');
  assert.equal(getAiConsent(), 'denied', 'await 전 동기적으로 denied');
  assert.equal(hasAiConsent(), false);

  // 철회 저장이 진행 중인 상태에서 읽기 시작
  const readPromise = loadAiConsent();
  g.open();
  await Promise.all([revokePromise, readPromise]);
  assert.equal(getAiConsent(), 'denied');
  assert.equal(hasAiConsent(), false);
});

test('[최종 1b] 철회 저장이 실패한 뒤 로그아웃·재로그인해도 앱 실행 동안 denied 가 유지된다', async () => {
  await setAiConsentScope('user-pin');
  await setAiConsent('granted');
  assert.equal(asyncStore.store.get('bu:ai-consent:v2:user:user-pin'), 'granted');

  // 철회 저장 실패(저장소엔 여전히 'granted' 가 남아 있음)
  asyncStore.failSetKeys.add('bu:ai-consent:v2:user:user-pin');
  await setAiConsent('denied');
  assert.equal(getAiConsent(), 'denied');
  assert.equal(asyncStore.store.get('bu:ai-consent:v2:user:user-pin'), 'granted');

  // 로그아웃(guest) 후 다시 같은 계정(user-pin)으로 로그인 → 이전 granted 가 부활하면 안 됨
  await setAiConsentScope(null);
  await setAiConsentScope('user-pin');
  assert.equal(getAiConsent(), 'denied');
  assert.equal(hasAiConsent(), false);

  const calls = mockFetch(() => reply(200, {}));
  await session.setSession(loginBody({ user: { id: 'user-pin', email: 'p@b.com', nickname: 'Pin' } }));
  const res = await recognizeImage('ZmFrZS1pbWFnZS1iYXNlNjQ=');
  assert.equal(res.error, 'AI_CONSENT_REQUIRED');
  assert.equal(calls.length, 0);
});

test('[최종 1c] 로그인으로 세션이 먼저 바뀌고 동의 스코프가 아직 guest 면 게스트 동의로 새 계정 토큰 요청을 보내지 못한다', async () => {
  // 게스트가 동의함
  await setAiConsentScope(null);
  await setAiConsent('granted');
  assert.equal(getAiConsentScope(), 'guest');
  assert.equal(getAiConsent(), 'granted');

  // 세션이 새 계정으로 먼저 교체됨(setAiConsentScope 호출 전 타이밍)
  await session.setSession(loginBody({ access_token: 'NEW-USER-TOK', user: { id: 'user-new', email: 'n@b.com', nickname: 'New' } }));

  const calls = mockFetch(() => reply(200, {}));
  const res = await recognizeImage('ZmFrZS1pbWFnZS1iYXNlNjQ=');
  assert.equal(res.error, 'AI_CONSENT_REQUIRED');
  assert.equal(calls.length, 0, '게스트 동의로 새 계정 토큰이 붙은 요청이 나가면 안 됨');
});
