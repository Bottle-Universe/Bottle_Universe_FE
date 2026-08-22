// storage.ts — 키·값 저장 추상화. 지금은 AsyncStorage(로컬), 나중에 백엔드로 교체 가능.
// db.ts는 이 인터페이스에만 의존하므로, 구현체만 갈아끼우면 클라우드 동기화로 확장됨.
import AsyncStorage from '@react-native-async-storage/async-storage';

export interface KVStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

const asyncStorageBackend: KVStore = {
  getItem: (k) => AsyncStorage.getItem(k),
  setItem: (k, v) => AsyncStorage.setItem(k, v),
  removeItem: (k) => AsyncStorage.removeItem(k),
};

// 교체 지점 — 예: setBackend(supabaseBackend) 로 클라우드 전환
let backend: KVStore = asyncStorageBackend;
export function setBackend(b: KVStore) { backend = b; }
export const storage: KVStore = {
  getItem: (k) => backend.getItem(k),
  setItem: (k, v) => backend.setItem(k, v),
  removeItem: (k) => backend.removeItem(k),
};
