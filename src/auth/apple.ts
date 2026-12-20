// auth/apple.ts — iOS Sign in with Apple (App Store 가이드라인 4.8).
// Apple 에는 SHA-256 해시된 nonce 를 넘기고, 백엔드 POST /v1/auth/oauth/apple 에는 원문 nonce 를 전송한다.
// Apple 은 fullName 을 "최초 로그인" 1회에만 반환하므로 공백 제거 후 최대 100자로 정리해 전달한다.
import { Platform } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { AuthError } from './errors';

export interface AppleAuthResult {
  identityToken: string;
  authorizationCode: string;
  nonce: string; // unhashed 원문 — 백엔드가 SHA-256 hex 로 해시해 ID Token 의 nonce 클레임과 대조
  fullName?: string; // 최초 로그인 시에만 존재
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

function formatFullName(n: AppleAuthentication.AppleAuthenticationFullName | null | undefined): string | undefined {
  if (!n) return undefined;
  const parts = [n.givenName, n.middleName, n.familyName]
    .map((s) => (typeof s === 'string' ? s.trim() : ''))
    .filter(Boolean);
  const joined = parts.join(' ').trim();
  return joined ? joined.slice(0, 100) : undefined;
}

export async function authorizeApple(): Promise<AppleAuthResult> {
  if (Platform.OS !== 'ios') {
    throw new AuthError('config_missing', 'Sign in with Apple is only available on iOS');
  }

  const rawNonce = bytesToHex(Crypto.getRandomBytes(32));
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);

  let cred: AppleAuthentication.AppleAuthenticationCredential;
  try {
    cred = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashedNonce,
    });
  } catch (e) {
    const code = (e as { code?: unknown } | null)?.code;
    if (code === 'ERR_REQUEST_CANCELED' || code === 'ERR_CANCELED') {
      throw new AuthError('cancelled', 'user cancelled apple sign in');
    }
    throw new AuthError('oauth_exchange_failed', (e as Error)?.message || 'apple sign in failed');
  }

  if (!cred.identityToken || !cred.authorizationCode) {
    throw new AuthError('oauth_exchange_failed', 'apple credential missing identityToken or authorizationCode');
  }

  return {
    identityToken: cred.identityToken,
    authorizationCode: cred.authorizationCode,
    nonce: rawNonce,
    fullName: formatFullName(cred.fullName),
  };
}
