// auth/storage.ts — refresh/access 토큰의 안전 저장소.
// 네이티브: expo-secure-store (Android Keystore / iOS Keychain) — 문서 §9.6.
// 웹: SecureStore 미지원 → AsyncStorage 로 폴백(로컬 개발/미리보기 용).
// access + refresh + user 를 하나의 JSON 값으로 저장 → 회전 시 부분 저장이 불가능(원자적, 문서 §7).
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { StoredSession } from './types';

const KEY = 'bu.auth.session.v1';
const KEYCHAIN_SERVICE = 'bottle-universe-auth';

async function rawGet(): Promise<string | null> {
  if (Platform.OS === 'web') return AsyncStorage.getItem(KEY);
  const SecureStore = await import('expo-secure-store');
  return SecureStore.getItemAsync(KEY, { keychainService: KEYCHAIN_SERVICE });
}
async function rawSet(value: string): Promise<void> {
  if (Platform.OS === 'web') return AsyncStorage.setItem(KEY, value);
  const SecureStore = await import('expo-secure-store');
  return SecureStore.setItemAsync(KEY, value, { keychainService: KEYCHAIN_SERVICE });
}
async function rawDelete(): Promise<void> {
  if (Platform.OS === 'web') return AsyncStorage.removeItem(KEY);
  const SecureStore = await import('expo-secure-store');
  return SecureStore.deleteItemAsync(KEY, { keychainService: KEYCHAIN_SERVICE });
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
