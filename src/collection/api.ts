// collection/api.ts — 서버 보관함(마셔 봄·관심)·스캔 기록 클라이언트 + 시음 기록 동기화.
//
// 백엔드 계약 (api.bottleuniverse.app v0.2.0 openapi) — 모두 로그인 필요(401 missing/invalid_access_token)
//   PUT/DELETE /v1/users/me/products/{id}/tasted    { tasted_at? } → 200 CollectionStateOut (PUT: 이미 있으면 시각만 갱신)
//   POST       /v1/users/me/products/tasted:batch  { items:[{product_id, tasted_at?}] ≤100 } → 200 { items } (전부 적용 또는 전부 미적용)
//   PUT/DELETE /v1/users/me/products/{id}/favorite                 → 200 CollectionStateOut
//   GET        /v1/users/me/products/{id}                          → 200 CollectionStateOut (상세 화면용 내 상태)
//   GET        /v1/users/me/products?filter=all|favorite|tasted&limit≤50&cursor → 200 { items, next_cursor }
//   GET        /v1/users/me/products/summary                       → 200 { tasted_count, favorite_count, categories, countries, average_abv }
//   GET        /v1/users/me/scans?limit&cursor                     → 200 { items:[ScanOut], next_cursor }
//   DELETE     /v1/users/me/scans/{scan_id}                        → 204
//   404 product_not_found — 서버 상품이 아님(직접 추가한 바틀·서버에 없는 옛 데이터셋 바틀).
//
// 시음 기록 원칙
//   - 로컬(db.ts)이 화면의 원본. 서버 동기화는 덧붙이는 것 — 실패해도 로컬 기록·화면은 그대로.
//   - 로그인(세션 있음) 상태에서만 기록하고 보낸다. 예전 버전에서 게스트로 남긴 기록은 로컬에만 둔다.
//   - 합치기는 합집합. 단, 이 기기에서 취소한 기록(removed)은 서버에서 다시 받지 않고 DELETE 를 재시도한다.
//   - 이름은 서버가 기준 — 로컬 기록의 이름이 서버와 다르면 이름만 바꾼다(한국어·영어 이름이 나중에 생기거나 고쳐진 경우).
import { AUTH_API_URL } from '../auth/config';
import { tr } from '../i18n';
import { AuthError, authorizedFetch, getSession } from '../auth';
import type { TastedRecord } from '../data/bottles';
import { toNames } from '../data/names';
import type { Names, Rename } from '../data/names';

export interface ServerProduct {
  id: string; name: string; names: Names; brand: string; category: string; country: string; region: string; // name = 라벨 원래 이름, names = 화면 표시용
  abv: number | null; image_url: string | null; is_active: boolean;
}
export interface ServerTasted { product: ServerProduct; tastedAt: number | null }
export interface CollectionItem { product: ServerProduct; isFavorite: boolean; tastedAt: number | null; updatedAt: number | null }
export interface CollectionState { productId: string; isFavorite: boolean; tasted: boolean; tastedAt: number | null }
export interface CollectionSummary {
  tastedCount: number; favoriteCount: number; averageAbv: number | null;
  categories: { value: string; count: number }[]; countries: { value: string; count: number }[];
}
export interface ScanItem {
  id: string; status: string; createdAt: number | null;
  product: ServerProduct | null; // 매칭된 상품(있으면)
  label: string | null; // 매칭이 없을 때 표시할 라벨 판독(생산자·제품명)
  score: number | null; candidates: number;
}
export interface Page<T> { items: T[]; nextCursor: string | null }

// ok=서버 반영, unavailable=서버 상품 아님(로컬 전용으로 표시), auth=로그인 만료, failed=네트워크·서버 오류(다음 동기화 때 재시도), skipped=보낼 대상 아님
export type PushResult = 'ok' | 'unavailable' | 'auth' | 'failed' | 'skipped';

// 화면용 오류 — 서버 message 는 담지 않는다
export type CollectionErrorCode = 'login_required' | 'product_unavailable' | 'not_found' | 'rate_limited' | 'network_error' | 'server_error';
export class CollectionError extends Error {
  kind: CollectionErrorCode;
  status: number;
  code: string | null;
  constructor(kind: CollectionErrorCode, status: number, code: string | null) {
    super(kind);
    this.name = 'CollectionError';
    this.kind = kind;
    this.status = status;
    this.code = code;
  }
}
/** @deprecated 이전 이름 — CollectionError 와 같다 */
export const CollectionSyncError = CollectionError;

