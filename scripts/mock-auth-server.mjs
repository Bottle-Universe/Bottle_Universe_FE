// mock-auth-server — 백엔드 인증 계약 v0.2 를 흉내 내는 "개발용 가짜 인증 서버". 실제 백엔드(Bottle_Universe_BE)가 아니다.
// 실제 백엔드 없이 프론트 화면 흐름(소셜 가입·닉네임·이메일 인증·refresh·로그아웃·오류 UI)을 직접 눌러 보기 위한 것.
//
// 사용:  npm run mock:auth            (기본 http://localhost:8000 — 실제 백엔드와 같은 포트라 둘 중 하나만 띄운다)
//        MOCK_ACCESS_TTL=40 npm run mock:auth    access token 40초 → refresh 회전을 빨리 확인
//        MOCK_EMAIL_FAIL=1 npm run mock:auth     가입 시 503 email_delivery_failed (계정은 생성됨)
//        MOCK_ANALYSIS_MS=3000 npm run mock:auth 긴 리뷰 분석 완료까지 걸리는 시간(기본 3초)
// 리뷰 API(작성·조회·수정·삭제·재분석)도 백엔드 main 0f06719 계약대로 흉내 낸다 — 아래 "리뷰 API" 절.
//
// 실제와 다른 점(가짜인 부분):
//  - Google/Kakao 로 code 를 교환하지 않는다. 브라우저가 받아 온 실제 code 는 "형식·1회 사용"만 검사한다.
//  - provider 사용자는 provider 마다 1명으로 가정한다(첫 로그인 = 신규 가입, 이후 = 기존 사용자).
//  - PKCE verifier 는 길이만 검사한다(provider 검증 없음). 이메일은 보내지 않고 이 콘솔에 인증 링크를 찍는다.
// 상태는 메모리에만 있다 — 서버를 재시작하면 모두 초기화된다(POST /__mock/reset 도 같음).
import http from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';

const PORT = Number(process.env.MOCK_AUTH_PORT || 8000);
// 웹 origin — CORS 와 웹 callback 허용 목록에 쓴다. 8081 이 다른 Expo 로 사용 중일 때 테스트용으로만 바꾼다.
const WEB_ORIGIN = (process.env.MOCK_WEB_ORIGIN || 'http://localhost:8081').replace(/\/+$/, '');
const ACCESS_TTL = Number(process.env.MOCK_ACCESS_TTL || 900); // 초
const EMAIL_FAIL = process.env.MOCK_EMAIL_FAIL === '1';
const REDIRECT_ALLOW = new Set([
  `${WEB_ORIGIN}/oauth/google/callback`,
  `${WEB_ORIGIN}/oauth/kakao/callback`,
  'bottleuniverse://oauth/google/callback',
  'bottleuniverse://oauth/kakao/callback',
]);
const NICKNAME_RE = /^[a-zA-Z0-9_가-힣]{2,20}$/;

// ── 메모리 상태 ───────────────────────────────────────────────────────────
let users, social, usedCodes, access, refresh, verifyTokens;
function reset() {
  users = new Map(); // id → { id, email, display_name, nickname, is_email_verified, password, active }
  social = new Map(); // provider → userId
  usedCodes = new Set();
  access = new Map(); // token → { userId, exp }
  refresh = new Map(); // token → userId
  verifyTokens = new Map(); // token → userId
}
reset();

const tok = (n = 32) => randomBytes(n).toString('base64url');
const nickKey = (v) => v.normalize('NFKC').toLowerCase();
const publicUser = (u) => ({
  id: u.id, email: u.email, display_name: u.display_name, nickname: u.nickname, is_email_verified: u.is_email_verified,
});
const issue = (u) => {
  const a = tok(), r = tok();
  access.set(a, { userId: u.id, exp: Date.now() + ACCESS_TTL * 1000 });
  refresh.set(r, u.id);
  return { access_token: a, refresh_token: r, token_type: 'bearer', expires_in: ACCESS_TTL, user: publicUser(u) };
};

