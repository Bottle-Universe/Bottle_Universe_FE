// auth/tempFiles.ts — 스캐너(카메라 촬영·사진 선택)가 만든 앱 임시 파일 URI 를 계정별로 영속 저장·삭제한다.
// 앱이 종료됐다 재시작되거나 다른 계정으로 전환돼도, 해당 계정 소유의 임시 파일만 정확히 정리할 수 있다.
import { Platform } from 'react-native';
import { storage } from '../data/storage';

const keyFor = (accountId: string) => `bu:temp-files:v1:${accountId || 'anon'}`;
const memory = new Map<string, Set<string>>();

const isTrackableUri = (u: string): boolean => u.startsWith('file://') || u.startsWith('blob:');

function normalizeFilePath(uri: string): string | null {
  if (!uri.startsWith('file://')) return null;
  try {
    const parsed = new URL(uri);
    if (parsed.protocol !== 'file:') return null;
    const decoded = decodeURIComponent(parsed.pathname);
    const parts: string[] = [];
    for (const seg of decoded.split('/')) {
      if (!seg || seg === '.') continue;
      if (seg === '..') return null;
      parts.push(seg);
    }
    return '/' + parts.join('/');
  } catch {
    return null;
  }
}

// 파일 URI 가 앱 캐시 디렉터리(Paths.cache.uri) 내부(또는 웹 blob:)인지 확인한다.
// 사용자 사진첩 원본 등 앱 캐시 밖 경로는 절대 삭제하지 않기 위한 안전 가드다.
export async function isAppCacheFileUri(uri: string | null | undefined): Promise<boolean> {
  if (!uri || typeof uri !== 'string') return false;
  const trimmed = uri.trim();
  if (!trimmed) return false;
  if (Platform.OS === 'web') return trimmed.startsWith('blob:');
  const filePath = normalizeFilePath(trimmed);
  if (!filePath) return false;
  try {
    const fs = await import('expo-file-system');
    const cacheUri = (fs as { Paths?: { cache?: { uri?: string } } }).Paths?.cache?.uri;
    const cacheRoot = typeof cacheUri === 'string' ? normalizeFilePath(cacheUri) : null;
    if (!cacheRoot) return false;
    return filePath.startsWith(cacheRoot + '/');
  } catch {
    return false;
  }
}

// 앱 캐시 디렉터리 내부의 임시 파일(또는 웹 blob:)만 즉시 삭제한다.
// 사진첩 원본 등 캐시 밖 파일은 건드리지 않고 false 를 반환한다.
export async function deleteAppCacheFileUri(uri: string | null | undefined): Promise<boolean> {
  if (!uri || typeof uri !== 'string') return false;
  const trimmed = uri.trim();
  if (!trimmed) return false;
  if (Platform.OS === 'web') {
    if (!trimmed.startsWith('blob:')) return false;
    try {
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(trimmed);
        return true;
      }
    } catch {
      /* noop */
    }
    return false;
  }
  if (!(await isAppCacheFileUri(trimmed))) return false;
  try {
    const fs = await import('expo-file-system');
    const FileCtor = fs.File as unknown as { new (u: string): { exists: boolean; delete: () => void } };
    const f = new FileCtor(trimmed);
    if (f.exists) f.delete();
    return true;
  } catch {
    return false;
  }
}

async function readStoredStrict(accountId: string): Promise<string[]> {
  const raw = await storage.getItem(keyFor(accountId));
  if (!raw) return [];
  const parsed = JSON.parse(raw);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((x): x is string => typeof x === 'string' && isTrackableUri(x));
}

async function readStored(accountId: string): Promise<string[]> {
  try {
    return await readStoredStrict(accountId);
  } catch {
    return [];
  }
}

export async function trackTempFileUri(accountId: string, uri: string | null | undefined): Promise<void> {
  if (!uri || typeof uri !== 'string') return;
  const trimmed = uri.trim();
  if (!trimmed || !isTrackableUri(trimmed)) return;
  const acct = accountId || 'anon';
  let set = memory.get(acct);
  if (!set) {
    set = new Set();
    memory.set(acct, set);
  }
  set.add(trimmed);
  try {
    const existing = await readStored(acct);
    const merged = [...new Set([...existing, ...set])];
    await storage.setItem(keyFor(acct), JSON.stringify(merged));
  } catch {
    /* 저장소 장애 시 메모리 목록은 유지 */
  }
}

