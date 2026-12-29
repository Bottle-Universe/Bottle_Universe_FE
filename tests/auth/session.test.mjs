// 세션 수명주기 — 저장 위치, 만료 임박 갱신, single-flight, 회전, 강제 로그아웃, 로그아웃, 동시성 경합.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mockFetch, reply, loginBody, gate, sleep } from './helpers.mjs';
import * as secure from './stubs/expo-secure-store.mjs';
import * as asyncStore from './stubs/async-storage.mjs';
import { Platform } from './stubs/react-native.mjs';

process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';
const S = await import('../../src/auth/session.ts');

const KEY = 'bu.auth.session.v1';
const stored = () => JSON.parse(secure.store.get(KEY));
// expires_in 이 30초 skew 이하면 즉시 "만료 임박" → 다음 접근에서 refresh
const stale = (over = {}) => loginBody({ expires_in: 1, ...over });
const rotated = (n) => loginBody({ access_token: `ACCESS-${n}`, refresh_token: `REFRESH-${n}` });

beforeEach(async () => {
  Platform.OS = 'android';
  S.setForcedLogoutHandler(null);
  await S.clearSession();
  secure.__reset();
  asyncStore.__reset();
  mockFetch(async () => reply(500));
});

// ── 저장소 ───────────────────────────────────────────────────────────────

test('네이티브: access+refresh+user 가 한 키에 저장되고 keychainService 가 지정, AsyncStorage 에는 없음', async () => {
  await S.setSession(loginBody());
  const s = stored();
  assert.equal(s.accessToken, 'ACCESS-1');
  assert.equal(s.refreshToken, 'REFRESH-1');
  assert.equal(s.user.nickname, 'BottleFriend');
  assert.equal(secure.calls.find((c) => c.op === 'set').options.keychainService, 'bottle-universe-auth');
  assert.equal(asyncStore.store.size, 0, '토큰이 평문 AsyncStorage 에 저장되면 안 된다');
});

test('웹: SecureStore 미지원이라 AsyncStorage 로 폴백(SecureStore 호출 없음)', async () => {
  Platform.OS = 'web';
  await S.setSession(loginBody());
  assert.ok(asyncStore.store.has(KEY));
  assert.equal(secure.calls.length, 0);
});

test('restoreSession: 저장된 세션 복원 / 손상·불완전 데이터는 null', async () => {
  await S.setSession(loginBody());
  const r = await S.restoreSession();
  assert.equal(r.refreshToken, 'REFRESH-1');
  assert.deepEqual(S.getSession(), r);

  secure.store.set(KEY, '{not json');
  assert.equal(await S.restoreSession(), null);
  secure.store.set(KEY, JSON.stringify({ accessToken: 'a' })); // refresh/user 누락
  assert.equal(await S.restoreSession(), null);
  secure.store.delete(KEY);
  assert.equal(await S.restoreSession(), null);
});

// ── 갱신 ─────────────────────────────────────────────────────────────────

test('세션이 없으면 ensureFreshSession 은 missing_access_token', async () => {
  await assert.rejects(S.ensureFreshSession(), (e) => e.code === 'missing_access_token');
});

test('만료가 넉넉한 세션은 refresh 를 호출하지 않는다', async () => {
  await S.setSession(loginBody({ expires_in: 900 }));
  const calls = mockFetch(async () => reply(500));
  const s = await S.ensureFreshSession();
  assert.equal(s.accessToken, 'ACCESS-1');
  assert.equal(calls.length, 0);
});

test('만료 30초 이내면 refresh — 요청 형태, 두 토큰 동시 교체, 저장은 단 1회(원자적)', async () => {
  await S.setSession(stale());
  secure.calls.length = 0;
  const calls = mockFetch(async () => reply(200, rotated(2)));
  const s = await S.ensureFreshSession();

  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/v1/auth/refresh');
  assert.equal(calls[0].method, 'POST');
  assert.deepEqual(calls[0].body, { refresh_token: 'REFRESH-1' });
  assert.equal(calls[0].headers.Authorization, undefined, 'refresh 는 본문으로만 인증');

  assert.equal(s.accessToken, 'ACCESS-2');
  assert.equal(s.refreshToken, 'REFRESH-2');
  assert.equal(stored().refreshToken, 'REFRESH-2');
  assert.equal(secure.calls.filter((c) => c.op === 'set').length, 1, 'access/refresh 를 따로 두 번 저장하면 부분 저장 위험');
});

