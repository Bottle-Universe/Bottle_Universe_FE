// mine.ts — 내가 쓴 리뷰. 추천과 내 취향은 같은 술이라도 점수표보다 내가 매긴 향미 점수를 먼저 보고(data/scores.ts flavorOf), 프로필 탭은 몇 개를 썼는지 보여 준다.
// 로그인 계정이 바뀌면 내 리뷰 목록(GET /v1/users/me/reviews)을 다시 받고, 상세에서 리뷰를 받거나 쓰거나 지우면 keepRating 으로 바로 반영한다.
// 바뀌면 'bu-ratings-updated' 를 보낸다. 받지 못하면(오프라인·서버 오류) 지금 값을 유지하고, 추천은 점수표만으로도 나온다. 탭을 옮길 때 다시 받는다(retryRatings).
import { bus } from '../lib/events';
import { canReview, reviewApi } from './api';
import type { Review } from './api';
import { FLAVOR_AXES } from './axes';
import type { FlavorScores } from './axes';

const PAGE = 50, MAX_PAGES = 10; // 서버 limit 최대값, 500개까지
let mine: ReadonlyMap<string, FlavorScores> = new Map(); // 바틀 id → 점수. 바뀔 때마다 새로 만든다
let wrote: ReadonlySet<string> | null = null, whole = true; // 리뷰를 쓴 바틀(목록을 아직 받지 못했으면 null) · 목록을 끝까지 받았는지
let seq = 0, missed = false, since = new Map<string, Review | null>(); // since = 목록을 받는 동안 바뀐 리뷰 — 먼저 보낸 요청의 답이 덮어쓰지 않게

export const ratings = (): ReadonlyMap<string, FlavorScores> => mine;
export const reviewCount = (): number | null => wrote && wrote.size;
export const wroteReview = (id: string): boolean | null => wrote && (wrote.has(id) || (whole ? false : null)); // 이 바틀에 리뷰를 썼는지. 아직 모르면 null
// 글 리뷰는 분석이 끝나야 점수가 생긴다
const scoresOf = (r: Review | null): FlavorScores | null => (r && FLAVOR_AXES.some((a) => r.scores[a] !== null) ? r.scores : null);

function put(scores: Map<string, FlavorScores>, ids: Set<string>, id: string, r: Review | null) {
  const s = scoresOf(r);
  if (s) scores.set(id, s); else scores.delete(id);
  if (r) ids.add(id); else ids.delete(id);
}

export function clearRatings(): void {
  seq++; missed = false; since = new Map();
  if (!mine.size && !wrote) return;
  mine = new Map(); wrote = null;
  bus.emit('bu-ratings-updated');
}

export async function loadRatings(): Promise<void> {
  if (!canReview()) { clearRatings(); return; }
  const mySeq = ++seq, next = new Map<string, FlavorScores>(), ids = new Set<string>(), changed = (since = new Map());
  missed = false;
  let cursor: string | null = null;
  try {
    for (let i = 0; i < MAX_PAGES; i++) {
      const p = await reviewApi.listMine(cursor, PAGE);
      p.items.forEach((r) => put(next, ids, r.productId, r));
      cursor = p.nextCursor;
      if (!cursor) break;
    }
  } catch { if (mySeq === seq) missed = true; return; }
  if (mySeq !== seq) return; // 그새 계정이 바뀜
  changed.forEach((r, id) => put(next, ids, id, r));
  whole = !cursor;
  if (wrote && !wrote.size && !mine.size && !ids.size) return; // 전에도 지금도 쓴 리뷰가 없다
  mine = next; wrote = ids;
  bus.emit('bu-ratings-updated');
}

export const retryRatings = (): void => { if (missed) void loadRatings(); };

// 상세에서 리뷰를 새로 받았거나 쓰거나 지웠을 때(없으면 null)
export function keepRating(id: string, review: Review | null): void {
  const scores = scoresOf(review), had = mine.get(id);
  since.set(id, review);
  if (!had === !scores && FLAVOR_AXES.every((a) => had?.[a] === scores?.[a]) && (!wrote || wrote.has(id) === !!review)) return;
  const next = new Map(mine), ids = new Set(wrote);
  put(next, ids, id, review);
  mine = next;
  if (wrote) wrote = ids;
  bus.emit('bu-ratings-updated');
}
