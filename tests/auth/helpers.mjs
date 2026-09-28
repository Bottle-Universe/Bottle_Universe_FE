// 테스트 공용 도우미 — 가짜 백엔드(fetch 목), 콘솔 캡처, 응답 픽스처.

// 가짜 fetch. handler(call, calls) 가 Response 를 돌려주거나 Error 를 돌려주면(=throw) 네트워크 오류가 된다.
export function mockFetch(handler) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    const call = {
      url: String(url),
      path: new URL(String(url)).pathname,
      method: init.method,
      headers: init.headers || {},
      body: init.body ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    const out = await handler(call, calls);
    if (out instanceof Error) throw out;
    return out;
  };
  return calls;
}

export const reply = (status, body) =>
  new Response(body === undefined ? '' : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// 백엔드 명세(§6)의 성공 응답. nickname 은 백엔드가 "항상 존재"로 확정.
export const loginBody = (over = {}) => ({
  access_token: 'ACCESS-1',
  refresh_token: 'REFRESH-1',
  token_type: 'bearer',
  expires_in: 900,
  user: { id: 'user-uuid-1', email: 'a@b.com', display_name: 'Provider Name', nickname: 'BottleFriend', is_email_verified: true },
  ...over,
});

// 로그·콘솔 유출 검사용 — 테스트 구간 동안 console.* 출력을 모은다.
export function captureConsole() {
  const lines = [];
  const orig = {};
  for (const m of ['log', 'info', 'warn', 'error', 'debug']) {
    orig[m] = console[m];
    console[m] = (...a) => lines.push(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '));
  }
  return { lines, restore: () => { for (const m of Object.keys(orig)) console[m] = orig[m]; } };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 여러 요청이 동시에 붙은 것을 만들기 위한 수동 게이트
export function gate() {
  let open;
  const promise = new Promise((r) => { open = r; });
  return { promise, open };
}
