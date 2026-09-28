// expo-auth-session 스텁 — 앱 코드가 "브라우저 결과를 어떻게 다루는지"를 검증하기 위한 것.
// (state 난수 생성·PKCE 해시·Custom Tab redirect 감지는 실제 라이브러리 몫이라 여기선 검증하지 않는다.)
export const ResponseType = { Code: 'code' };
export const CodeChallengeMethod = { S256: 'S256', Plain: 'plain' };
export const makeRedirectUri = ({ scheme, path } = {}) => `${scheme}://${path ?? ''}`;

// 생성된 AuthRequest 기록 + 테스트가 브라우저 결과를 주입하는 지점
export const requests = [];
export const control = { next: null }; // (request) => AuthSessionResult
export const __reset = () => { requests.length = 0; control.next = null; };

let seq = 0;
export class AuthRequest {
  constructor(config) {
    this.config = config;
    this.redirectUri = config.redirectUri;
    this.state = `STATE-${++seq}`;
    this.codeVerifier = undefined;
    requests.push(this);
  }
  async promptAsync(discovery, options) {
    this.discovery = discovery;
    this.promptOptions = options;
    // 실제 라이브러리도 PKCE 사용 시 authorize URL 만들 때(= promptAsync 안) verifier 를 생성한다.
    if (this.config.usePKCE) this.codeVerifier = `VERIFIER-${seq}`;
    return control.next ? control.next(this) : { type: 'cancel' };
  }
}
