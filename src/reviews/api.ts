// reviews/api.ts — 사용자 리뷰 API 클라이언트.
// 정책: 사용자 1명은 상품 1개에 대표 리뷰 1개(짧은 리뷰 | 긴 리뷰 중 택1). 집계(항목별 평균)는 백엔드 담당.
//
// 백엔드 계약(프론트 제안안 — 백엔드 확정 시 이 파일만 맞추면 UI 불변):
//   GET    /v1/products/{product_id}/reviews/me            → 200 Review | 404 (작성 전)
//   PUT    /v1/products/{product_id}/reviews/me            → 200 Review  (작성·수정 겸용 upsert, 방식 변경 시 기존 점수 교체)
//          body: { type: 'short', scores: {axis: 0~10 | null} } | { type: 'long', body: string }
//   DELETE /v1/products/{product_id}/reviews/me            → 204         (집계에서 제외)
//   POST   /v1/products/{product_id}/reviews/me/analysis   → 200 Review  (긴 리뷰 분석 실패 시 재시도)
//   인증: Authorization: Bearer <BU access token>. 401 invalid_access_token → 1회 갱신 후 재시도.
//   오류 본문: 인증 API 와 같은 { error: { code, message } } 봉투를 가정.
import { AUTH_API_URL } from '../auth/config';
import { AuthError, authorizedFetch, getSession } from '../auth';
import { FlavorScores, normalizeScores } from './axes';

export type ReviewType = 'short' | 'long';
// 긴 리뷰 분석 상태 — 본문 저장 → pending → processing → done | failed
export type AnalysisStatus = 'pending' | 'processing' | 'done' | 'failed';

export interface Review {
  id: string;
  productId: string;
  type: ReviewType;
  scores: FlavorScores; // short=사용자 입력, long=LLM 분석 결과(분석 전엔 전부 null)
  body: string | null; // long 전용
  bodyVersion: number; // 본문 수정마다 증가 — 늦게 도착한 이전 버전 분석 결과 판별용
  analysis: { status: AnalysisStatus; error?: string | null } | null; // short 는 null
  updatedAt: number | null;
}

export type ReviewInput = { type: 'short'; scores: FlavorScores } | { type: 'long'; body: string };

export type ReviewErrorCode =
  | 'login_required' // 세션 없음/만료
  | 'product_unavailable' // 정상 등록되지 않은 상품 (404/422 product)
  | 'validation_error' // 입력 검증 실패 (항목 0개, 본문 길이 등)
  | 'rate_limited' // 429
  | 'network_error'
  | 'server_error';

export class ReviewError extends Error {
  code: ReviewErrorCode;
  status: number | null;
  constructor(code: ReviewErrorCode, message?: string, status: number | null = null) {
    super(message || code);
    this.name = 'ReviewError';
    this.code = code;
    this.status = status;
  }
}

export const reviewErrorMessage = (e: unknown): string => {
  const code = e instanceof ReviewError ? e.code : null;
  switch (code) {
    case 'login_required': return 'Please sign in to write a review.';
    case 'product_unavailable': return 'Reviews are not available for this bottle yet.';
    case 'validation_error': return (e as ReviewError).message && (e as ReviewError).message !== code
      ? (e as ReviewError).message : 'Please check your review and try again.';
    case 'rate_limited': return 'Too many requests — please try again in a moment.';
    case 'network_error': return 'Could not reach the server. Check your connection.';
    default: return 'Something went wrong. Please try again.';
  }
};

// 로그인(백엔드 세션) 상태 — 게스트(로컬 데모) 계정은 세션이 없어 리뷰 불가
export const canReview = (): boolean => !!getSession();

const TIMEOUT_MS = 15000;

interface RawReview {
  id: string | number; product_id?: string | number; type: ReviewType;
  scores?: Record<string, unknown> | null; body?: string | null; body_version?: number | null;
  analysis?: { status?: string; error?: string | null } | null; analysis_status?: string | null;
  updated_at?: string | null;
}