export function collectionErrorMessage(e: unknown): string {
  const k = e instanceof CollectionError ? e.kind : 'server_error';
  if (k === 'login_required') return tr('Your session ended — sign in again.', '세션이 끝났어요 — 다시 로그인해 주세요.');
  if (k === 'network_error') return tr('Couldn’t reach the server. Check your connection and try again.', '서버에 연결하지 못했어요. 네트워크를 확인하고 다시 시도해 주세요.');
  if (k === 'rate_limited') return tr('Too many requests — wait a moment and try again.', '요청이 너무 많아요 — 잠시 후 다시 시도해 주세요.');
  if (k === 'product_unavailable') return tr('This bottle isn’t in the catalog, so it can’t be saved to your account.', '카탈로그에 없는 바틀이라 계정에 저장할 수 없어요.');
  return tr('Something went wrong on our side. Please try again.', '서버 쪽에 문제가 생겼어요. 다시 시도해 주세요.');
}

const TIMEOUT_MS = 15000;
const PAGE = 50; // 서버 limit 최대값
const MAX_PAGES = 40; // 2,000개까지 — 무한 루프 방지
const CONCURRENCY = 4;
const BATCH_MAX = 100; // 일괄 업로드 한 번에 최대(서버 TastedBatchIn maxItems)

// 직접 추가(user:…)·웹 보완 미영속(user:web_…) 바틀은 서버 상품이 아니다
export const isSyncableId = (id: string | null | undefined): boolean => {
  const s = typeof id === 'string' ? id.trim() : '';
  return !!s && !s.startsWith('user:');
};
export const canSync = (): boolean => !!getSession();

interface Resp { status: number; code: string | null; data: unknown }

async function call(method: string, path: string, body?: unknown): Promise<Resp> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await authorizedFetch(AUTH_API_URL + path, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    const text = await res.text().catch(() => '');
    let data: unknown = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    const c = (data as { error?: { code?: unknown } } | null)?.error?.code;
    return { status: res.status, code: typeof c === 'string' ? c : null, data };
  } catch (e) {
    // 세션 없음·갱신 실패 → 401 로 취급, 그 외(네트워크·타임아웃) → 0
    if (e instanceof AuthError && e.code !== 'network_error') return { status: 401, code: e.code, data: null };
    return { status: 0, code: 'network_error', data: null };
  } finally {
    clearTimeout(timer);
  }
}

const ok = (r: Resp) => r.status >= 200 && r.status < 300;
function fail(r: Resp): never {
  const k: CollectionErrorCode =
    r.status === 401 || r.status === 403 ? 'login_required'
    : r.code === 'product_not_found' ? 'product_unavailable'
    : r.status === 404 ? 'not_found'
    : r.status === 429 ? 'rate_limited'
    : r.status === 0 ? 'network_error'
    : 'server_error';
  throw new CollectionError(k, r.status, r.code);
}

const ts = (v: unknown): number | null => { const t = typeof v === 'string' ? Date.parse(v) : NaN; return isFinite(t) ? t : null; };
const enc = encodeURIComponent;
const productPath = (id: string) => `/v1/users/me/products/${enc(id)}`;

function toProduct(p: unknown): ServerProduct | null {
  const o = p as Partial<ServerProduct> | null;
  if (!o || o.id == null) return null;
  return {
    id: String(o.id), name: String(o.name ?? ''), names: toNames(o), brand: String(o.brand ?? ''), category: String(o.category ?? ''),
    country: String(o.country ?? ''), region: String(o.region ?? ''), abv: typeof o.abv === 'number' ? o.abv : null,
    image_url: typeof o.image_url === 'string' ? o.image_url : null, is_active: o.is_active !== false,
  };
}
function toState(d: unknown, id: string): CollectionState {
  const o = (d || {}) as { product_id?: unknown; is_favorite?: unknown; tasted?: unknown; tasted_at?: unknown };
  return { productId: o.product_id != null ? String(o.product_id) : id, isFavorite: o.is_favorite === true, tasted: o.tasted === true, tastedAt: ts(o.tasted_at) };
}