class ApiError extends Error {
  constructor(status, code, fields) { super(code); this.status = status; this.code = code; this.fields = fields; }
}
const fail = (status, code, fields) => { throw new ApiError(status, code, fields); };
const str = (body, key, min, max, { optional = false } = {}) => {
  const v = body?.[key];
  if (v === undefined || v === null) {
    if (optional) return undefined;
    fail(422, 'validation_error', [{ location: ['body', key], type: 'missing' }]);
  }
  if (typeof v !== 'string') fail(422, 'validation_error', [{ location: ['body', key], type: 'string_type' }]);
  if (v.length < min) fail(422, 'validation_error', [{ location: ['body', key], type: 'string_too_short' }]);
  if (v.length > max) fail(422, 'validation_error', [{ location: ['body', key], type: 'string_too_long' }]);
  return v;
};
const checkNickname = (nickname) => {
  if (!NICKNAME_RE.test(nickname.normalize('NFKC'))) fail(422, 'invalid_nickname');
  for (const u of users.values()) if (nickKey(u.nickname) === nickKey(nickname)) fail(409, 'nickname_already_taken');
};
const activeUser = (id) => {
  const u = users.get(id);
  if (!u) return null;
  if (!u.active) fail(403, 'user_unavailable');
  return u;
};
const sendVerifyLink = (u) => {
  for (const [t, id] of verifyTokens) if (id === u.id) verifyTokens.delete(t); // 새 링크 → 이전 링크 무효
  const t = tok(24);
  verifyTokens.set(t, u.id);
  console.log(`\n[mock] 인증 메일(${u.email}) — 웹:     ${WEB_ORIGIN}/auth/verify-email?token=${t}`);
  console.log(`[mock]                    Android: bottleuniverse://verify?token=${t}\n`);
};

// ── 라우트 ────────────────────────────────────────────────────────────────
function oauth(provider, body) {
  str(body, 'code', 2, 4096);
  const redirectUri = str(body, 'redirect_uri', 3, 2048);
  str(body, 'code_verifier', 1, 256, { optional: true });
  const nickname = str(body, 'nickname', 2, 20, { optional: true });
  if (!REDIRECT_ALLOW.has(redirectUri)) fail(400, 'invalid_redirect_uri'); // 교환 전 거절 → code 소모 안 됨
  if (usedCodes.has(body.code)) fail(401, 'oauth_exchange_failed');
  usedCodes.add(body.code); // 여기부터는 "교환됨" — 이후 오류여도 같은 code 재사용 불가

  const existing = social.get(provider);
  if (existing) return { status: 200, body: issue(activeUser(existing)) }; // 기존 계정: 닉네임 동봉돼도 무시
  if (!nickname) fail(422, 'nickname_required');
  checkNickname(nickname);
  const u = {
    id: randomUUID(), nickname, active: true, password: null,
    email: provider === 'google' ? `mock.google.user@example.com` : null, // Kakao = 이메일 미제공 사용자 재현
    display_name: provider === 'google' ? 'Mock Google User' : null,
    is_email_verified: provider === 'google',
  };
  users.set(u.id, u);
  social.set(provider, u.id);
  return { status: 200, body: issue(u) };
}

