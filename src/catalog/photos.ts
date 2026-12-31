// photos.ts — 목록에 보여 줄 상품 사진의 주소. 서버가 목록과 함께 준 주소는 받을 때마다 적어 두고(kept.ts), 그래도 모르는 술만 상품마다 하나씩 묻는다.
import { useEffect, useState } from 'react';
import { Image } from 'expo-image';
import { CatalogError, getProduct } from './api';
import { answers, photoBook } from './kept';

const HOUR = 3_600_000, DAY = 24 * HOUR;
export const knownPhoto = (id: string): string | null => photoBook.get(id)?.data ?? null; // 이미 아는 사진의 주소
// 다시 묻지 않아도 되는지. 있는 사진은 좀처럼 바뀌지 않지만, 없던 사진은 새로 생길 수 있어 더 자주 묻는다
const settled = (id: string): boolean => { const had = photoBook.get(id); return !!had && had.age < (had.data ? 3 : 1) * DAY; };
// 받지 못한 사진 — 그새 주소가 바뀌었을 수 있으니 다음에 다시 묻는다
export const lostPhoto = (uri: string): void => photoBook.doubt((_, url, age) => url === uri && age > HOUR);

// 사진이 많은 화면(시음 달력, 마신 술의 목록)에서도 서버에는 셋까지만 한꺼번에 묻는다. 자리가 나면 나중에 물은 것, 곧 지금 보고 있는 화면의 사진부터
const AT_ONCE = 3, waiting: (() => void)[] = [];
let asking = 0;
async function inTurn<T>(ask: () => Promise<T>): Promise<T> {
  if (asking < AT_ONCE) asking++;
  else await new Promise<void>((go) => { waiting.push(go); });
  try { return await ask(); } finally { const next = waiting.pop(); if (next) next(); else asking--; }
}
const asked = new Map<string, Promise<string | null>>(); // 지금 묻고 있는 것
export function photoOf(id: string): Promise<string | null> {
  if (settled(id)) return Promise.resolve(knownPhoto(id));
  let p = asked.get(id);
  if (!p) {
    p = inTurn(async () => {
      if (settled(id)) return; // 차례를 기다리는 사이에 다른 목록과 함께 받았다
      try {
        const d = await getProduct(id);
        photoBook.put(id, d.imageUrl); answers.put(`p:${id}`, d); // 상세를 열면 바로 쓴다
      } catch (e) { if (e instanceof CatalogError && e.kind === 'unavailable') photoBook.put(id, null); } // 서버에 없는 술
    }).then(() => { asked.delete(id); return knownPhoto(id); });
    asked.set(id, p);
  }
  return p;
}
// 곧 볼 술의 사진까지 미리 받아 둔다
export const warmPhoto = (id: string): void => { photoOf(id).then((uri) => { if (uri) Image.prefetch(uri, 'disk'); }); };

export function usePhoto(id: string): string | null {
  const [got, setGot] = useState(() => ({ id, uri: knownPhoto(id) })), shown = got.id === id ? got.uri : knownPhoto(id);
  useEffect(() => {
    if (settled(id)) { const uri = knownPhoto(id); if (uri !== shown) setGot({ id, uri }); return; } // 그리고 나서 여기까지 오는 사이에 받았으면 그것을 보여 준다
    let live = true;
    photoOf(id).then((uri) => { if (live) setGot((had) => (had.id === id && had.uri === uri ? had : { id, uri })); });
    return () => { live = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  return shown;
}
