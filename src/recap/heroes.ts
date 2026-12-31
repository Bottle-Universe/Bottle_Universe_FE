// 내 우주의 주인공 — 영상에서 앞세울 술. 사용자가 고르지 않으면 좋아요한 술을 최근에 기록한 차례로, 모자라면 나머지 최근의 술로 채운다.
import type { TastedRecord } from '../data/bottles';
import type { Likes } from '../data/db';

export const HEROES = 5; // 이름과 사진을 한 화면에서 크게 보여 줄 수 있는 만큼

// 고르기 좋은 차례 — 좋아요한 술 먼저, 그 안에서는 최근 것부터
export const ranked = (records: TastedRecord[], likes: Likes = {}): TastedRecord[] => records.map((r, i) => ({ r, i, loved: Number(!!likes[r.id]) })).sort((a, b) => b.loved - a.loved || (b.r.at ?? 0) - (a.r.at ?? 0) || b.i - a.i).map(({ r }) => r);
export const heroesOf = (records: TastedRecord[], likes?: Likes): string[] => ranked(records, likes).slice(0, HEROES).map((r) => r.id);