test('회전: 다음 refresh 는 직전에 받은 새 refresh token 을 쓴다', async () => {
  await S.setSession(stale());
  const bodies = [];
  let n = 1;
  mockFetch(async (c) => {
    bodies.push(c.body.refresh_token);
    n += 1;
    return reply(200, { ...rotated(n), expires_in: 1 });
  });
  await S.ensureFreshSession();
  await S.ensureFreshSession();
  await S.ensureFreshSession();
  assert.deepEqual(bodies, ['REFRESH-1', 'REFRESH-2', 'REFRESH-3']);
});

test('single-flight: 동시에 5번 요청해도 refresh 는 1번, 모두 같은 결과', async () => {
  await S.setSession(stale());
  const g = gate();
  const calls = mockFetch(async () => { await g.promise; return reply(200, rotated(2)); });

  const all = Promise.all([
    S.ensureFreshSession(), S.ensureFreshSession(), S.getValidAccessToken(),
    S.ensureFreshSession(), S.getValidAccessToken(),
  ]);
  await sleep(10);
  assert.equal(calls.length, 1, '진행 중에 추가 refresh 가 나갔다(회전 토큰을 낭비 → 연쇄 로그아웃 위험)');
  g.open();
  const out = await all;
  assert.equal(calls.length, 1);
  assert.equal(out[0].accessToken, 'ACCESS-2');
  assert.equal(out[2], 'ACCESS-2');
  assert.equal(out[4], 'ACCESS-2');
});

test('invalid_refresh_token → 세션·저장소 삭제 + 강제 로그아웃 콜백 정확히 1회(동시 호출 3개)', async () => {
  await S.setSession(stale());
  let forced = 0;
  S.setForcedLogoutHandler(() => { forced += 1; });
  mockFetch(async () => reply(401, { detail: { code: 'invalid_refresh_token' } }));

  const r = await Promise.allSettled([S.ensureFreshSession(), S.ensureFreshSession(), S.ensureFreshSession()]);
  for (const x of r) assert.equal(x.reason.code, 'invalid_refresh_token');
  assert.equal(forced, 1);
  assert.equal(S.getSession(), null);
  assert.equal(secure.store.has(KEY), false);
});

test('네트워크 오류/5xx 로는 로그아웃시키지 않는다 — 세션 유지, 다음에 재시도 가능', async () => {
  await S.setSession(stale());
  let forced = 0;
  S.setForcedLogoutHandler(() => { forced += 1; });

  mockFetch(async () => new TypeError('fetch failed'));
  await assert.rejects(S.ensureFreshSession(), (e) => e.code === 'network_error');
  mockFetch(async () => reply(500));
  await assert.rejects(S.ensureFreshSession(), (e) => e.code === 'internal_server_error' && e.status === 500);

  assert.equal(forced, 0);
  assert.equal(S.getSession()?.refreshToken, 'REFRESH-1');
  assert.ok(secure.store.has(KEY));

  // 복구 후 정상 갱신(진행 중 표시가 남아 영구 실패하지 않는지)
  const calls = mockFetch(async () => reply(200, rotated(2)));
  assert.equal((await S.ensureFreshSession()).refreshToken, 'REFRESH-2');
  assert.equal(calls.length, 1);
});

// ── /me ──────────────────────────────────────────────────────────────────

