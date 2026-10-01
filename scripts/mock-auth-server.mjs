// mock-auth-server — 백엔드 인증 계약 v0.2 를 흉내 내는 "개발용 가짜 인증 서버". 실제 백엔드(Bottle_Universe_BE)가 아니다.
// 실제 백엔드 없이 프론트 화면 흐름(소셜 가입·닉네임·이메일 인증·refresh·로그아웃·오류 UI)을 직접 눌러 보기 위한 것.
//
// 사용:  npm run mock:auth            (기본 http://localhost:8000 — 실제 백엔드와 같은 포트라 둘 중 하나만 띄운다)
//        MOCK_ACCESS_TTL=40 npm run mock:auth    access token 40초 → refresh 회전을 빨리 확인
//        MOCK_EMAIL_FAIL=1 npm run mock:auth     가입 시 503 email_delivery_failed (계정은 생성됨)
//
// 실제와 다른 점(가짜인 부분):
//  - Google/Kakao 로 code 를 교환하지 않는다. 브라우저가 받아 온 실제 code 는 "형식·1회 사용"만 검사한다.
//  - provider 사용자는 provider 마다 1명으로 가정한다(첫 로그인 = 신규 가입, 이후 = 기존 사용자).
//  - PKCE verifier 는 길이만 검사한다(provider 검증 없음). 이메일은 보내지 않고 이 콘솔에 인증 링크를 찍는다.
// 상태는 메모리에만 있다 — 서버를 재시작하면 모두 초기화된다(POST /__mock/reset 도 같음).
import http from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';

const PORT = Number(process.env.MOCK_AUTH_PORT || 8000);
const WEB_ORIGIN = 'http://localhost:8081';
const ACCESS_TTL = Number(process.env.MOCK_ACCESS_TTL || 900); // 초
const EMAIL_FAIL = process.env.MOCK_EMAIL_FAIL === '1';
const REDIRECT_ALLOW = new Set([
  'http://localhost:8081/oauth/google/callback',
  'http://localhost:8081/oauth/kakao/callback',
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

  // ── 테스트 보조(실제 API 아님) ──
  'POST /__mock/reset': () => { reset(); return { status: 200, body: { message: 'reset' } }; },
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

// ── HTTP ──────────────────────────────────────────────────────────────────
const MESSAGES = { not_found: 'Not found', method_not_allowed: 'Method not allowed', internal_server_error: 'Internal server error' };
const server = http.createServer(async (req, res) => {
  const cors = {
    'Access-Control-Allow-Origin': WEB_ORIGIN,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    Vary: 'Origin',
  };
  const send = (status, body) => {
    res.writeHead(status, { ...cors, 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }

  const path = new URL(req.url, 'http://x').pathname;
  const route = routes[`${req.method} ${path}`];
  let status = 200;
  try {
    if (!route) {
      const pathExists = Object.keys(routes).some((k) => k.endsWith(` ${path}`));
      fail(pathExists ? 405 : 404, pathExists ? 'method_not_allowed' : 'not_found');
    }
    let body = null;
    if (req.method === 'POST') {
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