const routes = {
  'GET /health': () => ({ status: 200, body: { status: 'ok', mock: true, version: '0.2.0-mock' } }),
  'POST /v1/auth/oauth/google': (b) => oauth('google', b),
  'POST /v1/auth/oauth/kakao': (b) => oauth('kakao', b),

  'POST /v1/auth/email/signup': (b) => {
    const email = str(b, 'email', 3, 320).trim().toLowerCase();
    const password = str(b, 'password', 10, 128);
    const nickname = str(b, 'nickname', 2, 20);
    const display_name = str(b, 'display_name', 1, 100, { optional: true }) ?? null;
    if ([...users.values()].some((u) => u.email === email)) fail(409, 'email_already_registered');
    checkNickname(nickname);
    const u = { id: randomUUID(), email, password, nickname, display_name, is_email_verified: false, active: true };
    users.set(u.id, u);
    if (EMAIL_FAIL) fail(503, 'email_delivery_failed'); // 계정은 이미 생성됨 → 재발송으로 복구
    sendVerifyLink(u);
    return { status: 202, body: { message: 'verification_email_sent' } };
  },
  'POST /v1/auth/email/resend': (b) => {
    const email = str(b, 'email', 3, 320).trim().toLowerCase();
    const u = [...users.values()].find((x) => x.email === email);
    if (u && u.active && !u.is_email_verified && u.password) sendVerifyLink(u);
    return { status: 202, body: { message: 'verification_email_sent_if_eligible' } }; // 대상 여부와 무관하게 같은 응답
  },
  'POST /v1/auth/email/verify': (b) => {
    const t = str(b, 'token', 20, 256);
    const id = verifyTokens.get(t);
    if (!id) fail(400, 'invalid_or_expired_verification_token');
    verifyTokens.delete(t);
    const u = activeUser(id);
    u.is_email_verified = true;
    return { status: 200, body: issue(u) };
  },
  'POST /v1/auth/email/login': (b) => {
    const email = str(b, 'email', 3, 320).trim().toLowerCase();
    const password = str(b, 'password', 1, 128);
    const u = [...users.values()].find((x) => x.email === email && x.password === password);
    if (!u) fail(401, 'invalid_credentials');
    if (!u.active) fail(403, 'user_unavailable');
    if (!u.is_email_verified) fail(403, 'email_not_verified');
    return { status: 200, body: issue(u) };
  },

  'GET /v1/auth/me': (_b, req) => {
    const h = req.headers.authorization || '';
    if (!h.startsWith('Bearer ')) fail(401, 'missing_access_token');
    const a = access.get(h.slice(7));
    if (!a || a.exp < Date.now()) fail(401, 'invalid_access_token');
    const u = activeUser(a.userId);
    if (!u) fail(401, 'invalid_access_token');
    return { status: 200, body: publicUser(u) };
  },
  'POST /v1/auth/refresh': (b) => {
    const r = str(b, 'refresh_token', 20, 256);
    const id = refresh.get(r);
    if (!id) fail(401, 'invalid_refresh_token');
    refresh.delete(r); // 회전 — 이전 refresh 즉시 폐기
    const u = activeUser(id);
    if (!u) fail(401, 'invalid_refresh_token');
    return { status: 200, body: issue(u) };
  },
  'POST /v1/auth/logout': (b) => {
    refresh.delete(str(b, 'refresh_token', 20, 256));
    return { status: 200, body: { message: 'logged_out' } };
  },

  // 리뷰 분석 강제 실패 — 다음에 분석되는 긴 리뷰를 failed 로(재분석 버튼 확인용)
  'POST /__mock/fail-next-analysis': () => { failNextAnalysis = true; return { status: 200, body: { message: 'next analysis will fail' } }; },
  // 상품 비활성화 → 리뷰 작성·수정 시 404 product_not_found
  'POST /__mock/deactivate-product': (b) => { inactiveProducts.add(String(b?.product_id || '')); return { status: 200, body: { inactive: [...inactiveProducts] } }; },

  // ── 테스트 보조(실제 API 아님) ──
  'POST /__mock/reset': () => { reset(); resetReviews(); resetTasted(); return { status: 200, body: { message: 'reset' } }; },
  'GET /__mock/state': () => ({
    status: 200,
    body: { users: [...users.values()].map((u) => ({ ...publicUser(u), active: u.active })), social: Object.fromEntries(social) },
  }),
  // 계정 비활성화 → 다음 /me·refresh 에서 403 user_unavailable
  'POST /__mock/disable': (b) => {
    const u = [...users.values()].find((x) => nickKey(x.nickname) === nickKey(String(b?.nickname || '')));
    if (!u) fail(404, 'not_found');
    u.active = false;
    return { status: 200, body: { disabled: u.nickname } };
  },
  // access token 전부 무효화 → 다음 /me 에서 invalid_access_token → refresh 1회 확인
  'POST /__mock/expire-access': () => { access.clear(); return { status: 200, body: { message: 'access tokens cleared' } }; },
};

// ── 리뷰 API (백엔드 main 0f06719 reviews/router.py·service.py·schemas.py 흉내) ─────────────────
// 상품 카탈로그는 없다 — 모든 product_id 를 활성 상품으로 보고, /__mock/deactivate-product 로 비활성화한 것만 404.
// 실제와 같은 점: 작성 POST 201(이미 있으면 409) · 수정 PUT(없으면 404) · 삭제 204 · 재분석 202(failed 만, 아니면 409),
//   내 리뷰 조회는 상품을 확인하지 않음(review_not_found 만), 15개 축 key·0~10 정수·최소 1개·모르는 키 422, 긴 리뷰 10~5000자.
// 긴 리뷰 분석: pending → (MOCK_ANALYSIS_MS 뒤 조회 시) succeeded | no_flavor — 본문 키워드로 흉내(LLM 아님).
const AXES = ['sweet', 'acidity', 'umami', 'tannin', 'body', 'carbonation', 'alcohol', 'finish',
  'fruity', 'floral_herbal', 'nutty_roasted', 'oak_vanilla', 'spicy', 'yeast_earthy', 'peat_smoky'];
