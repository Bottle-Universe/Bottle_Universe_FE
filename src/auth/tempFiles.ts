// auth/tempFiles.ts — 스캐너(카메라 촬영·사진 선택)가 만든 앱 임시 파일 URI 추적 및 삭제.
// 회원 탈퇴 시 앱이 만든 임시 이미지 파일이 기기 캐시에 남지 않도록 정리한다.
import { Platform } from 'react-native';

const tracked = new Set<string>();

export function trackTempFileUri(uri: string | null | undefined): void {
  if (!uri || typeof uri !== 'string') return;
  const trimmed = uri.trim();
  if (!trimmed) return;
  if (trimmed.startsWith('file://') || trimmed.startsWith('blob:')) {
    tracked.add(trimmed);
  }
}

export function getTrackedTempFiles(): string[] {
  return [...tracked];
}

export function clearTrackedTempFiles(uris?: string[]): void {
  if (!uris) {
    tracked.clear();
    return;
  }
  for (const u of uris) tracked.delete(u);
}

// 앱이 만든 임시 파일(file:// 또는 web blob:)을 삭제한다.
// 이미 없는 파일은 성공으로 처리하고, 삭제에 실패한 URI 목록을 돌려줘 다음 실행에서 재시도할 수 있게 한다.
export async function deleteTempFiles(uris: string[]): Promise<{ failedUris: string[]; firstError: unknown }> {
  const unique = [...new Set(uris.filter((u): u is string => typeof u === 'string' && u.trim().length > 0))];
  if (!unique.length) return { failedUris: [], firstError: null };

  const failedUris: string[] = [];
  let firstError: unknown = null;

  if (Platform.OS === 'web') {
    for (const u of unique) {
      if (u.startsWith('blob:') && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        try {
          URL.revokeObjectURL(u);
          tracked.delete(u);
        } catch (e) {
          failedUris.push(u);
          if (!firstError) firstError = e;
        }
      } else {
        tracked.delete(u);
      }
    }
    return { failedUris, firstError };
  }

  let FileCtor: { new (uri: string): { exists: boolean; delete: () => void } } | null = null;
  try {
    const fs = await import('expo-file-system');
    FileCtor = fs.File as unknown as { new (uri: string): { exists: boolean; delete: () => void } };
  } catch (e) {
    return { failedUris: unique.filter((u) => u.startsWith('file://')), firstError: e };
  }

  for (const u of unique) {
    if (!u.startsWith('file://')) {
      tracked.delete(u);
      continue;
    }
    try {
      const f = new FileCtor(u);
      if (f.exists) f.delete();
      tracked.delete(u);
    } catch (e) {
      failedUris.push(u);
      if (!firstError) firstError = e;
    }
  }

  return { failedUris, firstError };
}
