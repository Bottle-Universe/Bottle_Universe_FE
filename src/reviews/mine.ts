// mine.ts — 내가 리뷰에 매긴 향미 점수. 추천은 같은 술이라도 점수표보다 이 점수를 먼저 본다(data/scores.ts flavorOf).
// 로그인 계정이 바뀌면 내 리뷰 목록(GET /v1/users/me/reviews)을 다시 받고, 상세에서 리뷰를 받거나 쓰거나 지우면 keepRating 으로 바로 반영한다.
// 바뀌면 'bu-ratings-updated' 를 보낸다. 받지 못하면(오프라인·서버 오류) 지금 값을 유지하고, 추천은 점수표만으로도 나온다. 탭을 옮길 때 다시 받는다(retryRatings).
import { bus } from '../lib/events';
import { canReview, reviewApi } from './api';
import type { Review } from './api';
import { FLAVOR_AXES } from './axes';
import type { FlavorScores } from './axes';

const PAGE = 50, MAX_PAGES = 10; // 서버 limit 최대값, 500개까지
let mine: ReadonlyMap<string, FlavorScores> = new Map(); // 바틀 id → 점수. 바뀔 때마다 새로 만든다
let seq = 0, missed = false, since = new Map<string, FlavorScores | null>(); // since = 목록을 받는 동안 바뀐 리뷰 — 먼저 보낸 요청의 답이 덮어쓰지 않게

export const ratings = (): ReadonlyMap<string, FlavorScores> => mine;
// 글 리뷰는 분석이 끝나야 점수가 생긴다
const scoresOf = (r: Review | null): FlavorScores | null => (r && FLAVOR_AXES.some((a) => r.scores[a] !== null) ? r.scores : null);

function put(next: Map<string, FlavorScores>, id: string, scores: FlavorScores | null) {
  if (scores) next.set(id, scores); else next.delete(id);
}

export function clearRatings(): void {
  seq++; missed = false;
  if (!mine.size) return;
  mine = new Map();
  bus.emit('bu-ratings-updated');
}

export async function loadRatings(): Promise<void> {
  if (!canReview()) { clearRatings(); return; }
  const mySeq = ++seq, next = new Map<string, FlavorScores>(), changed = (since = new Map());
  missed = false;
  let cursor: string | null = null;
  try {
    for (let i = 0; i < MAX_PAGES; i++) {
      const p = await reviewApi.listMine(cursor, PAGE);
      p.items.forEach((r) => put(next, r.productId, scoresOf(r)));
      cursor = p.nextCursor;
      if (!cursor) break;
    }
  } catch { if (mySeq === seq) missed = true; return; }
  if (mySeq !== seq) return; // 그새 계정이 바뀜
  changed.forEach((scores, id) => put(next, id, scores));
  if (!next.size && !mine.size) return;
  mine = next;
  bus.emit('bu-ratings-updated');
}

export const retryRatings = (): void => { if (missed) void loadRatings(); };

// 상세에서 리뷰를 새로 받았거나 쓰거나 지웠을 때(없으면 null)
export function keepRating(id: string, review: Review | null): void {
  const scores = scoresOf(review), had = mine.get(id);
  since.set(id, scores);
  if (!had === !scores && FLAVOR_AXES.every((a) => had?.[a] === scores?.[a])) return;
  const next = new Map(mine);
  put(next, id, scores);
  mine = next;
  bus.emit('bu-ratings-updated');
}