const ANALYSIS_MS = Number(process.env.MOCK_ANALYSIS_MS || 3000);
const KEYWORDS = [[/smok|peat/i, 'peat_smoky', 8], [/sweet|honey|caramel/i, 'sweet', 6], [/fruit|berry|apple|citrus/i, 'fruity', 7],
  [/oak|vanilla/i, 'oak_vanilla', 7], [/spic|pepper/i, 'spicy', 6], [/long finish/i, 'finish', 8], [/acid|tart/i, 'acidity', 6]];
let reviews = new Map(); // `${userId}|${productId}` → review
let inactiveProducts = new Set();
let failNextAnalysis = false;
const resetReviews = () => { reviews = new Map(); inactiveProducts = new Set(); failNextAnalysis = false; };
const emptyScores = () => Object.fromEntries(AXES.map((a) => [a, null]));

function currentUser(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) fail(401, 'missing_access_token');
  const a = access.get(h.slice(7));
  if (!a || a.exp < Date.now()) fail(401, 'invalid_access_token');
  const u = users.get(a.userId);
  if (!u) fail(401, 'invalid_access_token');
  if (!u.active) fail(403, 'user_unavailable');
  return u;
}
const reviewable = (pid) => { if (inactiveProducts.has(pid)) fail(404, 'product_not_found'); };

// ReviewIn = ShortReviewIn | LongReviewIn (extra="forbid")
function parseReview(b) {
  if (!b || typeof b !== 'object') fail(422, 'validation_error', [{ location: ['body'], type: 'model_type' }]);
  if (b.type === 'short') {
    for (const k of Object.keys(b)) if (!['type', 'scores'].includes(k)) fail(422, 'validation_error', [{ location: ['body', k], type: 'extra_forbidden' }]);
    const s = b.scores;
    if (!s || typeof s !== 'object' || Array.isArray(s)) fail(422, 'validation_error', [{ location: ['body', 'scores'], type: 'model_type' }]);
    const scores = emptyScores();
    for (const [k, v] of Object.entries(s)) {
      if (!AXES.includes(k)) fail(422, 'validation_error', [{ location: ['body', 'scores', k], type: 'extra_forbidden' }]);
      if (v === null) continue;
      if (!Number.isInteger(v) || v < 0 || v > 10) fail(422, 'validation_error', [{ location: ['body', 'scores', k], type: 'int_type' }]);
      scores[k] = v;
    }
    if (AXES.every((a) => scores[a] === null)) fail(422, 'validation_error', [{ location: ['body', 'scores'], type: 'value_error' }]);
    return { type: 'short', scores, body: null };
  }
  if (b.type === 'long') {
    for (const k of Object.keys(b)) if (!['type', 'body'].includes(k)) fail(422, 'validation_error', [{ location: ['body', k], type: 'extra_forbidden' }]);
    const body = typeof b.body === 'string' ? b.body.trim() : null;
    if (body === null || body.length < 10 || body.length > 5000) fail(422, 'validation_error', [{ location: ['body', 'body'], type: 'value_error' }]);
    return { type: 'long', scores: emptyScores(), body };
  }
  fail(422, 'validation_error', [{ location: ['body', 'type'], type: 'union_tag_invalid' }]);
}

function applyReview(r, p) {
  const now = new Date().toISOString();
  Object.assign(r, { type: p.type, body: p.body, scores: p.scores, updated_at: now });
  if (p.type === 'long') Object.assign(r, { status: 'pending', attempts: 0, error_code: null, analyzed_at: null, analyzeAt: Date.now() + ANALYSIS_MS });
  else Object.assign(r, { status: 'not_required', attempts: 0, error_code: null, analyzed_at: null, analyzeAt: null });
}

// 조회 시점에 분석 진행 흉내(작업자 대신)
function settle(r) {
  if (r.type === 'long' && r.status === 'pending' && r.analyzeAt && Date.now() >= r.analyzeAt) {
    r.attempts += 1;
    if (failNextAnalysis) {
      failNextAnalysis = false;
      Object.assign(r, { status: 'failed', error_code: 'mock_failure', analyzeAt: null });
    } else {
      const scores = emptyScores();
      for (const [re, axis, v] of KEYWORDS) if (re.test(r.body || '')) scores[axis] = v;
      const found = AXES.some((a) => scores[a] !== null);
      Object.assign(r, { scores, status: found ? 'succeeded' : 'no_flavor', analyzed_at: new Date().toISOString(), analyzeAt: null });
    }
  }
  return r;
}

