// reviews/api.ts — 사용자 리뷰 API 클라이언트.
// 정책: 사용자 1명은 상품 1개에 대표 리뷰 1개(짧은 리뷰 | 긴 리뷰 중 택1). 집계(항목별 평균)는 백엔드 담당.
//
// 백엔드 계약 (Bottle_Universe_BE main 0f06719, docs/reviews-flavor-api.md):
//   GET    /v1/products/{product_id}/reviews/me                 → 200 Review | 404 review_not_found | 404 product_not_found
//   POST   /v1/products/{product_id}/reviews                    → 201 Review | 409 review_already_exists | 404 product_not_found
//   PUT    /v1/products/{product_id}/reviews/me                 → 200 Review | 404 review_not_found   (방식 변경 가능, 기존 점수 교체)
//          body: { type: 'short', scores: {axis: 0~10 | null} } | { type: 'long', body: string(10~5000자) }
//   DELETE /v1/products/{product_id}/reviews/me                 → 204 | 404 review_not_found
//   POST   /v1/products/{product_id}/reviews/me/analysis/retry  → 202 Review | 409 analysis_not_retryable
//   오류 본문: { error: { code, message } }. 인증·토큰 갱신·user_unavailable 은 auth.authorizedFetch 가 처리.
import { AUTH_API_URL } from '../auth/config';
import { PUBLIC_REVIEWS_ENABLED } from '../auth/features';
import { tr } from '../i18n';
import { AuthError, authorizedFetch, getSession } from '../auth';
import { answers } from '../catalog/kept';
import { isSyncableId } from '../collection/api';
import { toNames } from '../data/names';
import type { Names } from '../data/names';
import { getAiConsentScope, hasAiConsent, hasAiConsentForSession } from '../legal/aiConsent';
import { normalizeScores } from './axes';
import type { FlavorScores } from './axes';

export type ReviewType = 'short' | 'long';
// 백엔드 분석 상태. 짧은 리뷰는 not_required, 긴 리뷰는 pending → processing → succeeded | no_flavor | failed
export type AnalysisStatus = 'not_required' | 'pending' | 'processing' | 'succeeded' | 'no_flavor' | 'failed';

// 긴 리뷰 본문 길이 — 백엔드 REVIEW_BODY_MIN/MAX_LENGTH (앞뒤 공백 제거 후)
export const LONG_MIN = 10;
export const LONG_MAX = 5000;

export interface Review {
  id: string;
  productId: string;
  type: ReviewType;
  scores: FlavorScores; // short=사용자 입력, long=분석 성공 시 추출값(그 외 전부 null)
  body: string | null; // long 전용
  analysis: { status: AnalysisStatus; attempts: number; errorCode: string | null };
  updatedAt: number | null;
  createdAt?: number | null;
  author?: string | null; // 작성자 닉네임(목록 응답)
  product?: { id: string; name: string; names: Names; category: string; isActive: boolean } | null; // 내 리뷰 목록 응답
}

export interface ReviewPage { items: Review[]; nextCursor: string | null }

export type ReviewInput = { type: 'short'; scores: FlavorScores } | { type: 'long'; body: string };

export type ReviewErrorCode =
  | 'login_required' // 세션 없음/만료/사용 불가 계정
  | 'product_unavailable' // 404 product_not_found — 없거나 비활성 상품
  | 'validation_error' // 400/422 입력 검증 실패
  | 'not_retryable' // 409 analysis_not_retryable — failed 상태의 긴 리뷰만 재시도 가능
  | 'ai_consent_required' // 외부 AI 데이터 전송 미동의(글 리뷰 등록/재분석 차단)
  | 'rate_limited' // 429
  | 'network_error'
  | 'server_error';

export class ReviewError extends Error {
  code: ReviewErrorCode;
  status: number | null;
  serverCode: string | null; // 백엔드 error.code 원문(분기·디버그용, 화면에 노출하지 않음)
  constructor(code: ReviewErrorCode, message?: string, status: number | null = null, serverCode: string | null = null) {
    super(message || code);
    this.name = 'ReviewError';
    this.code = code;
    this.status = status;
    this.serverCode = serverCode;
  }
}