test('loadMe: GET /v1/auth/me 에 Bearer access token', async () => {
  await S.setSession(loginBody());
  const calls = mockFetch(async () => reply(200, loginBody().user));
  const u = await S.loadMe();
  assert.equal(calls[0].method, 'GET');
  assert.equal(calls[0].path, '/v1/auth/me');
  assert.equal(calls[0].headers.Authorization, 'Bearer ACCESS-1');
  assert.equal(u.nickname, 'BottleFriend');
});

test('loadMe: 401 invalid_access_token → refresh 1회 후 새 토큰으로 재시도', async () => {
  await S.setSession(loginBody());
  const calls = mockFetch(async (c) => {
    if (c.path === '/v1/auth/refresh') return reply(200, rotated(2));
    return c.headers.Authorization === 'Bearer ACCESS-1'
      ? reply(401, { detail: { code: 'invalid_access_token' } })
      : reply(200, loginBody().user);
  });
  const u = await S.loadMe();
  assert.deepEqual(calls.map((c) => c.path), ['/v1/auth/me', '/v1/auth/refresh', '/v1/auth/me']);
  assert.equal(calls[2].headers.Authorization, 'Bearer ACCESS-2');
  assert.equal(u.id, 'user-uuid-1');
});

test('loadMe: 재시도도 401 이면 그대로 실패(무한 루프 없음, 요청은 3번)', async () => {
  await S.setSession(loginBody());
  const calls = mockFetch(async (c) =>
    c.path === '/v1/auth/refresh' ? reply(200, rotated(2)) : reply(401, { detail: { code: 'invalid_access_token' } }));
  await assert.rejects(S.loadMe(), (e) => e.code === 'invalid_access_token');
  assert.equal(calls.length, 3);
});

test('loadMe: missing_access_token 은 refresh 하지 않는다(v0.2 §6 — invalid_access_token 에서만 갱신)', async () => {
  await S.setSession(loginBody());
  const calls = mockFetch(async () => reply(401, { error: { code: 'missing_access_token', message: 'm' } }));
  await assert.rejects(S.loadMe(), (e) => e.code === 'missing_access_token');
  assert.deepEqual(calls.map((c) => c.path), ['/v1/auth/me']);
});

test('refresh 가 403 user_unavailable → 세션·저장소 삭제 + 강제 로그아웃(사유 전달)', async () => {
  await S.setSession(stale());
  const reasons = [];
  S.setForcedLogoutHandler((e) => { reasons.push(e.code); });
  mockFetch(async () => reply(403, { detail: { code: 'user_unavailable' } }));

  await assert.rejects(S.ensureFreshSession(), (e) => e.code === 'user_unavailable');
  assert.deepEqual(reasons, ['user_unavailable']);
  assert.equal(S.getSession(), null);
  assert.equal(secure.store.has(KEY), false);
});

test('loadMe: 403 user_unavailable → 세션·저장소 삭제 + 강제 로그아웃 1회', async () => {
  await S.setSession(loginBody());
  const reasons = [];
  S.setForcedLogoutHandler((e) => { reasons.push(e.code); });
  mockFetch(async () => reply(403, { detail: { code: 'user_unavailable' } }));

  await assert.rejects(S.loadMe(), (e) => e.code === 'user_unavailable');
  assert.deepEqual(reasons, ['user_unavailable']);
  assert.equal(S.getSession(), null);
  assert.equal(secure.store.has(KEY), false);
});

test('loadMe: 401 후 refresh 도 invalid_refresh_token → 강제 로그아웃은 1회만', async () => {
  await S.setSession(loginBody());
  const reasons = [];
  S.setForcedLogoutHandler((e) => { reasons.push(e.code); });
  mockFetch(async (c) =>
    c.path === '/v1/auth/refresh'
      ? reply(401, { detail: { code: 'invalid_refresh_token' } })
      : reply(401, { detail: { code: 'invalid_access_token' } }));

  await assert.rejects(S.loadMe(), (e) => e.code === 'invalid_refresh_token');
  assert.deepEqual(reasons, ['invalid_refresh_token']);
  assert.equal(S.getSession(), null);
});