// ── 마셔 봄 ──────────────────────────────────────────────────────────────

// 시음 1건 올리기 — 시각은 로컬 기록 시각(at) 그대로(시간대 포함 ISO)
export async function pushTasted(rec: TastedRecord): Promise<PushResult> {
  if (!isSyncableId(rec.id) || !canSync()) return 'skipped';
  const body = typeof rec.at === 'number' && isFinite(rec.at) ? { tasted_at: new Date(rec.at).toISOString() } : {};
  return toPush(await call('PUT', `${productPath(rec.id)}/tasted`, body));
}

// 시음 취소 1건 — 서버 상품이 아니면(이미 로컬 전용) 성공으로 본다
export async function removeTasted(id: string): Promise<PushResult> {
  if (!isSyncableId(id) || !canSync()) return 'skipped';
  const r = await call('DELETE', `${productPath(id)}/tasted`);
  return r.status === 404 && r.code === 'product_not_found' ? 'ok' : toPush(r);
}

// 시음 기록 일괄 업로드 — POST /v1/users/me/products/tasted:batch { items: [{product_id, tasted_at?}] } (최대 100개).
// 서버는 전부 적용하거나 전부 적용하지 않는다(2026-11-29 추가). 결과:
//   ok = 전부 반영 · auth = 로그인 만료 · failed = 서버·네트워크 오류(다음 동기화 때 재시도)
//   rejected = 그 밖의 거절(서버에 없는 상품이 섞임·검증 오류·일괄 API 없는 서버) → 호출자가 1건씩 다시 보낸다
export type BatchResult = 'ok' | 'auth' | 'failed' | 'rejected' | 'skipped';
export async function pushTastedBatch(recs: TastedRecord[]): Promise<BatchResult> {
  const items = recs.filter((r) => isSyncableId(r.id)).slice(0, BATCH_MAX).map((r) => (
    typeof r.at === 'number' && isFinite(r.at) ? { product_id: r.id, tasted_at: new Date(r.at).toISOString() } : { product_id: r.id }
  ));
  if (!items.length || !canSync()) return 'skipped';
  const r = await call('POST', '/v1/users/me/products/tasted:batch', { items });
  if (ok(r)) return 'ok';
  if (r.status === 401 || r.status === 403) return 'auth';
  if (r.status === 0 || r.status === 429 || r.status >= 500) return 'failed';
  return 'rejected';
}

function toPush(r: Resp): PushResult {
  if (ok(r)) return 'ok';
  if (r.status === 404 && r.code === 'product_not_found') return 'unavailable';
  if (r.status === 401 || r.status === 403) return 'auth';
  return 'failed';
}

// ── 관심 · 상품 상태 · 목록 · 요약 ─────────────────────────────────────────

export async function setFavorite(id: string, on: boolean): Promise<CollectionState> {
  if (!isSyncableId(id)) throw new CollectionError('product_unavailable', 404, 'product_not_found');
  const r = await call(on ? 'PUT' : 'DELETE', `${productPath(id)}/favorite`);
  if (ok(r)) return toState(r.data, id);
  fail(r);
}

// 상세 화면용 내 상태. 서버 상품이 아니거나 로컬 전용(user:*)이면 요청 없이 null.
export async function getState(id: string): Promise<CollectionState | null> {
  if (!isSyncableId(id)) return null;
  const r = await call('GET', productPath(id));
  if (ok(r)) return toState(r.data, id);
  if (r.status === 404 && r.code === 'product_not_found') return null;
  fail(r);
}

export async function listProducts(filter: 'all' | 'favorite' | 'tasted', cursor: string | null = null, limit = PAGE): Promise<Page<CollectionItem>> {
  const q = `filter=${filter}&limit=${limit}` + (cursor ? `&cursor=${enc(cursor)}` : '');
  const r = await call('GET', `/v1/users/me/products?${q}`);
  if (!ok(r)) fail(r);
  const d = r.data as { items?: { product?: unknown; is_favorite?: unknown; tasted_at?: unknown; updated_at?: unknown }[]; next_cursor?: string | null } | null;
  const items: CollectionItem[] = [];
  for (const it of d?.items || []) {
    const product = toProduct(it?.product);
    if (product) items.push({ product, isFavorite: it.is_favorite === true, tastedAt: ts(it.tasted_at), updatedAt: ts(it.updated_at) });
  }
  return { items, nextCursor: d?.next_cursor || null };
}

