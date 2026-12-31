// 영상에 보여 줄 내 취향 — 여섯 갈래(data/myTaste.ts SIDES)
import type { TastedRecord } from '../data/bottles';
import type { Likes } from '../data/db';
import { ownOf, tasteOf } from '../data/myTaste';
import type { FlavorScores } from '../reviews/axes';

// 프로필 탭의 내 취향과 같은 계산 — sides: 갈래마다 보통 술보다 두드러지는 정도. 맛을 아는 술이 셋은 있어야 취향이라고 말한다
export interface Palate { sides: number[] }
export function palateOf(records: TastedRecord[], likes: Likes = {}, rated?: ReadonlyMap<string, FlavorScores>): Palate | null {
  const own = ownOf(records, rated), mine = own.length >= 3 ? tasteOf(own, likes) : null;
  return mine && { sides: mine.sides };
}
