// kept.ts — 서버에서 한 번 받은 상품의 답(사진 주소, 상품 정보·향미·비슷한 술)을 기기에 적어 둔다. 앱을 다시 켜도 기다리지 않고 바로 보여 주고, 오래된 것만 뒤에서 다시 받는다.
// 누구에게나 같은 답만 둔다. 계정에 딸린 것(시음 기록, 좋아요, 리뷰)은 여기에 적지 않는다.
import { storage } from '../data/storage';
import { whenIdle } from '../lib/idle';

const SAVE_AFTER = 1000; // 목록 하나에 수십 개씩 들어 있어, 모아서 한 번에 쓴다

export interface Kept<T> {
  load: () => Promise<void>;
  get: (id: string) => { data: T; age: number } | null; // age 는 받은 지 얼마나 됐는지(ms)
  put: (id: string, data: T) => void;
  // 이 답은 다시 물어야 한다. 그때까지는 있는 것을 보여 준다
  doubt: (match: (id: string, data: T, age: number) => boolean) => void;
  clear: () => Promise<void>;
}

// 많아지면 먼저 받은 것부터 버린다. key 는 담는 답의 모양이 바뀌면 함께 바꾼다
export function keep<T>(key: string, max: number): Kept<T> {
  const rows = new Map<string, [data: T, at: number]>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  const add = (id: string, data: T, at: number) => {
    rows.delete(id); rows.set(id, [data, at]);
    if (rows.size > max) rows.delete(rows.keys().next().value!);
  };
  const save = () => {
    timer ??= setTimeout(() => {
      timer = null;
      whenIdle(() => { storage.setItem(key, JSON.stringify([...rows].map(([id, [data, at]]) => [id, data, at]))).catch(() => {}); });
    }, SAVE_AFTER);
  };
  return {
    async load() {
      try {
        const saved = JSON.parse((await storage.getItem(key)) ?? '[]') as [string, T, number][], since = [...rows]; // 읽는 동안 받은 답이 더 새것이다
        rows.clear();
        for (const [id, data, at] of saved) add(id, data, at);
        for (const [id, [data, at]] of since) add(id, data, at);
      } catch { /* 못 읽으면 다시 받으면 된다 */ }
    },
    get: (id) => { const row = rows.get(id); return row ? { data: row[0], age: Math.abs(Date.now() - row[1]) } : null; }, // 기기의 시계를 되돌려도 언젠가는 다시 받게
    put: (id, data) => { add(id, data, Date.now()); save(); },
    doubt: (match) => { rows.forEach((row, id) => { if (match(id, row[0], Date.now() - row[1])) row[1] = 0; }); },
    async clear() {
      if (timer) clearTimeout(timer);
      timer = null; rows.clear();
      await storage.removeItem(key);
    },
  };
}

export const photoBook = keep<string | null>('bu:photos', 2000); // 상품 번호 → 사진 주소. 사진이 없는 술은 null
export const answers = keep<unknown>('bu:answers', 240); // 상품마다 셋(useAnswer.ts)
// 서버가 상품과 함께 준 사진 주소를 적는다. 사진 칸이 아예 없는 답이면 모르는 채로 둔다
export const notePhoto = (id: string, url: unknown): void => { if (url !== undefined) photoBook.put(id, (typeof url === 'string' && url) || null); };
export const loadKept = (): Promise<unknown> => Promise.all([photoBook.load(), answers.load()]);
export async function clearKept(): Promise<void> { await photoBook.clear(); await answers.clear(); }