export async function getSummary(): Promise<CollectionSummary> {
  const r = await call('GET', '/v1/users/me/products/summary');
  if (!ok(r)) fail(r);
  const d = (r.data || {}) as { tasted_count?: unknown; favorite_count?: unknown; average_abv?: unknown; categories?: unknown; countries?: unknown };
  const counts = (a: unknown) => (Array.isArray(a) ? a : [])
    .map((x) => ({ value: String((x as { value?: unknown }).value ?? ''), count: Number((x as { count?: unknown }).count) || 0 }))
    .filter((x) => x.value);
  return {
    tastedCount: Number(d.tasted_count) || 0, favoriteCount: Number(d.favorite_count) || 0,
    averageAbv: typeof d.average_abv === 'number' ? d.average_abv : null,
    categories: counts(d.categories), countries: counts(d.countries),
  };
}

// ── 스캔 기록 ────────────────────────────────────────────────────────────

export async function listScans(cursor: string | null = null, limit = 20): Promise<Page<ScanItem>> {
  const r = await call('GET', `/v1/users/me/scans?limit=${limit}` + (cursor ? `&cursor=${enc(cursor)}` : ''));
  if (!ok(r)) fail(r);
  const d = r.data as { items?: Record<string, unknown>[]; next_cursor?: string | null } | null;
  const items: ScanItem[] = (d?.items || []).filter((s) => s && s.id != null).map((s) => {
    const ex = (s.extraction || {}) as Record<string, unknown>;
    const label = [ex.producer ?? ex.brand, ex.expression].filter((v) => typeof v === 'string' && v.trim()).join(' ').trim() || null;
    return {
      id: String(s.id), status: String(s.result_status ?? ''), createdAt: ts(s.created_at),
      product: toProduct(s.matched_product), label,
      score: typeof s.match_score === 'number' ? s.match_score : null,
      candidates: Array.isArray(s.candidates) ? s.candidates.length : 0,
    };
  });
  return { items, nextCursor: d?.next_cursor || null };
}

// 이미 지워졌으면(404) 성공으로 본다
export async function deleteScan(id: string): Promise<void> {
  const r = await call('DELETE', `/v1/users/me/scans/${enc(id)}`);
  if (ok(r) || r.status === 404) return;
  fail(r);
}

// ── 시음 기록 동기화 ─────────────────────────────────────────────────────

// 서버의 내 시음 목록 전체(커서 페이지 순회)
export async function fetchTasted(): Promise<ServerTasted[]> {
  const out: ServerTasted[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await listProducts('tasted', cursor);
    for (const it of page.items) out.push({ product: it.product, tastedAt: it.tastedAt });
    cursor = page.nextCursor;
    if (!cursor) break;
  }
  return out;
}

// 합치기 계획 — 서버에만 있으면 pull(이 기기에서 취소한 건 제외 — 대신 DELETE 재시도), 로컬에만 있고 서버 상품일 수 있으면 push
export function planSync(
  local: TastedRecord[], server: ServerTasted[], localOnly: ReadonlySet<string>, removed: ReadonlySet<string> = new Set(),
): { pull: ServerTasted[]; push: TastedRecord[]; remove: string[] } {
  const localIds = new Set(local.map((r) => r.id));
  const serverIds = new Set(server.map((s) => s.product.id));
  const seen = new Set<string>();
  const pull = server.filter((s) => !localIds.has(s.product.id) && !removed.has(s.product.id) && !seen.has(s.product.id) && !!seen.add(s.product.id));
  const push = local.filter((r) => isSyncableId(r.id) && !serverIds.has(r.id) && !localOnly.has(r.id));
  const remove = [...removed].filter((id) => isSyncableId(id) && !localIds.has(id));
  return { pull, push, remove };
}

