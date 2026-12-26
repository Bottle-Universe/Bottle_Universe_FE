// photos.ts — 목록에 보여 줄 상품 사진. 주소가 상품 상세에만 있어 하나씩 물어보고, 앱을 켜 둔 동안 기억해 둔다.
import { useEffect, useState } from 'react';
import { Image } from 'react-native';
import { getProduct } from './api';

// 사진까지 받아 둔 뒤에 주소를 넘겨, 그 전에는 빈 흰 칸 대신 병 그림이 보이게 한다.
const photos = new Map<string, Promise<string | null>>();
const ready = new Map<string, string | null>(); // 받아 둔 주소 — 다시 볼 때 병 그림이 스치지 않게
export function photoOf(id: string): Promise<string | null> {
  let p = photos.get(id);
  if (!p) {
    p = getProduct(id).then(async (d) => {
      if (d.imageUrl) await Image.prefetch(d.imageUrl).catch(() => {});
      ready.set(id, d.imageUrl);
      return d.imageUrl;
    }).catch(() => { photos.delete(id); return null; });
    photos.set(id, p);
  }
  return p;
}
export function usePhoto(id: string): string | null {
  const [uri, setUri] = useState<string | null>(ready.get(id) ?? null);
  useEffect(() => {
    let live = true;
    photoOf(id).then((u) => { if (live) setUri(u); });
    return () => { live = false; };
  }, [id]);
  return uri;
}