test('§3 운영 빌드(__DEV__=false)에서 http API 주소면 요청 자체를 보내지 않는다(config_missing)', async () => {
  await S.setSession(loginBody());
  const calls = mockFetch(async () => reply(200, loginBody().user));
  globalThis.__DEV__ = false;
  try {
    await assert.rejects(S.loadMe(), (e) => e.code === 'config_missing');
    assert.equal(calls.length, 0, 'http 로 토큰이 전송되면 안 된다');
  } finally {
    delete globalThis.__DEV__;
  }
  // 개발 빌드(또는 __DEV__ 없음)는 로컬 http 허용
  await S.loadMe();
  assert.equal(calls.length, 1);
});

test('loadMe: 5xx/네트워크 오류로는 세션을 끊지 않는다(앱 시작 시 저장된 user 로 진입 가능)', async () => {
  await S.setSession(loginBody());
  let forced = 0;
  S.setForcedLogoutHandler(() => { forced += 1; });

  mockFetch(async () => reply(500));
  await assert.rejects(S.loadMe(), (e) => e.status === 500);
  mockFetch(async () => new TypeError('fetch failed'));
  await assert.rejects(S.loadMe(), (e) => e.code === 'network_error');

  assert.equal(forced, 0);
  assert.equal(S.getSession()?.refreshToken, 'REFRESH-1');
});

// ── 로그아웃 ─────────────────────────────────────────────────────────────

test('logout: POST /v1/auth/logout 에 현재 refresh token, 기기 토큰 제거', async () => {
  await S.setSession(loginBody());
  const calls = mockFetch(async () => reply(200, { message: 'logged_out' }));
  await S.logoutSession();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].path, '/v1/auth/logout');
  assert.deepEqual(calls[0].body, { refresh_token: 'REFRESH-1' });
  assert.equal(S.getSession(), null);
  assert.equal(secure.store.has(KEY), false);
});

test('logout: 서버가 500 이든 네트워크가 끊기든 기기 토큰은 반드시 제거되고 throw 하지 않는다', async () => {
  for (const handler of [async () => reply(500), async () => new TypeError('fetch failed'), async () => reply(401, { detail: { code: 'invalid_refresh_token' } })]) {
    await S.setSession(loginBody());
    mockFetch(handler);
    await S.logoutSession();
    assert.equal(S.getSession(), null);
    assert.equal(secure.store.has(KEY), false);
  }
});

test('logout: 세션이 없으면 서버 호출 없이 조용히 끝난다', async () => {
  const calls = mockFetch(async () => reply(200, {}));
  await S.logoutSession();
  assert.equal(calls.length, 0);
});

// ── 동시성 경합(사용자가 로그아웃/재로그인하는 동안 진행 중이던 refresh) ────────

test('경합 A: 세션이 사라진 뒤 실패한 refresh 가 이후 로그인의 갱신을 영구히 막지 않는다', async () => {
  await S.setSession(loginBody());
  let first = true;
  const calls = mockFetch(async (c) => {
    if (c.path === '/v1/auth/me' && first) {
      first = false;
      await S.clearSession(); // me 응답을 기다리는 동안 다른 곳에서 세션이 정리됨
      return reply(401, { detail: { code: 'invalid_access_token' } });
    }
    if (c.path === '/v1/auth/refresh') return reply(200, rotated(2));
    return reply(500);
  });
  await assert.rejects(S.loadMe(), (e) => e.code === 'invalid_refresh_token');

  await S.setSession(stale({ access_token: 'ACCESS-N', refresh_token: 'REFRESH-N' }));
  const s = await S.ensureFreshSession(); // 이전 실패의 "진행 중" 표시가 남아 있으면 여기서 즉시 실패
  assert.equal(s.accessToken, 'ACCESS-2');
  assert.deepEqual(calls.filter((c) => c.path === '/v1/auth/refresh').map((c) => c.body.refresh_token), ['REFRESH-N']);
});

