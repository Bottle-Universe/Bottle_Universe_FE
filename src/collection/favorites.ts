// favorites.ts — 관심(★) 바틀 id 집합. 관심은 아직 마시지 않은 술에만 보인다. 마신 술에는 좋아요가 그 자리를 대신한다(data/db.ts).
// 마셨다고 서버의 관심을 지우지는 않는다 — 시음을 취소하면 관심으로 돌아온다. 그래서 여기에는 마신 술도 섞여 있고, 그리는 쪽에서 거른다.
// 로그인 계정이 바뀌면 서버 관심 목록(GET /v1/users/me/products?filter=favorite)을 다시 받고,
// 상세에서 ☆/★ 를 바꾸면 markFavorite 로 바로 반영한다. 바뀌면 'bu-favorites-updated' 를 보낸다.
// 받지 못했으면(오프라인·서버 오류) 기억해 두었다가 탭을 옮길 때 다시 받는다(retryFavorites).
import { BU } from '../data/bottles';
import { bus } from '../lib/events';
import { canSync, listProducts } from './api';

const MAX_PAGES = 20; // 50 × 20 = 1,000개까지
let ids = new Set<string>(), known = false; // known 은 이 계정의 목록을 다 받아 보았는지
let seq = 0, missed = false, since = new Map<string, boolean>(); // since = 목록을 받는 동안 바꾼 관심 — 먼저 보낸 요청의 답이 되돌리지 않게

export const isFavorite = (id: string): boolean => ids.has(id);
export const wantedIds = (): ReadonlySet<string> => new Set([...ids].filter((id) => !BU.drunk.has(id))); // 관심에 담았고 아직 마시지 않은 술
export const wantedCount = (): number | null => (known ? wantedIds().size : null); // 아직 모르면 null

export function clearFavorites(): void {
  seq++; missed = false; since = new Map();
  if (!ids.size && !known) return;
  ids = new Set(); known = false;
  bus.emit('bu-favorites-updated');
}

// 서버 관심 목록 전체를 다시 받는다. 실패하면 지금 값을 유지한다.
export async function loadFavorites(): Promise<void> {
  if (!canSync()) { clearFavorites(); return; }
  const mySeq = ++seq, changed = (since = new Map());
  missed = false;
  const next = new Set<string>();
  let cursor: string | null = null;
  try {
    for (let i = 0; i < MAX_PAGES; i++) {
      const p = await listProducts('favorite', cursor, 50);
      p.items.forEach((it) => { if (it.isFavorite) next.add(it.product.id); });
      cursor = p.nextCursor;
      if (!cursor) break;
    }
  } catch { if (mySeq === seq) missed = true; return; }
  if (mySeq !== seq) return; // 그새 계정이 바뀜
  changed.forEach((on, id) => { if (on) next.add(id); else next.delete(id); });
  ids = next; known = true;
  bus.emit('bu-favorites-updated');
}
export const retryFavorites = (): void => { if (missed) void loadFavorites(); };

// 상세에서 관심을 바꿨거나 서버 상태를 새로 받았을 때
export function markFavorite(id: string, on: boolean): void {
  since.set(id, on);
  if (ids.has(id) === on) return;
  if (on) ids.add(id); else ids.delete(id);
  bus.emit('bu-favorites-updated');
}