// 이름이 서버와 다른 로컬 기록의 새 이름. 이름을 옮기지 않은 상품·예전 서버(이름 칸 없음)는 건드리지 않는다.
export function planRename(local: TastedRecord[], server: ServerTasted[]): Rename[] {
  const byId = new Map(server.map((s) => [s.product.id, s.product.names]));
  return local.flatMap((r) => {
    const s = byId.get(r.id);
    if (!s || !(s.nk || s.ne)) return [];
    return r.n === s.n && (r.nk ?? null) === s.nk && (r.ne ?? null) === s.ne ? [] : [{ id: r.id, ...s }];
  });
}

export interface SyncOutcome {
  pulled: TastedRecord[]; // 서버에서 받아 로컬에 더할 기록
  renamed: Rename[]; // 서버와 다른 로컬 기록의 새 이름
  pushed: number;
  unavailable: string[]; // 서버 상품이 아님 → 로컬 전용으로 기억(다음부터 안 보냄)
  removed: string[]; // 서버 삭제까지 끝난 취소 기록 → 대기 목록에서 뺀다
  failed: number; // 네트워크·서버 오류 — 다음 동기화 때 다시 시도
}

// 로그인 직후 한 번: 서버 목록 받기 → 서버에만 있는 건 toRecord 로 로컬 기록화, 로컬에만 있는 건 올림,
// 이 기기에서 취소했는데 서버에 남은 건 DELETE 재시도. 서버 목록을 못 받으면 CollectionError(로컬은 그대로 둔다).
export async function syncTasted(
  local: TastedRecord[],
  localOnly: ReadonlySet<string>,
  toRecord: (s: ServerTasted) => Promise<TastedRecord | null>,
  removed: ReadonlySet<string> = new Set(),
): Promise<SyncOutcome> {
  if (!canSync()) return { pulled: [], renamed: [], pushed: 0, unavailable: [], removed: [], failed: 0 };
  const server = await fetchTasted();
  const { pull, push, remove } = planSync(local, server, localOnly, removed);
  const renamed = planRename(local, server);

  const pulled: TastedRecord[] = [];
  for (const s of pull) {
    const rec = await toRecord(s).catch(() => null);
    if (rec) pulled.push(rec);
  }

  let pushed = 0, failed = 0, stop = false;
  const unavailable: string[] = [];
  const done: string[] = [];

  // ① 올릴 기록은 100개씩 일괄 업로드. 일괄이 거절되면(서버에 없는 상품이 섞임·검증 오류·일괄 API 없음) 그 묶음만
  //    아래 ②에서 1건씩 다시 보내 어느 상품이 문제인지 가린다. 서버·네트워크 오류는 1건씩 다시 두드리지 않고 다음 동기화로.
  const single: TastedRecord[] = [];
  for (let i = 0; i < push.length && !stop; i += BATCH_MAX) {
    const chunk = push.slice(i, i + BATCH_MAX);
    const r = await pushTastedBatch(chunk);
    if (r === 'ok') pushed += chunk.length;
    else if (r === 'auth') { stop = true; failed += push.length - i; }
    else if (r === 'failed') failed += chunk.length;
    else single.push(...chunk); // 'rejected'
  }
  if (stop) return { pulled, renamed, pushed, unavailable, removed: done, failed: failed + remove.length };

  // ② 1건씩: 일괄에서 거절된 묶음 + 이 기기에서 취소한 기록 삭제
  type Job = { kind: 'put'; rec: TastedRecord } | { kind: 'del'; id: string };
  const queue: Job[] = [...single.map((rec) => ({ kind: 'put' as const, rec })), ...remove.map((id) => ({ kind: 'del' as const, id }))];
  const worker = async () => {
    while (!stop && queue.length) {
      const job = queue.shift()!;
      const r = job.kind === 'put' ? await pushTasted(job.rec) : await removeTasted(job.id);
      if (r === 'ok') { if (job.kind === 'put') pushed++; else done.push(job.id); }
      else if (r === 'unavailable' && job.kind === 'put') unavailable.push(job.rec.id);
      else if (r === 'auth') { stop = true; failed++; }
      else if (r === 'failed') failed++;
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
  failed += stop ? queue.length : 0;
  return { pulled, renamed, pushed, unavailable, removed: done, failed };
}