export async function untrackTempFileUri(accountId: string, uri: string | null | undefined): Promise<void> {
  if (!uri || typeof uri !== 'string') return;
  const trimmed = uri.trim();
  if (!trimmed) return;
  const acct = accountId || 'anon';
  const set = memory.get(acct);
  if (set) {
    set.delete(trimmed);
    if (set.size === 0) memory.delete(acct);
  }
  try {
    const existing = await readStored(acct);
    const next = existing.filter((u) => u !== trimmed);
    if (next.length === 0) await storage.removeItem(keyFor(acct));
    else if (next.length !== existing.length) await storage.setItem(keyFor(acct), JSON.stringify(next));
  } catch {
    /* 저장소 장애 시 메모리 목록 갱신만 유지 */
  }
}

export async function getTrackedTempFiles(accountId: string): Promise<string[]> {
  const acct = accountId || 'anon';
  const stored = await readStored(acct);
  const mem = memory.get(acct);
  return [...new Set([...stored, ...(mem ? [...mem] : [])])];
}

export function clearTrackedTempFilesMemory(accountId?: string): void {
  if (!accountId) {
    memory.clear();
    return;
  }
  memory.delete(accountId);
}

// 특정 계정이 만든 임시 파일 목록을 저장소에서 읽어 모두 삭제한다.
// 목록 읽기에 실패하면 목록 키를 지우지 않고 오류를 그대로 돌려줘 다음 실행에서 다시 시도하게 한다.
// 삭제에 실패한 URI 만 저장소에 남겨 다음 실행에서 재시도하고, 모두 지워지면 저장소 키를 제거한다.
export async function deleteTempFilesForAccount(
  accountId: string,
  extraUris: string[] = [],
): Promise<{ failedUris: string[]; firstError: unknown }> {
  const acct = accountId || 'anon';
  let stored: string[];
  try {
    stored = await readStoredStrict(acct);
  } catch (readErr) {
    // 저장소에서 임시 파일 목록을 읽지 못했으면 목록 키를 건드리지 않고 정리 실패로 보고한다.
    const fallback = [...new Set(extraUris.filter((u): u is string => typeof u === 'string' && isTrackableUri(u.trim())).map((u) => u.trim()))];
    return { failedUris: fallback, firstError: readErr };
  }
  const mem = memory.get(acct);
  const existing = [...new Set([...stored, ...(mem ? [...mem] : [])])];
  const unique = [...new Set([...existing, ...extraUris].filter((u): u is string => typeof u === 'string' && isTrackableUri(u.trim())).map((u) => u.trim()))];

  const failedUris: string[] = [];
  let firstError: unknown = null;

  if (unique.length) {
    if (Platform.OS === 'web') {
      for (const u of unique) {
        if (u.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
          try {
            URL.revokeObjectURL(u);
          } catch (e) {
            failedUris.push(u);
            if (!firstError) firstError = e;
          }
        }
      }
    } else {
      let FileCtor: { new (uri: string): { exists: boolean; delete: () => void } } | null = null;
      try {
        const fs = await import('expo-file-system');
        FileCtor = fs.File as unknown as { new (uri: string): { exists: boolean; delete: () => void } };
      } catch (e) {
        firstError = e;
        for (const u of unique) if (u.startsWith('file://')) failedUris.push(u);
      }

      if (FileCtor) {
        for (const u of unique) {
          if (!u.startsWith('file://')) continue;
          try {
            const f = new FileCtor(u);
            if (f.exists) f.delete();
          } catch (e) {
            failedUris.push(u);
            if (!firstError) firstError = e;
          }
        }
      }
    }
  }

  try {
    if (failedUris.length === 0) {
      memory.delete(acct);
      await storage.removeItem(keyFor(acct));
    } else {
      memory.set(acct, new Set(failedUris));
      await storage.setItem(keyFor(acct), JSON.stringify(failedUris));
    }
  } catch (e) {
    if (!firstError) firstError = e;
  }

  return { failedUris, firstError };
}
