// auth/storage.ts — refresh/access 토큰의 안전 저장소.
// 네이티브: expo-secure-store (Android Keystore / iOS Keychain) — 문서 §9.6.
// 웹: SecureStore 미지원 → AsyncStorage 로 폴백(로컬 개발/미리보기 용).
// access + refresh + user 를 하나의 JSON 값으로 저장 → 회전 시 부분 저장이 불가능(원자적, 문서 §7).
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { StoredSession } from './types';

const KEY = 'bu.auth.session.v1';
const SIGNUP_KEY = 'bu.auth.signup.v1';
const KEYCHAIN_SERVICE = 'bottle-universe-auth';

async function rawGet(key = KEY): Promise<string | null> {
  if (Platform.OS === 'web') return AsyncStorage.getItem(key);
  const SecureStore = await import('expo-secure-store');
  return SecureStore.getItemAsync(key, { keychainService: KEYCHAIN_SERVICE });
}
async function rawSet(value: string, key = KEY): Promise<void> {
  if (Platform.OS === 'web') return AsyncStorage.setItem(key, value);
  const SecureStore = await import('expo-secure-store');
  return SecureStore.setItemAsync(key, value, { keychainService: KEYCHAIN_SERVICE });
}
async function rawDelete(key = KEY): Promise<void> {
  if (Platform.OS === 'web') return AsyncStorage.removeItem(key);
  const SecureStore = await import('expo-secure-store');
  return SecureStore.deleteItemAsync(key, { keychainService: KEYCHAIN_SERVICE });
}

export async function loadStoredSession(): Promise<StoredSession | null> {
  try {
    const raw = await rawGet();
    if (!raw) return null;
    const s = JSON.parse(raw) as StoredSession;
    if (!s || !s.accessToken || !s.refreshToken || !s.user) return null;
    return s;
  } catch {
    return null;
  }
}

export async function saveStoredSession(s: StoredSession): Promise<void> {
  await rawSet(JSON.stringify(s));
}

export async function clearStoredSession(): Promise<void> {
  try {
    await rawDelete();
  } catch {
    /* noop */
  }
}

// 탈퇴 정리용 엄격 삭제 — SecureStore/AsyncStorage 삭제 실패를 호출자에게 전파해 다음 실행에서 재시도하게 한다.
export async function clearStoredSessionStrict(): Promise<void> {
  await rawDelete();
}

// 닉네임을 정하는 동안의 가입 토큰 — 그 사이 앱이 꺼져도 로그인부터 다시 하지 않고 이름 화면에서 이어 가게 잠깐 보관한다.
// 서버에서 10분 동안 한 번만 쓸 수 있는 값이라(invalid_or_expired_signup_token) 그보다 조금 일찍 버린다.
const SIGNUP_MS = 9 * 60_000;
const PROVIDERS = ['google', 'kakao', 'apple'] as const;
export interface PendingSignup { provider: (typeof PROVIDERS)[number]; token: string }

export async function savePendingSignup({ provider, token }: PendingSignup): Promise<void> {
  try { await rawSet(JSON.stringify({ provider, token, at: Date.now() }), SIGNUP_KEY); } catch { /* 보관하지 못하면 다음에는 로그인부터 */ }
}
export async function clearPendingSignup(): Promise<void> {
  try { await rawDelete(SIGNUP_KEY); } catch {
    // 지우지 못하면 빈 값으로 덮는다 — 취소한 가입이 다음 실행에서 되살아나지 않게. 지우기는 그때 다시 한다(loadPendingSignup)
    try { await rawSet('{}', SIGNUP_KEY); } catch { /* 이것도 안 되면 시간이 지난 뒤에 버려진다 */ }
  }
}
export async function loadPendingSignup(): Promise<PendingSignup | null> {
  try {
    const raw = await rawGet(SIGNUP_KEY);
    if (!raw) return null;
    const { provider, token, at } = JSON.parse(raw), age = Date.now() - at;
    if (PROVIDERS.includes(provider) && typeof token === 'string' && token && age >= 0 && age < SIGNUP_MS) return { provider, token };
  } catch { /* 깨진 값은 버린다 */ }
  await clearPendingSignup();
  return null;
}
