// catalog/api.ts — 상품·향미·추천·취향 리포트·도감 API 클라이언트 (api.bottleuniverse.app v0.2.0 openapi).
//
//   GET /v1/products/{id}                       상품 상세(+로그인 시 me)          — 로그인 선택
//   GET /v1/products/{id}/flavor                15축 평균·리뷰 수                 — 로그인 선택
//   GET /v1/products/{id}/recommendations       향미가 비슷한 상품(개인화 아님)   — 로그인 선택
//   GET /v1/users/me/taste-report               마셔 본 기록 기반 취향 리포트     — 로그인 필요
//   GET /v1/dogam/countries                     국가별 상품 수(+로그인 시 마셔 본 수)
//   GET /v1/dogam/countries/{iso}/products      국가별 상품 목록(lang=ko|en 이름순, category·q·tasted_only·cursor)
//
// 서버의 한국어 문구(label·reason_text·summary_text·level)는 화면에 그대로 쓰지 않는다 — 영어 UI 는 축 key 로
// reviews/axes.ts 의 영어 이름을 쓰고, 수준은 LEVEL_EN 으로 바꾼다. 서버 message 도 화면에 노출하지 않는다.
import { AUTH_API_URL } from '../auth/config';
import { getLang, tr } from '../i18n';
import type { Lang } from '../i18n';
import { toNames } from '../data/names';
import type { Names } from '../data/names';
import { AuthError, authorizedFetch, getSession } from '../auth';
import { isSyncableId } from '../collection/api';
import { FLAVOR_AXES } from '../reviews/axes';
import type { FlavorAxis } from '../reviews/axes';

export type CatalogErrorCode = 'login_required' | 'not_found' | 'unavailable' | 'rate_limited' | 'network_error' | 'server_error';
export class CatalogError extends Error {
  kind: CatalogErrorCode;
  status: number;
  code: string | null;
  constructor(kind: CatalogErrorCode, status: number, code: string | null) {
    super(kind);
    this.name = 'CatalogError';
    this.kind = kind;
    this.status = status;
    this.code = code;
  }
}

// ── 타입 ──
// name = 라벨 원래 이름(비교·저장용), names = 화면 표시용(한국어·영어 이름 포함)
export interface ProductRef { id: string; name: string; names: Names; brand: string; category: string; country: string; region: string; abv: number | null; imageUrl: string | null }
export interface ProductDetail extends ProductRef {
  nameOrig: string | null; variety: string; style: string; vintage: number | null; abvEstimated: boolean;
  origin: { country: string; iso: string | null; nameEn: string; region: string };
  description: string; attributes: Record<string, unknown>; source: string; isActive: boolean;
  me: { isFavorite: boolean; tastedAt: number | null; hasReview: boolean } | null;
}
export interface FlavorAxisStat { axis: FlavorAxis; average: number | null; count: number }
export interface ProductFlavor {
  axes: FlavorAxisStat[]; reviewCount: number; userReviewCount: number; aiCount: number;
  minUserReviews: number; insufficient: boolean; includesAi: boolean;
}
export type Level = 'low' | 'medium' | 'high';
export interface RecoReason { axis: FlavorAxis; base: number | null; candidate: number | null; baseLevel: Level | null; candidateLevel: Level | null }
export interface Recommendation {
  product: ProductRef; similarity: number; commonAxes: number; userReviewCount: number; aiCount: number;
  insufficient: boolean; includesAi: boolean; crossCategory: boolean; reasons: RecoReason[];
}
export interface Recommendations { status: string; insufficient: boolean; knownAxes: number; items: Recommendation[] }
export interface TasteAxis { axis: FlavorAxis; average: number | null; position: number | null; level: Level | null; productCount: number }
export interface TasteReport {
  tastedCount: number; flavorProductCount: number; enoughData: boolean;
  axes: TasteAxis[]; topAxes: TasteAxis[]; earlierTop: FlavorAxis[]; recentTop: FlavorAxis[];
  categories: { value: string; count: number }[]; countries: { iso: string | null; name: string; count: number }[];
  averageAbv: number | null; recent: { product: ProductRef; tastedAt: number | null }[];
}
export interface DogamCountry { iso: string; code: string; nameEn: string; total: number; categories: Record<string, number>; tasted: number | null }
export interface DogamCountries { countryCount: number; productTotal: number; tastedCountryCount: number | null; countries: DogamCountry[] }
export interface DogamItem { product: ProductRef; isFavorite: boolean | null; tastedAt: number | null }
export interface DogamPage { country: DogamCountry | null; items: DogamItem[]; nextCursor: string | null }