const reviewOut = (r) => {
  settle(r);
  return {
    id: r.id, product_id: r.product_id, type: r.type, body: r.body, scores: { ...r.scores },
    analysis: { status: r.status, attempts: r.attempts, error_code: r.error_code, analyzed_at: r.analyzed_at },
    author: { nickname: users.get(r.user_id)?.nickname ?? '' }, product: null, created_at: r.created_at, updated_at: r.updated_at,
  };
};

// ── 보관함(마셔 봄·관심)·스캔 기록 API (실서버 v0.2.0 openapi 흉내) ─────────────────────────────
// 상품 카탈로그는 없다 — user:… 와 MOCK_UNKNOWN_PRODUCTS(기본 rochefort,dassai39)만 404 product_not_found.
// 목록 상품 정보는 id 만 의미 있다(name=id, country 빈값) — 프론트는 시드·도감 샤드에서 채운다.
// 보관함 항목 = { tasted_at|null, favorite, created_at, updated_at }. 마셔 봄·관심이 둘 다 꺼지면 항목을 지운다.
const UNKNOWN = new Set((process.env.MOCK_UNKNOWN_PRODUCTS ?? 'rochefort,dassai39').split(',').map((s) => s.trim()).filter(Boolean));
let shelf = new Map(); // userId → Map(productId → entry)
let scans = new Map(); // userId → [ScanOut]
const resetTasted = () => { shelf = new Map(); scans = new Map(); };
const knownProduct = (pid) => { if (pid.startsWith('user:') || UNKNOWN.has(pid)) fail(404, 'product_not_found'); };
const userShelf = (u) => { if (!shelf.has(u.id)) shelf.set(u.id, new Map()); return shelf.get(u.id); };
const userScans = (u) => { if (!scans.has(u.id)) scans.set(u.id, []); return scans.get(u.id); };
const mockProduct = (pid) => ({ id: pid, name: pid, brand: '', category: '위스키', country: '', region: '', abv: null, image_url: null, is_active: true });
const stateOut = (pid, e) => ({ product_id: pid, is_favorite: !!e?.favorite, tasted: !!e?.tasted_at, tasted_at: e?.tasted_at ?? null, updated_at: e?.updated_at ?? null });
function editShelf(u, pid, patch) {
  knownProduct(pid);
  const m = userShelf(u); const now = new Date().toISOString();
  const e = { tasted_at: null, favorite: false, created_at: now, ...m.get(pid), ...patch, updated_at: now };
  if (!e.tasted_at && !e.favorite) m.delete(pid); else m.set(pid, e);
  return stateOut(pid, m.get(pid));
}
function putTasted(u, pid, b) {
  const at = b?.tasted_at == null ? new Date() : new Date(b.tasted_at);
  if (b?.tasted_at != null && (typeof b.tasted_at !== 'string' || !/[zZ]|[+-]\d\d:?\d\d$/.test(b.tasted_at) || isNaN(at))) {
    fail(422, 'validation_error', [{ location: ['body', 'tasted_at'], type: 'timezone_aware' }]);
  }
  return editShelf(u, pid, { tasted_at: at.toISOString() });
}
const byNick = (b) => {
  const u = [...users.values()].find((x) => nickKey(x.nickname) === nickKey(String(b?.nickname || '')));
  if (!u) fail(404, 'not_found');
  return u;
};
const page = (all, q) => {
  const limit = Math.min(50, Math.max(1, Number(q.get('limit') || 20)));
  const off = Number(q.get('cursor') || 0);
  return { items: all.slice(off, off + limit), next_cursor: off + limit < all.length ? String(off + limit) : null };
};
routes['GET /v1/users/me/products'] = (_b, req) => {
  const u = currentUser(req);
  const q = new URL(req.url, 'http://x').searchParams;
  const f = q.get('filter') || 'all';
  let all = [...userShelf(u)].filter(([, e]) => f === 'all' || (f === 'tasted' ? !!e.tasted_at : e.favorite));
  all = f === 'tasted' ? all.sort((a, b) => b[1].tasted_at.localeCompare(a[1].tasted_at)) : all.sort((a, b) => b[1].updated_at.localeCompare(a[1].updated_at));
  const p = page(all, q);
  return { status: 200, body: { ...p, items: p.items.map(([pid, e]) => ({ product: mockProduct(pid), is_favorite: e.favorite, tasted_at: e.tasted_at, created_at: e.created_at, updated_at: e.updated_at })) } };
};
// 시음 일괄 업로드 — 전부 적용 또는 전부 미적용(실서버 2026-11-29). 서버에 없는 상품이 섞이면 404 product_not_found.
routes['POST /v1/users/me/products/tasted:batch'] = (b, req) => {
  const u = currentUser(req);
  const items = Array.isArray(b?.items) ? b.items : [];
  if (!items.length || items.length > 100) fail(422, 'validation_error', [{ location: ['body', 'items'], type: 'length' }]);
  for (const it of items) knownProduct(String(it.product_id)); // 하나라도 없으면 전체 거절
  return { status: 200, body: { items: items.map((it) => putTasted(u, String(it.product_id), { tasted_at: it.tasted_at ?? null })) } };
};
routes['GET /v1/users/me/products/summary'] = (_b, req) => {
  const es = [...userShelf(currentUser(req)).values()];
  const tasted = es.filter((e) => e.tasted_at).length;
  return { status: 200, body: { tasted_count: tasted, favorite_count: es.filter((e) => e.favorite).length, categories: tasted ? [{ value: '위스키', count: tasted }] : [], countries: [], average_abv: null } };
};
routes['GET /v1/users/me/scans'] = (_b, req) => {
  const all = [...userScans(currentUser(req))].sort((a, b) => b.created_at.localeCompare(a.created_at));
  return { status: 200, body: page(all, new URL(req.url, 'http://x').searchParams) };
};
// 테스트 보조 — 닉네임 사용자의 서버 시음 기록·스캔을 직접 넣기/보기
routes['POST /__mock/seed-tasted'] = (b) => {
  const u = byNick(b);
  for (const pid of b.product_ids || []) putTasted(u, String(pid), { tasted_at: b.tasted_at ?? null });
  return { status: 200, body: { tasted: [...userShelf(u)].filter(([, e]) => e.tasted_at).map(([k]) => k) } };
};
routes['POST /__mock/seed-scans'] = (b) => {
  const u = byNick(b);
  for (const sc of b.scans || []) {
    userScans(u).push({
      id: randomUUID(), result_status: sc.status || (sc.product_id ? 'HIT' : 'MISS'),
      matched_product: sc.product_id ? { ...mockProduct(sc.product_id), name: sc.name || sc.product_id } : null,
      extraction: sc.extraction || {}, candidates: [], match_score: sc.product_id ? 0.9 : null, extraction_confidence: 0.8,
      created_at: sc.created_at || new Date().toISOString(),
    });
  }
  return { status: 200, body: { scans: userScans(u).length } };
};
// 내 리뷰 목록 — 최신 작성순, 상품 정보 포함
routes['GET /v1/users/me/reviews'] = (_b, req) => {
  const u = currentUser(req);
  const all = [...reviews.values()].filter((r) => r.user_id === u.id).sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((r) => ({ ...reviewOut(r), product: { id: r.product_id, name: r.product_id, category: '위스키', is_active: !inactiveProducts.has(r.product_id) } }));
  return { status: 200, body: page(all, new URL(req.url, 'http://x').searchParams) };
};
// 취향 리포트 — 마셔 본 상품 중 리뷰 점수가 있는 것의 축별 평균(실서버의 리뷰·AI 평균 흉내). 서버 문구는 한국어.
routes['GET /v1/users/me/taste-report'] = (_b, req) => {
  const u = currentUser(req);
  const tasted = [...userShelf(u)].filter(([, e]) => e.tasted_at).sort((a, b) => b[1].tasted_at.localeCompare(a[1].tasted_at));
  const sums = {}; const ns = {}; const withFlavor = new Set();
  for (const r of reviews.values()) {
    if (!tasted.some(([pid]) => pid === r.product_id)) continue;
    settle(r);
    for (const a of AXES) if (r.scores[a] != null) { sums[a] = (sums[a] || 0) + r.scores[a]; ns[a] = (ns[a] || 0) + 1; withFlavor.add(r.product_id); }
  }
  const lv = (v) => (v >= 6 ? '높음' : v >= 3 ? '보통' : '낮음');
  const axes = AXES.map((a) => (ns[a] ? { axis: a, label: a, average: +(sums[a] / ns[a]).toFixed(2), position: sums[a] / ns[a] / 10, level: lv(sums[a] / ns[a]), product_count: ns[a] } : { axis: a, label: a, average: null, position: null, level: null, product_count: 0 }));
  const top = axes.filter((a) => a.average != null).sort((a, b) => b.average - a.average).slice(0, 3);
  return { status: 200, body: {
    tasted_count: tasted.length, flavor_product_count: withFlavor.size, enough_data: withFlavor.size >= 1,
    axes, top_axes: top, summary_text: '한국어 요약', trend_text: null, earlier_top_axes: [], recent_top_axes: [],
    categories: tasted.length ? [{ value: '위스키', count: tasted.length }] : [], countries: [], average_abv: null,
    recent: tasted.slice(0, 5).map(([pid, e]) => ({ product: { ...mockProduct(pid) }, tasted_at: e.tasted_at })),
  } };
};
// 테스트 보조 — 다른 사용자(닉네임, 없으면 만든다)의 리뷰를 넣는다. body 는 실제 작성 API 와 같은 ShortReviewIn | LongReviewIn
routes['POST /__mock/seed-review'] = (b) => {
  let u = [...users.values()].find((x) => nickKey(x.nickname) === nickKey(String(b?.nickname || '')));
  if (!u) { u = { id: randomUUID(), nickname: String(b.nickname), active: true, password: null, email: null, display_name: null, is_email_verified: false }; users.set(u.id, u); }
  const pid = String(b.product_id);
  const r = { id: randomUUID(), user_id: u.id, product_id: pid, created_at: b.created_at || new Date().toISOString() };
  applyReview(r, parseReview(b.review));
  reviews.set(`${u.id}|${pid}`, r);
  return { status: 200, body: { id: r.id } };
};
routes['GET /__mock/tasted'] = () => ({ status: 200, body: Object.fromEntries([...shelf].map(([uid, m]) => [users.get(uid)?.nickname || uid, [...m].filter(([, e]) => e.tasted_at).map(([k]) => k)])) });
routes['GET /__mock/shelf'] = () => ({ status: 200, body: Object.fromEntries([...shelf].map(([uid, m]) => [users.get(uid)?.nickname || uid, Object.fromEntries(m)])) });
routes['GET /__mock/scans'] = () => ({ status: 200, body: Object.fromEntries([...scans].map(([uid, a]) => [users.get(uid)?.nickname || uid, a.map((x) => x.id)])) });