export const reviewErrorMessage = (e: unknown): string => {
  const code = e instanceof ReviewError ? e.code : null;
  switch (code) {
    case 'login_required': return tr('Please sign in to write a review.', '리뷰를 쓰려면 로그인해 주세요.');
    case 'product_unavailable': return tr('Reviews are not available for this bottle yet.', '이 바틀은 아직 리뷰를 쓸 수 없어요.');
    // 서버 message 는 화면에 노출하지 않는다 — 프론트 상수만 사용(OAuth 명세 v1.0 §7·§10)
    case 'validation_error': return tr('Please check your review and try again.', '리뷰 내용을 확인하고 다시 시도해 주세요.');
    case 'not_retryable': return tr('This review can’t be re-analyzed right now.', '지금은 이 리뷰를 다시 분석할 수 없어요.');
    case 'ai_consent_required': return tr('External AI data sharing consent is required for written review analysis.', '글 리뷰 AI 향미 분석을 사용하려면 외부 AI 데이터 전송 동의가 필요해요.');
    case 'rate_limited': return tr('Too many requests — please try again in a moment.', '요청이 너무 많아요 — 잠시 후 다시 시도해 주세요.');
    case 'network_error': return tr('Could not reach the server. Check your connection.', '서버에 연결하지 못했어요. 네트워크를 확인해 주세요.');
    default: return tr('Something went wrong. Please try again.', '문제가 생겼어요. 다시 시도해 주세요.');
  }
};

// 로그인(백엔드 세션) 상태 — 게스트(로컬 데모) 계정은 세션이 없어 리뷰 불가
export const canReview = (): boolean => !!getSession();

const TIMEOUT_MS = 15000;

const ANALYSIS_STATUSES: AnalysisStatus[] = ['not_required', 'pending', 'processing', 'succeeded', 'no_flavor', 'failed'];

interface RawReview {
  id: string | number; product_id?: string | number; type: ReviewType;
  scores?: Record<string, unknown> | null; body?: string | null;
  analysis?: { status?: string; attempts?: number; error_code?: string | null } | null;
  updated_at?: string | null;
  created_at?: string | null;
  author?: { nickname?: string | null } | null;
  product?: { id?: string | number; name?: string; name_ko?: string | null; name_en?: string | null; category?: string; is_active?: boolean } | null;
}

function toReview(r: RawReview, productId: string): Review {
  const raw = r.analysis?.status as AnalysisStatus | undefined;
  const status: AnalysisStatus = raw && ANALYSIS_STATUSES.includes(raw) ? raw : r.type === 'long' ? 'pending' : 'not_required';
  const t = r.updated_at ? Date.parse(r.updated_at) : NaN;
  const c = r.created_at ? Date.parse(r.created_at) : NaN;
  const extra: Partial<Review> = {};
  if (r.created_at !== undefined) extra.createdAt = isFinite(c) ? c : null;
  if (r.author !== undefined) extra.author = r.author?.nickname ?? null;
  if (r.product !== undefined) {
    extra.product = r.product && r.product.id != null
      ? { id: String(r.product.id), name: String(r.product.name ?? ''), names: toNames(r.product), category: String(r.product.category ?? ''), isActive: r.product.is_active !== false }
      : null;
  }
  return {
    ...extra,
    id: String(r.id),
    productId: r.product_id != null ? String(r.product_id) : productId,
    type: r.type === 'long' ? 'long' : 'short',
    scores: normalizeScores(r.scores),
    body: r.body ?? null,
    analysis: { status, attempts: typeof r.analysis?.attempts === 'number' ? r.analysis.attempts : 0, errorCode: r.analysis?.error_code ?? null },
    updatedAt: isFinite(t) ? t : null,
  };
}

// 오류 본문의 error.code(v0.2) — 구버전 detail.code 도 받는다
function errCode(data: unknown): string | null {
  const d = data as { error?: { code?: unknown }; detail?: { code?: unknown } } | null;
  const c = d?.error?.code ?? d?.detail?.code;
  return typeof c === 'string' ? c : null;
}