// ── HTTP ──
const TIMEOUT_MS = 15000;
interface Resp { status: number; code: string | null; data: unknown }

// auth=true 면 로그인 필요, false 면 세션이 있을 때만 토큰을 붙인다. 그 세션이 끊기거나 바뀌었으면 토큰 없이 다시 받는다
async function get(path: string, auth: boolean): Promise<Resp> {
  const ctrl = new AbortController(), init: RequestInit = { method: 'GET', signal: ctrl.signal };
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const open = () => fetch(AUTH_API_URL + path, init), signed = () => authorizedFetch(AUTH_API_URL + path, init);
  try {
    const res = auth ? await signed() : getSession()
      ? await signed().catch((e) => { if (e instanceof AuthError && e.code !== 'network_error') return open(); throw e; })
      : await open();
    const text = await res.text().catch(() => '');
    let data: unknown = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    const c = (data as { error?: { code?: unknown } } | null)?.error?.code;
    return { status: res.status, code: typeof c === 'string' ? c : null, data };
  } catch (e) {
    if (e instanceof AuthError && e.code !== 'network_error') return { status: 401, code: e.code, data: null };
    return { status: 0, code: 'network_error', data: null };
  } finally {
    clearTimeout(timer);
  }
}
function fail(r: Resp): never {
  const k: CatalogErrorCode =
    r.status === 401 || r.status === 403 ? 'login_required'
    : r.code === 'product_not_found' ? 'unavailable'
    : r.status === 404 ? 'not_found'
    : r.status === 429 ? 'rate_limited'
    : r.status === 0 ? 'network_error'
    : 'server_error';
  throw new CatalogError(k, r.status, r.code);
}
const ok = (r: Resp) => r.status >= 200 && r.status < 300;

// ── 변환 ──
type O = Record<string, unknown>;
const str = (v: unknown) => (v == null ? '' : String(v));
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : null);
const ts = (v: unknown) => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return isFinite(t) ? t : null; };
const isAxis = (a: unknown): a is FlavorAxis => (FLAVOR_AXES as readonly string[]).includes(a as string);
const LEVEL: Record<string, Level> = { 낮음: 'low', 보통: 'medium', 높음: 'high', low: 'low', medium: 'medium', high: 'high' };
const level = (v: unknown): Level | null => (typeof v === 'string' && LEVEL[v]) || null;
// 현재 언어의 수준 이름(이름은 예전 그대로)
export const LEVEL_EN: Record<Level, string> = {
  get low() { return tr('Low', '낮음'); }, get medium() { return tr('Medium', '보통'); }, get high() { return tr('High', '높음'); },
};