function toReview(r: RawReview, productId: string): Review {
  const st = (r.analysis?.status ?? r.analysis_status ?? null) as AnalysisStatus | null;
  const t = r.updated_at ? Date.parse(r.updated_at) : NaN;
  return {
    id: String(r.id),
    productId: r.product_id != null ? String(r.product_id) : productId,
    type: r.type === 'long' ? 'long' : 'short',
    scores: normalizeScores(r.scores),
    body: r.body ?? null,
    bodyVersion: typeof r.body_version === 'number' ? r.body_version : 0,
    analysis: r.type === 'long' ? { status: st || 'pending', error: r.analysis?.error ?? null } : null,
    updatedAt: isFinite(t) ? t : null,
  };
}

// 오류 본문의 message — { detail: { message } } | { detail: string } | { error: { message } }
function errMessage(data: unknown): string | undefined {
  if (!data || typeof data !== 'object') return undefined;
  const d = data as { detail?: unknown; error?: { message?: unknown } };
  if (typeof d.detail === 'string') return d.detail;
  if (d.detail && typeof d.detail === 'object' && !Array.isArray(d.detail)) {
    const m = (d.detail as { message?: unknown }).message;
    if (typeof m === 'string') return m;
  }
  if (d.error && typeof d.error.message === 'string') return d.error.message;
  return undefined;
}

// 인증 요청 — 토큰 첨부·401 invalid_access_token 1회 갱신·403 user_unavailable 세션 종료는
// auth.authorizedFetch 가 v0.2 §6 규칙대로 처리한다. 여기선 응답을 ReviewError 로만 바꾼다.
async function authed(method: string, path: string, body?: unknown, allow404 = false): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await authorizedFetch(AUTH_API_URL + path, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
  } catch (e) {
    // 세션 없음·갱신 실패(invalid_refresh_token 등) → 로그인 필요. 그 외 fetch 실패 → 네트워크 오류
    if (e instanceof AuthError) throw new ReviewError(e.code === 'network_error' ? 'network_error' : 'login_required', e.message, e.status);
    throw new ReviewError('network_error', (e as Error)?.message);
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text().catch(() => '');
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  const r = { status: res.status, data };
  if (r.status >= 200 && r.status < 300) return r.data;
  if (r.status === 404 && allow404) return null;
  const msg = errMessage(r.data);
  if (r.status === 401 || r.status === 403) throw new ReviewError('login_required', msg, r.status);
  if (r.status === 404) throw new ReviewError('product_unavailable', msg, r.status);
  if (r.status === 400 || r.status === 422) throw new ReviewError('validation_error', msg, r.status);
  if (r.status === 429) throw new ReviewError('rate_limited', msg, r.status);
  throw new ReviewError('server_error', msg, r.status);
}

const mePath = (productId: string) => `/v1/products/${encodeURIComponent(productId)}/reviews/me`;

export const reviewApi = {
  // 내 대표 리뷰 — 없으면 null
  async getMine(productId: string): Promise<Review | null> {
    const data = (await authed('GET', mePath(productId), undefined, true)) as RawReview | null;
    return data ? toReview(data, productId) : null;
  },
  // 작성·수정 겸용 — 방식(short↔long) 변경 시 서버가 기존 점수를 새 점수로 교체
  async save(productId: string, input: ReviewInput): Promise<Review> {
    const payload = input.type === 'short'
      ? { type: 'short', scores: input.scores }
      : { type: 'long', body: input.body };
    const data = (await authed('PUT', mePath(productId), payload)) as RawReview;
    return toReview(data, productId);
  },
  async remove(productId: string): Promise<void> {
    await authed('DELETE', mePath(productId), undefined, true);
  },
  // 긴 리뷰 분석 재시도 (본문은 유지)
  async retryAnalysis(productId: string): Promise<Review> {
    const data = (await authed('POST', mePath(productId) + '/analysis')) as RawReview;
    return toReview(data, productId);
  },
};