interface Resp { status: number; data: unknown; code: string | null }

// 인증 요청 — 토큰 첨부·401 invalid_access_token 1회 갱신·403 user_unavailable 세션 종료는
// auth.authorizedFetch 가 v0.2 §6 규칙대로 처리한다. 여기선 응답만 돌려준다(상태 판정은 호출자).
async function send(
  method: string,
  path: string,
  body?: unknown,
  opts?: { beforeSend?: () => void },
): Promise<Resp> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await authorizedFetch(
      AUTH_API_URL + path,
      {
        method,
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: ctrl.signal,
      },
      { beforeSend: opts?.beforeSend },
    );
  } catch (e) {
    if (e instanceof ReviewError) throw e;
    // 세션 없음·갱신 실패(invalid_refresh_token 등) → 로그인 필요. 그 외 fetch 실패 → 네트워크 오류
    if (e instanceof AuthError) throw new ReviewError(e.code === 'network_error' ? 'network_error' : 'login_required', e.message, e.status, e.code);
    throw new ReviewError('network_error', (e as Error)?.message);
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text().catch(() => '');
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  return { status: res.status, data, code: errCode(data) };
}

// 2xx 가 아닌 응답 → ReviewError. 서버 message 는 담지 않는다(화면 비노출).
function fail(r: Resp): never {
  const { status, code } = r;
  if (status === 401 || status === 403) throw new ReviewError('login_required', undefined, status, code);
  if (code === 'product_not_found') throw new ReviewError('product_unavailable', undefined, status, code);
  if (code === 'analysis_not_retryable') throw new ReviewError('not_retryable', undefined, status, code);
  if (status === 400 || status === 422) throw new ReviewError('validation_error', undefined, status, code);
  if (status === 429) throw new ReviewError('rate_limited', undefined, status, code);
  throw new ReviewError('server_error', undefined, status, code);
}

const ok = (r: Resp) => r.status >= 200 && r.status < 300;
const reviewsPath = (productId: string) => `/v1/products/${encodeURIComponent(productId)}/reviews`;
const mePath = (productId: string) => `${reviewsPath(productId)}/me`;

const toPayload = (input: ReviewInput) =>
  input.type === 'short' ? { type: 'short', scores: input.scores } : { type: 'long', body: input.body.trim() };

// 내 리뷰는 그 술의 향미 평균에 들어간다 — 적어 둔 평균은 다음에 볼 때 다시 받는다
const stale = (productId: string) => answers.doubt((key) => key === `f:${productId}`);