function toRef(p: unknown): ProductRef | null {
  const o = p as O | null;
  if (!o || o.id == null) return null;
  return { id: str(o.id), name: str(o.name), names: toNames(o), brand: str(o.brand), category: str(o.category), country: str(o.country), region: str(o.region), abv: num(o.abv), imageUrl: typeof o.image_url === 'string' && o.image_url ? o.image_url : null };
}
function toCountry(c: unknown): DogamCountry | null {
  const o = c as O | null;
  if (!o || o.iso == null) return null;
  const cats: Record<string, number> = {};
  for (const [k, v] of Object.entries((o.categories as O) || {})) if (typeof v === 'number') cats[k] = v;
  return { iso: str(o.iso), code: str(o.code), nameEn: str(o.name_en), total: Number(o.total) || 0, categories: cats, tasted: num(o.tasted) };
}
const counts = (a: unknown) => (Array.isArray(a) ? a : []).map((x) => ({ value: str((x as O).value), count: Number((x as O).count) || 0 })).filter((x) => x.value);
function toTasteAxis(a: unknown): TasteAxis | null {
  const o = a as O;
  if (!o || !isAxis(o.axis)) return null;
  return { axis: o.axis, average: num(o.average), position: num(o.position), level: level(o.level), productCount: Number(o.product_count) || 0 };
}
const axisList = (a: unknown) => (Array.isArray(a) ? a : []).map((x) => (typeof x === 'string' ? x : (x as O)?.axis)).filter(isAxis);

// ── API ──
export async function getProduct(id: string): Promise<ProductDetail> {
  if (!isSyncableId(id)) throw new CatalogError('unavailable', 404, 'product_not_found');
  const r = await get(`/v1/products/${encodeURIComponent(id)}`, false);
  if (!ok(r)) fail(r);
  const o = r.data as O;
  const og = (o.origin || {}) as O;
  const me = o.me as O | null;
  return {
    ...(toRef(o) as ProductRef),
    country: str(og.country), region: str(og.region),
    nameOrig: typeof o.name_orig === 'string' ? o.name_orig : null, variety: str(o.variety), style: str(o.style),
    vintage: num(o.vintage), abvEstimated: o.abv_estimated === true,
    origin: { country: str(og.country), iso: og.iso != null ? str(og.iso) : null, nameEn: str(og.name_en), region: str(og.region) },
    description: str(o.description), attributes: (o.attributes as Record<string, unknown>) || {}, source: str(o.source), isActive: o.is_active !== false,
    me: me ? { isFavorite: me.is_favorite === true, tastedAt: ts(me.tasted_at), hasReview: me.has_review === true } : null,
  };
}

export async function getFlavor(id: string): Promise<ProductFlavor> {
  if (!isSyncableId(id)) throw new CatalogError('unavailable', 404, 'product_not_found');
  const r = await get(`/v1/products/${encodeURIComponent(id)}/flavor`, false);
  if (!ok(r)) fail(r);
  const o = r.data as O;
  const axes = (Array.isArray(o.axes) ? o.axes : [])
    .filter((a) => isAxis((a as O)?.axis))
    .map((a) => ({ axis: (a as O).axis as FlavorAxis, average: num((a as O).average), count: Number((a as O).count) || 0 }));
  return {
    axes, reviewCount: Number(o.review_count) || 0, userReviewCount: Number(o.user_review_count) || 0, aiCount: Number(o.ai_evaluation_count) || 0,
    minUserReviews: Number(o.min_user_reviews) || 0, insufficient: o.insufficient_reviews === true, includesAi: o.includes_ai === true,
  };
}

export async function getRecommendations(id: string, limit = 5): Promise<Recommendations> {
  if (!isSyncableId(id)) throw new CatalogError('unavailable', 404, 'product_not_found');
  const r = await get(`/v1/products/${encodeURIComponent(id)}/recommendations?limit=${limit}`, false);
  if (!ok(r)) fail(r);
  const o = r.data as O;
  const base = (o.base || {}) as O;
  const items: Recommendation[] = [];
  for (const it of Array.isArray(o.items) ? (o.items as O[]) : []) {
    const product = toRef(it.product);
    if (!product) continue;
    items.push({
      product, similarity: num(it.similarity) ?? 0, commonAxes: Number(it.common_axes) || 0,
      userReviewCount: Number(it.user_review_count) || 0, aiCount: Number(it.ai_evaluation_count) || 0,
      insufficient: it.insufficient_reviews === true, includesAi: it.includes_ai === true, crossCategory: it.cross_category === true,
      reasons: (Array.isArray(it.reasons) ? (it.reasons as O[]) : []).filter((x) => isAxis(x.axis)).map((x) => ({
        axis: x.axis as FlavorAxis, base: num(x.base), candidate: num(x.candidate), baseLevel: level(x.base_level), candidateLevel: level(x.candidate_level),
      })),
    });
  }
  return { status: str(o.status), insufficient: base.insufficient_reviews === true, knownAxes: Number(base.known_axes) || 0, items };
}

