// collection/api.ts — 계정별 시음 기록 ↔ 서버 보관함(마셔 봄) 동기화.
//
// 백엔드 계약 (api.bottleuniverse.app v0.2.0 openapi):
//   PUT    /v1/users/me/products/{product_id}/tasted  { tasted_at? }  → 200 CollectionStateOut (이미 있으면 시각만 갱신)
//   GET    /v1/users/me/products?filter=tasted&limit≤50&cursor        → 200 { items:[{product, tasted_at, …}], next_cursor }
//   404 product_not_found — 서버 상품이 아님(직접 추가한 바틀·서버에 없는 옛 데이터셋 바틀). 로컬에만 둔다.
//
// 원칙
//   - 로컬(db.ts)이 화면의 원본. 서버 동기화는 덧붙이는 것 — 실패해도 로컬 기록·화면은 그대로.
//   - 로그인(세션 있음) 상태에서만 보낸다. 게스트·로그아웃은 지금처럼 로컬만.
//   - 앱에 "시음 취소"가 없으므로 DELETE 는 쓰지 않는다. 합치기는 합집합(서버에만 있으면 받고, 로컬에만 있으면 올림).
import { AUTH_API_URL } from '../auth/config';
import { AuthError, authorizedFetch, getSession } from '../auth';
import type { TastedRecord } from '../data/bottles';

export interface ServerProduct {
  id: string; name: string; brand: string; category: string; country: string; region: string;
  abv: number | null; image_url: string | null; is_active: boolean;
}
export interface ServerTasted { product: ServerProduct; tastedAt: number | null }

// ok=서버 반영, unavailable=서버 상품 아님(로컬 전용으로 표시), auth=로그인 만료, failed=네트워크·서버 오류(다음 로그인 때 재시도), skipped=보낼 대상 아님
export type PushResult = 'ok' | 'unavailable' | 'auth' | 'failed' | 'skipped';

const TIMEOUT_MS = 15000;
const PAGE = 50; // 서버 limit 최대값
const MAX_PAGES = 40; // 2,000개까지 — 무한 루프 방지
const CONCURRENCY = 4;

// 직접 추가한 바틀(user:…)은 서버 상품이 아니다
export const isSyncableId = (id: string): boolean => !!id && !id.startsWith('user:');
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

const tastedPath = (id: string) => `/v1/users/me/products/${encodeURIComponent(id)}/tasted`;

// 시음 1건 올리기 — 시각은 로컬 기록 시각(at) 그대로(시간대 포함 ISO)
export async function pushTasted(rec: TastedRecord): Promise<PushResult> {
  if (!isSyncableId(rec.id) || !canSync()) return 'skipped';
  const body = typeof rec.at === 'number' && isFinite(rec.at) ? { tasted_at: new Date(rec.at).toISOString() } : {};
  const r = await call('PUT', tastedPath(rec.id), body);
  if (r.status >= 200 && r.status < 300) return 'ok';
  if (r.status === 404 && r.code === 'product_not_found') return 'unavailable';
  if (r.status === 401 || r.status === 403) return 'auth';
  return 'failed';
}

export class CollectionSyncError extends Error {
  status: number;
  code: string | null;
  constructor(status: number, code: string | null) {
    super(code || 'sync_failed');
    this.name = 'CollectionSyncError';
    this.status = status;
    this.code = code;
  }
}

// 서버의 내 시음 목록 전체(커서 페이지 순회)
export async function fetchTasted(): Promise<ServerTasted[]> {
  const out: ServerTasted[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < MAX_PAGES; i++) {
    const q = `filter=tasted&limit=${PAGE}` + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : '');
    const r = await call('GET', `/v1/users/me/products?${q}`);
    if (r.status !== 200) throw new CollectionSyncError(r.status, r.code);
    const d = r.data as { items?: { product?: ServerProduct; tasted_at?: string | null }[]; next_cursor?: string | null } | null;
    for (const it of d?.items || []) {
      if (!it?.product?.id) continue;
      const t = it.tasted_at ? Date.parse(it.tasted_at) : NaN;
      out.push({ product: { ...it.product, id: String(it.product.id) }, tastedAt: isFinite(t) ? t : null });
    }
    cursor = d?.next_cursor || null;
    if (!cursor) break;
  }
  return out;
}

// 합치기 계획 — 서버에만 있으면 pull, 로컬에만 있고 서버 상품일 수 있으면 push
export function planSync(local: TastedRecord[], server: ServerTasted[], localOnly: ReadonlySet<string>): { pull: ServerTasted[]; push: TastedRecord[] } {
  const localIds = new Set(local.map((r) => r.id));
  const serverIds = new Set(server.map((s) => s.product.id));
  const seen = new Set<string>();
  const pull = server.filter((s) => !localIds.has(s.product.id) && !seen.has(s.product.id) && !!seen.add(s.product.id));
  const push = local.filter((r) => isSyncableId(r.id) && !serverIds.has(r.id) && !localOnly.has(r.id));
  return { pull, push };
}

export interface SyncOutcome {
  pulled: TastedRecord[]; // 서버에서 받아 로컬에 더할 기록
  pushed: number;
  unavailable: string[]; // 서버 상품이 아님 → 로컬 전용으로 기억(다음부터 안 보냄)
  failed: number; // 네트워크·서버 오류 — 다음 동기화 때 다시 시도
}

// 로그인 직후 한 번: 서버 목록 받기 → 서버에만 있는 건 toRecord 로 로컬 기록화, 로컬에만 있는 건 올림.
// 서버 목록을 못 받으면 CollectionSyncError(로컬은 그대로 둔다).
export async function syncTasted(
  local: TastedRecord[],
  localOnly: ReadonlySet<string>,
  toRecord: (s: ServerTasted) => Promise<TastedRecord | null>,
): Promise<SyncOutcome> {
  if (!canSync()) return { pulled: [], pushed: 0, unavailable: [], failed: 0 };
  const server = await fetchTasted();
  const { pull, push } = planSync(local, server, localOnly);

  const pulled: TastedRecord[] = [];
  for (const s of pull) {
    const rec = await toRecord(s).catch(() => null);
    if (rec) pulled.push(rec);
  }

  let pushed = 0, failed = 0, stop = false;
  const unavailable: string[] = [];
  const queue = push.slice();
  const worker = async () => {
    while (!stop && queue.length) {
      const rec = queue.shift()!;
      const r = await pushTasted(rec);
      if (r === 'ok') pushed++;
      else if (r === 'unavailable') unavailable.push(rec.id);
      else if (r === 'auth') { stop = true; failed++; }
      else if (r === 'failed') failed++;
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, worker));
  failed += stop ? queue.length : 0;
  return { pulled, pushed, unavailable, failed };
}
