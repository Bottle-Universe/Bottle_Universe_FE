// photos.ts — 목록에 보여 줄 상품 사진. 주소가 상품 상세에만 있어 하나씩 물어보고, 앱을 켜 둔 동안 기억해 둔다.
import { useEffect, useState } from 'react';
import { Image } from 'react-native';
import { getProduct } from './api';

// 사진까지 받아 둔 뒤에 주소를 넘겨, 그 전에는 빈 흰 칸 대신 병 그림이 보이게 한다.
const photos = new Map<string, Promise<string | null>>();
const ready = new Map<string, string | null>(); // 받아 둔 주소 — 다시 볼 때 병 그림이 스치지 않게
export const knownPhoto = (id: string): string | null => ready.get(id) ?? null; // 이미 받아 둔 사진의 주소
// 사진이 많은 화면(시음 달력, 도감의 줄)에서도 서버에는 셋까지만 한꺼번에 묻는다. 자리가 나면 나중에 물은 것, 곧 지금 보고 있는 화면의 사진부터
const AT_ONCE = 3, waiting: (() => void)[] = [];
let asking = 0;
async function inTurn<T>(ask: () => Promise<T>): Promise<T> {
  if (asking < AT_ONCE) asking++;
  else await new Promise<void>((go) => { waiting.push(go); });
  try { return await ask(); } finally { const next = waiting.pop(); if (next) next(); else asking--; }
}
export function photoOf(id: string): Promise<string | null> {
  let p = photos.get(id);
  if (!p) {
    p = inTurn(() => getProduct(id)).then(async (d) => {
      if (d.imageUrl) await Image.prefetch(d.imageUrl).catch(() => {});
      ready.set(id, d.imageUrl);
      return d.imageUrl;
    }).catch(() => { photos.delete(id); return null; });
    photos.set(id, p);
  }
  return p;
}
// given 은 목록과 함께 받아 이미 아는 주소 — 있으면 따로 물어보지 않는다
export function usePhoto(id: string, given?: string | null): string | null {
  const [uri, setUri] = useState(knownPhoto(id));
  useEffect(() => {
    if (given) return;
    let live = true;
    photoOf(id).then((u) => { if (live) setUri(u); });
    return () => { live = false; };
  }, [id, given]);
  return given || uri;
}