export const reviewApi = {
  // 내 대표 리뷰 — 작성 전이면 null. 로컬 전용(user:*) 또는 서버에 없는 상품이면 product_unavailable.
  async getMine(productId: string): Promise<Review | null> {
    if (!isSyncableId(productId)) throw new ReviewError('product_unavailable', undefined, 404, 'product_not_found');
    const r = await send('GET', mePath(productId));
    if (ok(r)) return toReview(r.data as RawReview, productId);
    if (r.status === 404 && r.code === 'review_not_found') return null;
    fail(r);
  },

  // 작성(POST) / 수정(PUT). exists 는 화면이 알고 있는 "내 리뷰 있음" 상태.
  // 화면 상태가 서버와 어긋난 경우(다른 기기에서 작성·삭제)도 한 번만 반대 메서드로 다시 보내 복구한다.
  // 긴 리뷰(long)는 초기 전송·토큰 갱신 후 재전송·POST↔PUT 재전송 직전마다 외부 AI 동의를 다시 확인한다.
  async save(productId: string, input: ReviewInput, exists: boolean): Promise<Review> {
    if (!isSyncableId(productId)) throw new ReviewError('product_unavailable', undefined, 404, 'product_not_found');
    const payload = toPayload(input);
    const scope = getAiConsentScope();
    const sendOpts = input.type === 'long'
      ? {
          beforeSend: () => {
            const activeUid = getSession()?.user.id ?? null;
            if (!activeUid || !hasAiConsent(scope) || !hasAiConsentForSession(activeUid)) {
              throw new ReviewError('ai_consent_required');
            }
          },
        }
      : undefined;
    let r = exists
      ? await send('PUT', mePath(productId), payload, sendOpts)
      : await send('POST', reviewsPath(productId), payload, sendOpts);
    if (!exists && r.status === 409 && r.code === 'review_already_exists') r = await send('PUT', mePath(productId), payload, sendOpts);
    else if (exists && r.status === 404 && r.code === 'review_not_found') r = await send('POST', reviewsPath(productId), payload, sendOpts);
    if (ok(r)) { stale(productId); return toReview(r.data as RawReview, productId); }
    fail(r);
  },

  // 삭제 — 이미 없으면(review_not_found) 성공으로 본다. 로컬 전용(user:*)은 요청을 보내지 않는다.
  async remove(productId: string): Promise<void> {
    if (!isSyncableId(productId)) throw new ReviewError('product_unavailable', undefined, 404, 'product_not_found');
    const r = await send('DELETE', mePath(productId));
    if (ok(r) || (r.status === 404 && r.code === 'review_not_found')) { stale(productId); return; }
    fail(r);
  },

  // 분석 실패(failed)한 긴 리뷰 재분석 요청 — 202, 다시 대기열에 들어간 리뷰를 돌려준다. 전송 직전 AI 동의를 재확인한다.
  async retryAnalysis(productId: string): Promise<Review> {
    if (!isSyncableId(productId)) throw new ReviewError('product_unavailable', undefined, 404, 'product_not_found');
    const scope = getAiConsentScope();
    const r = await send('POST', `${mePath(productId)}/analysis/retry`, undefined, {
      beforeSend: () => {
        const activeUid = getSession()?.user.id ?? null;
        if (!activeUid || !hasAiConsent(scope) || !hasAiConsentForSession(activeUid)) {
          throw new ReviewError('ai_consent_required');
        }
      },
    });
    if (ok(r)) return toReview(r.data as RawReview, productId);
    fail(r);
  },

  // 상품의 리뷰 목록(모든 사용자) — PUBLIC_REVIEWS_ENABLED 가 꺼져 있거나 로컬 전용(user:*)이면 API 요청을 보내지 않는다.
  async listForProduct(productId: string, cursor: string | null = null, limit = 10): Promise<ReviewPage> {
    if (!PUBLIC_REVIEWS_ENABLED) {
      return { items: [], nextCursor: null };
    }
    if (!isSyncableId(productId)) {
      throw new ReviewError('product_unavailable', undefined, 404, 'product_not_found');
    }
    const r = await sendOptional(`${reviewsPath(productId)}?limit=${limit}` + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''));
    if (ok(r)) return toPage(r.data, productId);
    fail(r);
  },

  // 내가 쓴 리뷰 전체 — GET /v1/users/me/reviews?limit&cursor (로그인 필요)
  async listMine(cursor: string | null = null, limit = 20): Promise<ReviewPage> {
    const r = await send('GET', '/v1/users/me/reviews' + `?limit=${limit}` + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''));
    if (ok(r)) return toPage(r.data, '');
    fail(r);
  },
};

function toPage(data: unknown, productId: string): ReviewPage {
  const d = data as { items?: RawReview[]; next_cursor?: string | null } | null;
  return {
    items: (d?.items || []).filter((x) => x && x.id != null).map((x) => toReview(x, productId)),
    nextCursor: d?.next_cursor || null,
  };
}

// 로그인 선택 요청 — 세션이 있으면 토큰을 붙이고(authorizedFetch), 없으면 그냥 보낸다
async function sendOptional(path: string): Promise<Resp> {
  if (getSession()) return send('GET', path);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(AUTH_API_URL + path, { method: 'GET', signal: ctrl.signal });
  } catch (e) {
    throw new ReviewError('network_error', (e as Error)?.message);
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text().catch(() => '');
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  return { status: res.status, data, code: errCode(data) };
}