test('경합 B: refresh 진행 중 로그아웃해도 그 응답이 세션을 되살리지 않는다', async () => {
  await S.setSession(stale());
  const g = gate();
  mockFetch(async (c) => {
    if (c.path === '/v1/auth/refresh') { await g.promise; return reply(200, rotated(2)); }
    return reply(200, { message: 'logged_out' });
  });
  const refreshing = S.ensureFreshSession().catch((e) => e);
  await sleep(5);
  await S.logoutSession();
  g.open();
  await refreshing;
  assert.equal(S.getSession(), null, '로그아웃 후 메모리 세션이 부활');
  assert.equal(secure.store.has(KEY), false, '로그아웃 후 토큰이 저장소에 다시 기록됨 → 앱 재시작 시 자동 로그인');
});

test('경합 C: 낡은 refresh 의 실패가 그 사이 새로 로그인한 세션을 지우지 않는다', async () => {
  await S.setSession(stale());
  let forced = 0;
  S.setForcedLogoutHandler(() => { forced += 1; });
  const g = gate();
  mockFetch(async () => { await g.promise; return reply(401, { detail: { code: 'invalid_refresh_token' } }); });
  const refreshing = S.ensureFreshSession().catch((e) => e);
  await sleep(5);
  await S.setSession(loginBody({ access_token: 'ACCESS-NEW', refresh_token: 'REFRESH-NEW' })); // 다시 로그인
  g.open();
  await refreshing;
  assert.equal(S.getSession()?.refreshToken, 'REFRESH-NEW');
  assert.ok(secure.store.has(KEY));
  assert.equal(forced, 0, '새 세션이 살아있는데 강제 로그아웃 안내가 뜸');
});

test('경합 D: 낡은 refresh 의 성공 응답이 그 사이 로그인한 다른 세션을 덮어쓰지 않는다', async () => {
  await S.setSession(stale({ refresh_token: 'REFRESH-OLD' }));
  const g = gate();
  mockFetch(async () => { await g.promise; return reply(200, rotated(9)); });
  const refreshing = S.ensureFreshSession().catch((e) => e);
  await sleep(5);
  await S.setSession(loginBody({ access_token: 'ACCESS-NEW', refresh_token: 'REFRESH-NEW' })); // 다른 계정으로 로그인
  g.open();
  await refreshing;
  assert.equal(S.getSession()?.refreshToken, 'REFRESH-NEW', '이전 계정의 토큰이 새 세션을 덮어씀');
  assert.equal(stored().refreshToken, 'REFRESH-NEW');
});

// ── authorizedFetch (v0.2 §6 보호 API 공통 규칙) ─────────────────────────

const API_X = 'http://api.test/v1/tastings';
const e401 = (code) => reply(401, { error: { code, message: 'm' } });

test('authorizedFetch: Bearer 첨부, 호출자 헤더 보존, 응답 본문을 호출자가 읽을 수 있다', async () => {
  await S.setSession(loginBody());
  const calls = mockFetch(async () => reply(200, { items: [1] }));
  const res = await S.authorizedFetch(API_X, { method: 'GET', headers: { 'X-Trace': 't' } });
  assert.equal(calls[0].headers.Authorization, 'Bearer ACCESS-1');
  assert.equal(calls[0].headers['X-Trace'], 't');
  assert.deepEqual(await res.json(), { items: [1] });
});

test('authorizedFetch: 401 invalid_access_token → refresh 1회 → 새 토큰으로 재시도, 재시도 응답 본문 읽기 가능', async () => {
  await S.setSession(loginBody());
  const calls = mockFetch(async (c) => {
    if (c.path === '/v1/auth/refresh') return reply(200, rotated(2));
    return c.headers.Authorization === 'Bearer ACCESS-1' ? e401('invalid_access_token') : reply(200, { ok: true });
  });
  const res = await S.authorizedFetch(API_X);
  assert.deepEqual(calls.map((c) => c.path), ['/v1/tastings', '/v1/auth/refresh', '/v1/tastings']);
  assert.equal(calls[2].headers.Authorization, 'Bearer ACCESS-2');
  assert.deepEqual(await res.json(), { ok: true });
});

