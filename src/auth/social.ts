// auth/social.ts — provider(Google/Kakao) authorization code flow 의 "앞단".
// 시스템 브라우저로 authorization code 만 받아온다. code→token 교환은 백엔드가 한다(문서 §2·§9).
import * as WebBrowser from 'expo-web-browser';
import { AuthRequest, CodeChallengeMethod, ResponseType } from 'expo-auth-session';
import type { AuthRequestPromptOptions, DiscoveryDocument } from 'expo-auth-session';
import { providerConfig, isProviderConfigured } from './config';
import type { Provider } from './config';
import { AuthError } from './errors';

// 웹 팝업에서 돌아온 리다이렉트를 정리(네이티브에선 no-op).
WebBrowser.maybeCompleteAuthSession();

export interface AuthCodeResult {
  code: string;
  redirectUri: string; // provider 요청에 실제로 쓴 문자열 — 백엔드에 동일하게 전달(문서 §9.5)
  codeVerifier?: string; // PKCE 를 쓴 경우에만 채워짐(문서 §2)
}

export async function authorize(provider: Provider): Promise<AuthCodeResult> {
  if (!isProviderConfigured(provider)) {
    throw new AuthError('config_missing', `${provider} client id (EXPO_PUBLIC_${provider.toUpperCase()}_CLIENT_ID) 미설정`);
  }

  const cfg = providerConfig(provider);
  const discovery: DiscoveryDocument = {
    authorizationEndpoint: cfg.authorizationEndpoint,
    tokenEndpoint: cfg.tokenEndpoint,
  };

  const request = new AuthRequest({
    clientId: cfg.clientId,
    redirectUri: cfg.redirectUri,
    responseType: ResponseType.Code,
    scopes: cfg.scopes,
    usePKCE: cfg.usePKCE, // true → expo-auth-session 이 S256 challenge/verifier 생성
    codeChallengeMethod: CodeChallengeMethod.S256,
    extraParams: cfg.extraParams,
    // state 는 미지정 시 AuthRequest 가 예측 불가능한 값으로 자동 생성(문서 §9.2)
  });

  const promptOptions: AuthRequestPromptOptions = { showInRecents: false };
  const result = await request.promptAsync(discovery, promptOptions);

  if (result.type === 'cancel' || result.type === 'dismiss') {
    throw new AuthError('cancelled', 'user cancelled authorization');
  }
  if (result.type === 'error') {
    const err = result.error as { code?: string; description?: string; message?: string } | null;
    // expo-auth-session 은 콜백 state 를 스스로 검증해 불일치면 type:'error' + code 'state_mismatch' 로 돌려준다
    // (아래 명시 비교보다 먼저 걸리는 1차 방어선 — 실제 웹 구동에서 확인). provider 오류가 아니라 보안 검증 실패로 구분한다.
    if (err?.code === 'state_mismatch' || result.errorCode === 'state_mismatch') {
      throw new AuthError('state_mismatch', 'authorization state mismatch');
    }
    const detail = err?.description || err?.message || result.params?.error;
    throw new AuthError('oauth_exchange_failed', detail || 'authorization error');
  }
  if (result.type !== 'success') {
    throw new AuthError('oauth_exchange_failed', `authorization not completed (${result.type})`);
  }

  // 문서 §2·§9.2 — state 는 프론트가 생성하고 callback 에서 반드시 비교한다.
  if (!result.params.state || result.params.state !== request.state) {
    throw new AuthError('state_mismatch', 'authorization state mismatch');
  }

  const code = result.params.code;
  if (!code) throw new AuthError('oauth_exchange_failed', 'authorization code missing in callback');

  return {
    code, // expo-auth-session 이 이미 URL decode 함(문서 §9.4)
    redirectUri: request.redirectUri,
    codeVerifier: cfg.usePKCE ? request.codeVerifier : undefined,
  };
}
