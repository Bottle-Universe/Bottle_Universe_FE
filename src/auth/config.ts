// auth/config.ts — 소셜 로그인 설정.
// 값은 EXPO_PUBLIC_* 환경변수로 주입한다(= 클라이언트 번들에 인라인되는 공개 값. client id/redirect 만).
// client secret 은 백엔드(Bottle_Universe_BE)만 보유하며, 프론트는 authorization code flow 의
// "앞단"(브라우저에서 code 받기)만 담당한다. 문서 §2·§9 참고.
import { Platform } from 'react-native';
import { makeRedirectUri } from 'expo-auth-session';

export type Provider = 'google' | 'kakao';

// Expo Babel 플러그인은 리터럴 `process.env.EXPO_PUBLIC_*` 참조만 치환한다.
// 동적 키 접근(process.env[key])은 인라인되지 않으므로 각 변수를 그대로 나열한다.
const RAW = {
  AUTH_API_URL: process.env.EXPO_PUBLIC_AUTH_API_URL,
  API_URL: process.env.EXPO_PUBLIC_API_URL,
  AUTH_LINK_HOST: process.env.EXPO_PUBLIC_AUTH_LINK_HOST,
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
// 공백·쉼표 어느 쪽으로 적어도 같은 목록으로 읽는다(Google 은 공백, Kakao 는 쉼표 구분이 provider 규격).
const words = (v: string | undefined, fallback: string): string[] =>
  (clean(v) ?? fallback).split(/[\s,]+/).filter(Boolean);

// 인증 API base URL — 전용 변수 우선, 없으면 스캔 백엔드와 동일 주소 재사용, 그마저 없으면 로컬.
export const AUTH_API_URL = (clean(RAW.AUTH_API_URL) || clean(RAW.API_URL) || 'http://localhost:8000').replace(/\/+$/, '');

// 문서 §3 — 운영 환경은 HTTPS 만 허용. 개발 빌드(__DEV__)와 Node 테스트(__DEV__ 없음)는 로컬 http 를 허용한다.
// 호출 시점에 판정한다(__DEV__ 는 런타임 전역).
export const isReleaseBuild = (): boolean => typeof __DEV__ !== 'undefined' && __DEV__ === false;
export const isInsecureAuthApi = (url: string = AUTH_API_URL): boolean => isReleaseBuild() && !/^https:\/\//i.test(url);

// Android App Link 도메인 — 백엔드 확정 구조: https://auth.<서비스도메인>/oauth/<provider>/callback (도메인은 미정).
// 이 호스트에 /.well-known/assetlinks.json 이 배포돼야 하고, 같은 값으로 app.config.js 가 intentFilters 를 주입한다.
// "https://" 나 끝 슬래시를 붙여 넣어도 호스트만 남긴다.
export const AUTH_LINK_HOST: string | undefined = clean(RAW.AUTH_LINK_HOST)
  ?.replace(/^https?:\/\//, '')
  .replace(/\/+$/, '');

// provider authorization 요청에 쓰는 redirect_uri. 이 문자열은 Google Console · Kakao Developers ·
// authorization 요청 · 백엔드 POST 의 redirect_uri 에 "바이트 단위로 동일"해야 한다(백엔드 확정 사항).
// 우선순위: ① EXPO_PUBLIC_{GOOGLE,KAKAO}_REDIRECT_URI(명시값) ② App Link / Universal Link(Android·iOS + AUTH_LINK_HOST 설정 시)
//           ③ 앱 스킴 기본값 — 개발 환경 전용. 운영(release) 네이티브 빌드에서는 커스텀 스킴으로 폴백하지 않는다.
// 웹은 팝업 origin 이 달라 https 인증 도메인으로 돌아올 수 없어 makeRedirectUri 로 현재 origin 을 사용한다.
const isNativePlatform = (): boolean => Platform.OS === 'android' || Platform.OS === 'ios';

const defaultRedirect = (provider: Provider): string => {
  if (isNativePlatform()) {
    if (AUTH_LINK_HOST) return `https://${AUTH_LINK_HOST}/oauth/${provider}/callback`;
    // 운영 네이티브 빌드에서 AUTH_LINK_HOST 미설정 시 커스텀 스킴으로 조용히 내려가지 않는다.
    if (isReleaseBuild()) return '';
  }
  return makeRedirectUri({ scheme: 'bottleuniverse', path: `oauth/${provider}/callback` });
};

// 운영 네이티브 빌드에서는 HTTPS redirect, Associated Domains(AUTH_LINK_HOST), 공급자별 정확한 callback 경로, PKCE 가 모두 일치해야 한다.
export function isValidOAuthRedirect(provider: Provider, redirectUri: string, usePKCE: boolean): boolean {
  if (!isReleaseBuild() || !isNativePlatform()) return !!redirectUri;
  if (!AUTH_LINK_HOST || !usePKCE || !redirectUri) return false;
  try {
    const u = new URL(redirectUri);
    return (
      u.protocol === 'https:' &&
      u.host.toLowerCase() === AUTH_LINK_HOST.toLowerCase() &&
      u.pathname === `/oauth/${provider}/callback`
    );
  } catch {
    return false;
  }
}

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
  const release = isReleaseBuild();
  if (provider === 'google') {
    return {
      // 백엔드가 code 교환에 쓰는 "Web application" OAuth client 의 ID 와 동일해야 한다(문서 §10).
      clientId: clean(RAW.GOOGLE_CLIENT_ID) ?? '',
      redirectUri: clean(RAW.GOOGLE_REDIRECT_URI) ?? defaultRedirect('google'),
      scopes: words(RAW.GOOGLE_SCOPES, 'openid email profile'),
      // 운영 빌드에서는 PKCE 를 항상 강제한다.
      usePKCE: release ? true : clean(RAW.GOOGLE_USE_PKCE) !== 'false', // 기본 on(S256)
      authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenEndpoint: 'https://oauth2.googleapis.com/token',
      extraParams: { prompt: 'select_account' },
    };
  }
  // Kakao 는 scope 를 "쉼표"로 구분한다(백엔드 v0.2 §3.2, 예: profile_nickname,account_email).
  // expo-auth-session 은 scopes 배열을 공백으로 join 하고 extraParams.scope 를 덮어쓰므로,
  // Kakao 는 scopes 를 비우고 extraParams.scope 에 쉼표로 직접 넣는다.
  // 동의 항목 정책 미정 → 기본은 비움(콘솔에 설정된 기본 동의창).
  const kakaoScopes = words(RAW.KAKAO_SCOPES, '');
  return {
    // Kakao REST API 키(KAKAO_CLIENT_ID 와 동일). Native App Key 아님(문서 §11).
    clientId: clean(RAW.KAKAO_CLIENT_ID) ?? '',
    redirectUri: clean(RAW.KAKAO_REDIRECT_URI) ?? defaultRedirect('kakao'),
    scopes: [],
    usePKCE: release ? true : clean(RAW.KAKAO_USE_PKCE) !== 'false',
    authorizationEndpoint: 'https://kauth.kakao.com/oauth/authorize',
    tokenEndpoint: 'https://kauth.kakao.com/oauth/token',
    extraParams: kakaoScopes.length ? { scope: kakaoScopes.join(',') } : undefined,
  };
}

export const isProviderConfigured = (provider: Provider): boolean => {
  const cfg = providerConfig(provider);
  return !!cfg.clientId && isValidOAuthRedirect(provider, cfg.redirectUri, cfg.usePKCE);
};
