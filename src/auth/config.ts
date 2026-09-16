// auth/config.ts — 소셜 로그인 설정.
// 값은 EXPO_PUBLIC_* 환경변수로 주입한다(= 클라이언트 번들에 인라인되는 공개 값. client id/redirect 만).
// client secret 은 백엔드(Bottle_Universe_BE)만 보유하며, 프론트는 authorization code flow 의
// "앞단"(브라우저에서 code 받기)만 담당한다. 문서 §2·§9 참고.
import { makeRedirectUri } from 'expo-auth-session';

export type Provider = 'google' | 'kakao';

// Expo Babel 플러그인은 리터럴 `process.env.EXPO_PUBLIC_*` 참조만 치환한다.
// 동적 키 접근(process.env[key])은 인라인되지 않으므로 각 변수를 그대로 나열한다.
const RAW = {
  AUTH_API_URL: process.env.EXPO_PUBLIC_AUTH_API_URL,
  API_URL: process.env.EXPO_PUBLIC_API_URL,
  GOOGLE_CLIENT_ID: process.env.EXPO_PUBLIC_GOOGLE_CLIENT_ID,
  GOOGLE_REDIRECT_URI: process.env.EXPO_PUBLIC_GOOGLE_REDIRECT_URI,
  GOOGLE_SCOPES: process.env.EXPO_PUBLIC_GOOGLE_SCOPES,
  GOOGLE_USE_PKCE: process.env.EXPO_PUBLIC_GOOGLE_USE_PKCE,
  KAKAO_CLIENT_ID: process.env.EXPO_PUBLIC_KAKAO_CLIENT_ID,
  KAKAO_REDIRECT_URI: process.env.EXPO_PUBLIC_KAKAO_REDIRECT_URI,
  KAKAO_SCOPES: process.env.EXPO_PUBLIC_KAKAO_SCOPES,
  KAKAO_USE_PKCE: process.env.EXPO_PUBLIC_KAKAO_USE_PKCE,
} as const;

const clean = (v?: string): string | undefined => (v && v.trim() ? v.trim() : undefined);
const words = (v: string | undefined, fallback: string): string[] =>
  (clean(v) ?? fallback).split(/\s+/).filter(Boolean);

// 인증 API base URL — 전용 변수 우선, 없으면 스캔 백엔드와 동일 주소 재사용, 그마저 없으면 로컬.
export const AUTH_API_URL = (clean(RAW.AUTH_API_URL) || clean(RAW.API_URL) || 'http://localhost:8000').replace(/\/+$/, '');

// provider authorization 요청에 쓰는 redirect_uri.
// 운영 callback URI 확정 전까지는 앱 스킴 기반 기본값으로 로컬 개발한다(문서 §13 미정 항목).
// 확정되면 EXPO_PUBLIC_{GOOGLE,KAKAO}_REDIRECT_URI 에 provider 콘솔 등록값과 "완전히 동일한" 문자열을 넣는다.
const defaultRedirect = (provider: Provider): string =>
  makeRedirectUri({ scheme: 'bottleuniverse', path: `oauth/${provider}/callback` });

export interface ProviderConfig {
  clientId: string;
  redirectUri: string;
  scopes: string[];
  usePKCE: boolean;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  extraParams?: Record<string, string>;
}

export function providerConfig(provider: Provider): ProviderConfig {
  if (provider === 'google') {
    return {
      // 백엔드가 code 교환에 쓰는 "Web application" OAuth client 의 ID 와 동일해야 한다(문서 §10).
      clientId: clean(RAW.GOOGLE_CLIENT_ID) ?? '',
      redirectUri: clean(RAW.GOOGLE_REDIRECT_URI) ?? defaultRedirect('google'),
      scopes: words(RAW.GOOGLE_SCOPES, 'openid email profile'),
      usePKCE: clean(RAW.GOOGLE_USE_PKCE) !== 'false', // 기본 on(S256)
      authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenEndpoint: 'https://oauth2.googleapis.com/token',
      extraParams: { prompt: 'select_account' },
    };
  }
  return {
    // Kakao REST API 키(KAKAO_CLIENT_ID 와 동일). Native App Key 아님(문서 §11).
    clientId: clean(RAW.KAKAO_CLIENT_ID) ?? '',
    redirectUri: clean(RAW.KAKAO_REDIRECT_URI) ?? defaultRedirect('kakao'),
    // Kakao 동의 항목 정책 미정 → 기본은 비움(앱 기본 동의창). 필요 시 'account_email profile_nickname' 지정.
    scopes: words(RAW.KAKAO_SCOPES, ''),
    usePKCE: clean(RAW.KAKAO_USE_PKCE) !== 'false',
    authorizationEndpoint: 'https://kauth.kakao.com/oauth/authorize',
    tokenEndpoint: 'https://kauth.kakao.com/oauth/token',
  };
}

export const isProviderConfigured = (provider: Provider): boolean => !!providerConfig(provider).clientId;
