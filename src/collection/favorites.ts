// favorites.ts — 관심(★) 바틀 id 집합. 목록 화면(도감 시트·시음 목록·우주 선택 카드)이 ★ 를 그릴 때 쓴다.
// 로그인 계정이 바뀌면 서버 관심 목록(GET /v1/users/me/products?filter=favorite)을 다시 받고,
// 상세에서 ☆/★ 를 바꾸면 markFavorite 로 바로 반영한다. 바뀌면 'bu-favorites-updated' 를 보낸다.
import { bus } from '../lib/events';
import { canSync, listProducts } from './api';

const MAX_PAGES = 20; // 50 × 20 = 1,000개까지
let ids = new Set<string>();
let seq = 0;

export const isFavorite = (id: string): boolean => ids.has(id);

export function clearFavorites(): void {
  seq++;
  if (!ids.size) return;
  ids = new Set();
  bus.emit('bu-favorites-updated');
}

// 서버 관심 목록 전체를 다시 받는다. 실패하면 지금 값을 유지한다.
export async function loadFavorites(): Promise<void> {
  if (!canSync()) { clearFavorites(); return; }
  const mySeq = ++seq;
  const next = new Set<string>();
  let cursor: string | null = null;
  try {
    for (let i = 0; i < MAX_PAGES; i++) {
      const p = await listProducts('favorite', cursor, 50);
      p.items.forEach((it) => { if (it.isFavorite) next.add(it.product.id); });
      cursor = p.nextCursor;
      if (!cursor) break;
    }
  } catch { return; }
  if (mySeq !== seq) return; // 그새 계정이 바뀜
  ids = next;
  bus.emit('bu-favorites-updated');
}

// 상세에서 관심을 바꿨거나 서버 상태를 새로 받았을 때
export function markFavorite(id: string, on: boolean): void {
  if (ids.has(id) === on) return;
  if (on) ids.add(id); else ids.delete(id);
  bus.emit('bu-favorites-updated');
}