// [method, 경로 정규식, handler(body, req, params)] — 고정 경로(routes)에 없을 때 순서대로 맞춘다
const patternRoutes = [
  ['PUT', /^\/v1\/users\/me\/products\/([^/]+)\/tasted$/, (b, req, [pid]) => ({ status: 200, body: putTasted(currentUser(req), pid, b) })],
  // 상품 리뷰 목록(모든 사용자) — 로그인 선택, 최신 작성순
  ['GET', /^\/v1\/products\/([^/]+)\/reviews$/, (_b, req, [pid]) => {
    knownProduct(pid);
    const all = [...reviews.values()].filter((r) => r.product_id === pid).sort((a, b) => b.created_at.localeCompare(a.created_at)).map(reviewOut);
    return { status: 200, body: page(all, new URL(req.url, 'http://x').searchParams) };
  }],
  ['DELETE', /^\/v1\/users\/me\/products\/([^/]+)\/tasted$/, (_b, req, [pid]) => ({ status: 200, body: editShelf(currentUser(req), pid, { tasted_at: null }) })],
  ['PUT', /^\/v1\/users\/me\/products\/([^/]+)\/favorite$/, (_b, req, [pid]) => ({ status: 200, body: editShelf(currentUser(req), pid, { favorite: true }) })],
  ['DELETE', /^\/v1\/users\/me\/products\/([^/]+)\/favorite$/, (_b, req, [pid]) => ({ status: 200, body: editShelf(currentUser(req), pid, { favorite: false }) })],
  ['GET', /^\/v1\/users\/me\/products\/([^/]+)$/, (_b, req, [pid]) => {
    const u = currentUser(req); knownProduct(pid);
    return { status: 200, body: stateOut(pid, userShelf(u).get(pid)) };
  }],
  ['DELETE', /^\/v1\/users\/me\/scans\/([^/]+)$/, (_b, req, [sid]) => {
    const a = userScans(currentUser(req)); const i = a.findIndex((x) => x.id === sid);
    if (i < 0) fail(404, 'scan_not_found');
    a.splice(i, 1);
    return { status: 204, body: null };
  }],
  ['POST', /^\/v1\/products\/([^/]+)\/reviews$/, (b, req, [pid]) => {
    const u = currentUser(req); reviewable(pid);
    const key = `${u.id}|${pid}`;
    if (reviews.has(key)) fail(409, 'review_already_exists');
    const p = parseReview(b);
    const r = { id: randomUUID(), user_id: u.id, product_id: pid, created_at: new Date().toISOString() };
    applyReview(r, p); reviews.set(key, r);
    return { status: 201, body: reviewOut(r) };
  }],
  ['GET', /^\/v1\/products\/([^/]+)\/reviews\/me$/, (_b, req, [pid]) => {
    const u = currentUser(req);
    const r = reviews.get(`${u.id}|${pid}`);
    if (!r) fail(404, 'review_not_found');
    return { status: 200, body: reviewOut(r) };
  }],
  ['PUT', /^\/v1\/products\/([^/]+)\/reviews\/me$/, (b, req, [pid]) => {
    const u = currentUser(req); reviewable(pid);
    const r = reviews.get(`${u.id}|${pid}`);
    if (!r) fail(404, 'review_not_found');
    applyReview(r, parseReview(b));
    return { status: 200, body: reviewOut(r) };
  }],
  ['DELETE', /^\/v1\/products\/([^/]+)\/reviews\/me$/, (_b, req, [pid]) => {
    const u = currentUser(req);
    if (!reviews.delete(`${u.id}|${pid}`)) fail(404, 'review_not_found');
    return { status: 204, body: null };
  }],
  ['POST', /^\/v1\/products\/([^/]+)\/reviews\/me\/analysis\/retry$/, (_b, req, [pid]) => {
    const u = currentUser(req); reviewable(pid);
    const r = reviews.get(`${u.id}|${pid}`);
    if (!r) fail(404, 'review_not_found');
    settle(r);
    if (r.type !== 'long' || r.status !== 'failed') fail(409, 'analysis_not_retryable');
    Object.assign(r, { status: 'pending', attempts: 0, error_code: null, analyzeAt: Date.now() + ANALYSIS_MS });
    return { status: 202, body: reviewOut(r) };
  }],
];