test('authorizedFetch: 다른 401(missing_access_token 등)·재시도 401 은 그대로 반환 — refresh 남발·무한 루프 없음', async () => {
  await S.setSession(loginBody());
  let calls = mockFetch(async () => e401('missing_access_token'));
  assert.equal((await S.authorizedFetch(API_X)).status, 401);
  assert.equal(calls.length, 1);

  calls = mockFetch(async (c) => (c.path === '/v1/auth/refresh' ? reply(200, rotated(2)) : e401('invalid_access_token')));
  assert.equal((await S.authorizedFetch(API_X)).status, 401);
  assert.equal(calls.length, 3, '요청 → refresh → 재시도 1번으로 끝');
});

test('authorizedFetch: 동시 401 3건도 refresh 는 1번(single-flight)', async () => {
  await S.setSession(loginBody());
  const calls = mockFetch(async (c) => {
    if (c.path === '/v1/auth/refresh') { await sleep(10); return reply(200, rotated(2)); }
    return c.headers.Authorization === 'Bearer ACCESS-1' ? e401('invalid_access_token') : reply(200, {});
  });
  const rs = await Promise.all([S.authorizedFetch(API_X), S.authorizedFetch(API_X), S.authorizedFetch(API_X)]);
  assert.ok(rs.every((r) => r.status === 200));
  assert.equal(calls.filter((c) => c.path === '/v1/auth/refresh').length, 1);
});

test('authorizedFetch: refresh 실패(invalid_refresh_token) → 세션 정리·강제 로그아웃, 예외 전달', async () => {
  await S.setSession(loginBody());
  const reasons = [];
  S.setForcedLogoutHandler((e) => reasons.push(e.code));
  mockFetch(async (c) => (c.path === '/v1/auth/refresh' ? e401('invalid_refresh_token') : e401('invalid_access_token')));
  await assert.rejects(S.authorizedFetch(API_X), (e) => e.code === 'invalid_refresh_token');
  assert.deepEqual(reasons, ['invalid_refresh_token']);
  assert.equal(S.getSession(), null);
});

test('authorizedFetch: 403 user_unavailable → 세션 정리·강제 로그아웃, 응답은 호출자에게', async () => {
  await S.setSession(loginBody());
  const reasons = [];
  S.setForcedLogoutHandler((e) => reasons.push(e.code));
  mockFetch(async () => reply(403, { error: { code: 'user_unavailable', message: 'm' } }));
  const res = await S.authorizedFetch(API_X);
  assert.equal(res.status, 403);
  assert.deepEqual(reasons, ['user_unavailable']);
  assert.equal(S.getSession(), null);
});

test('authorizedFetch: 세션 없으면 missing_access_token, 요청 안 보냄', async () => {
  const calls = mockFetch(async () => reply(200, {}));
  await assert.rejects(S.authorizedFetch(API_X), (e) => e.code === 'missing_access_token');
  assert.equal(calls.length, 0);
});

test('authorizedFetch: 답을 기다리는 사이에 로그아웃하거나 계정이 바뀌면 앞 계정의 답을 돌려주지 않는다 → session_changed', async () => {
  const other = loginBody({ access_token: 'ACCESS-B', user: { ...loginBody().user, id: 'user-uuid-2' } });
  const reasons = [];
  S.setForcedLogoutHandler((e) => reasons.push(e.code));
  for (const next of [() => S.clearSession(), () => S.setSession(other)]) {
    for (const answer of [reply(200, { mine: true }), reply(403, { error: { code: 'user_unavailable', message: 'm' } })]) {
      const late = gate();
      await S.setSession(loginBody());
      mockFetch(async () => { await late.promise; return answer; });
      const asked = assert.rejects(S.authorizedFetch(API_X), (e) => e.code === 'session_changed');
      await sleep(5);
      await next();
      late.open();
      await asked;
    }
  }
  assert.deepEqual(reasons, [], '앞 계정에 온 답으로 새 계정을 로그아웃시키지 않는다');
});