export async function getTasteReport(): Promise<TasteReport> {
  const r = await get('/v1/users/me/taste-report', true);
  if (!ok(r)) fail(r);
  const o = r.data as O;
  const ax = (a: unknown) => (Array.isArray(a) ? a : []).map(toTasteAxis).filter((x): x is TasteAxis => !!x);
  return {
    tastedCount: Number(o.tasted_count) || 0, flavorProductCount: Number(o.flavor_product_count) || 0, enoughData: o.enough_data === true,
    axes: ax(o.axes), topAxes: ax(o.top_axes), earlierTop: axisList(o.earlier_top_axes), recentTop: axisList(o.recent_top_axes),
    categories: counts(o.categories),
    countries: (Array.isArray(o.countries) ? (o.countries as O[]) : []).map((c) => ({ iso: c.iso != null ? str(c.iso) : null, name: str(c.name), count: Number(c.count) || 0 })),
    averageAbv: num(o.average_abv),
    recent: (Array.isArray(o.recent) ? (o.recent as O[]) : []).map((x) => ({ product: toRef(x.product), tastedAt: ts(x.tasted_at) }))
      .filter((x): x is { product: ProductRef; tastedAt: number | null } => !!x.product),
  };
}

export async function getDogamCountries(): Promise<DogamCountries> {
  const r = await get('/v1/dogam/countries', false);
  if (!ok(r)) fail(r);
  const o = r.data as O;
  return {
    countryCount: Number(o.country_count) || 0, productTotal: Number(o.product_total) || 0, tastedCountryCount: num(o.tasted_country_count),
    countries: (Array.isArray(o.countries) ? o.countries : []).map(toCountry).filter((x): x is DogamCountry => !!x),
  };
}

// q = 상품명(한국어·영어 이름 포함)·지역명 부분 검색(최대 100자). lang = 앱 언어 이름순 — 커서도 그 언어 것이라 언어가 바뀌면 처음부터 받는다.
export async function getCountryProducts(iso: string, opts: { category?: string; q?: string; tastedOnly?: boolean; cursor?: string | null; limit?: number; lang?: Lang } = {}): Promise<DogamPage> {
  const q = new URLSearchParams({ limit: String(opts.limit ?? 30), lang: opts.lang ?? getLang() });
  if (opts.category) q.set('category', opts.category);
  if (opts.q && opts.q.trim()) q.set('q', opts.q.trim().slice(0, 100));
  if (opts.tastedOnly) q.set('tasted_only', 'true');
  if (opts.cursor) q.set('cursor', opts.cursor);
  const r = await get(`/v1/dogam/countries/${encodeURIComponent(iso)}/products?${q.toString()}`, !!opts.tastedOnly);
  if (!ok(r)) fail(r);
  const o = r.data as O;
  const items: DogamItem[] = [];
  for (const it of Array.isArray(o.items) ? (o.items as O[]) : []) {
    const product = toRef(it.product);
    if (product) items.push({ product, isFavorite: typeof it.is_favorite === 'boolean' ? it.is_favorite : null, tastedAt: ts(it.tasted_at) });
  }
  return { country: toCountry(o.country), items, nextCursor: typeof o.next_cursor === 'string' && o.next_cursor ? o.next_cursor : null };
}