// ── HTTP ──────────────────────────────────────────────────────────────────
const MESSAGES = { not_found: 'Not found', method_not_allowed: 'Method not allowed', internal_server_error: 'Internal server error' };
const server = http.createServer(async (req, res) => {
  const cors = {
    'Access-Control-Allow-Origin': WEB_ORIGIN,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS', // 리뷰 수정·삭제(PUT/DELETE) 포함
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
  const send = (status, body) => {
    if (body === null) { res.writeHead(status, cors); return res.end(); } // 204 No Content
    res.writeHead(status, { ...cors, 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }

  const path = new URL(req.url, 'http://x').pathname;
  let route = routes[`${req.method} ${path}`];
  if (!route) {
    for (const [m, re, h] of patternRoutes) {
      const hit = m === req.method && re.exec(path);
      if (hit) { const params = hit.slice(1).map(decodeURIComponent); route = (b, r) => h(b, r, params); break; }
    }
  }
  let status = 200;
  try {
    if (!route) {
      const pathExists = Object.keys(routes).some((k) => k.endsWith(` ${path}`)) || patternRoutes.some(([, re]) => re.test(path));
      fail(pathExists ? 405 : 404, pathExists ? 'method_not_allowed' : 'not_found');
    }
    let body = null;
    if (req.method === 'POST' || req.method === 'PUT') {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      try { body = raw ? JSON.parse(raw) : {}; } catch { fail(422, 'validation_error', [{ location: ['body'], type: 'json_invalid' }]); }
    }
    const out = await route(body, req);
    status = out.status;
    send(out.status, out.body);
  } catch (e) {
    const err = e instanceof ApiError ? e : new ApiError(500, 'internal_server_error');
    status = err.status;
    send(err.status, { error: { code: err.code, message: MESSAGES[err.code] || err.code, ...(err.fields ? { fields: err.fields } : {}) } });
  } finally {
    console.log(`[mock] ${req.method} ${path} → ${status}`); // 본문(code·token·password)은 찍지 않는다
  }
});

server.listen(PORT, () => {
  console.log(`[mock] 가짜 인증 서버(v0.2 흉내) http://localhost:${PORT}  — 실제 백엔드 아님`);
  console.log(`[mock] CORS 허용: ${WEB_ORIGIN}, access TTL ${ACCESS_TTL}s${EMAIL_FAIL ? ', 가입 시 메일 발송 실패 모드' : ''}`);
});
