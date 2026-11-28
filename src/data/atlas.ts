// atlas.ts — 도감 데이터 출처. 서버(GET /v1/dogam/…)가 기준, 앱에 든 데이터(dogam.ts, 빌드 시점 CSV)는 오프라인 대비.
//
// 국가 요약(국가별 총 바틀·주종 수)
//   - 앱 시작 시 앱 데이터로 바로 그리고(atlasIndex 의 source='local'), 서버 응답이 오면 교체(source='server') 후
//     'bu-atlas-updated' 를 보낸다. 지구본 색·과제·계정 통계는 이 값을 쓴다.
// 국가별 바틀 목록
//   - countryPage(iso, cursor): 서버 이름순 50개씩. 서버에 못 닿으면 앱 데이터 목록을 한 번에 돌려준다(source='local').
// 검색(시트)
//   - searchCountry(iso, text): 서버 /lookup(전체 이름 매칭) 후보 중 그 나라 것만. 실패하면 앱 데이터에서 이름·지역 필터.
import { bus } from '../lib/events';
import { dogamIndex, loadCountry } from './dogam';
import type { Cat, DogamBottle } from './dogam';
import { getCountryProducts, getDogamCountries } from '../catalog/api';
import type { DogamItem } from '../catalog/api';
import { clusterFor } from './adapter';
import { recognizeText } from '../scan/recognizer';

export type AtlasSource = 'server' | 'local';
export interface AtlasCountry { total: number; cats: Partial<Record<Cat, number>> }
export interface AtlasIndex { source: AtlasSource; total: number; countryCount: number; countries: Record<string, AtlasCountry> }

const CAT_KEY: Record<string, Cat> = { 위스키: 'whisky', 와인: 'wine', 맥주: 'beer', 사케: 'sake' };
export const CAT_SERVER: Record<Cat, string> = { whisky: '위스키', wine: '와인', beer: '맥주', sake: '사케' };

function localIndex(): AtlasIndex {
  const countries: Record<string, AtlasCountry> = {};
  for (const [iso, c] of Object.entries(dogamIndex.countries)) countries[iso] = { total: c.total, cats: c.cats };
  return { source: 'local', total: dogamIndex.meta.total, countryCount: Object.keys(countries).length, countries };
}

let current: AtlasIndex = localIndex();
let inflight: Promise<AtlasIndex> | null = null;

// 지금 쓰는 국가 요약(동기). 서버 값을 받기 전·오프라인이면 앱 데이터.
export const atlasIndex = (): AtlasIndex => current;
export const atlasTotal = (iso: string): number => current.countries[iso]?.total ?? 0;
export const atlasHas = (iso: string): boolean => atlasTotal(iso) > 0;

// 서버 국가 요약 불러오기 — 성공하면 교체하고 알림. 실패하면 지금 값(앱 데이터)을 유지한다.
export function refreshAtlas(): Promise<AtlasIndex> {
  if (inflight) return inflight;
  inflight = getDogamCountries()
    .then((r) => {
      const countries: Record<string, AtlasCountry> = {};
      for (const c of r.countries) {
        if (!c.total) continue;
        const cats: Partial<Record<Cat, number>> = {};
        for (const [k, v] of Object.entries(c.categories)) { const ck = CAT_KEY[k]; if (ck) cats[ck] = v; }
        countries[c.iso] = { total: c.total, cats };
      }
      if (Object.keys(countries).length) {
        current = { source: 'server', total: r.productTotal, countryCount: Object.keys(countries).length, countries };
        bus.emit('bu-atlas-updated');
      }
      return current;
    })
    .catch(() => current)
    .finally(() => { inflight = null; });
  return inflight;
}

// 서버 항목 → 시트·핀 행. 계열은 이름으로 추정(서버 목록엔 소개·세부 종류가 없다).
export function serverRow(it: DogamItem): DogamBottle {
  const cat = CAT_KEY[it.product.category.trim()] ?? 'whisky';
  return { id: it.product.id, n: it.product.name, cat, cl: clusterFor(cat, it.product.name), abv: it.product.abv, rg: it.product.region || null };
}

export interface CountryPage { source: AtlasSource; rows: DogamBottle[]; cursor: string | null; total: number }

// 국가별 바틀 한 페이지 — 서버 우선(이름순 50개, 주종 필터), 실패하면 앱 데이터 전체(주종 필터 적용)
export async function countryPage(iso: string, opts: { cursor?: string | null; cat?: Cat | null; limit?: number } = {}): Promise<CountryPage> {
  try {
    const p = await getCountryProducts(iso, { cursor: opts.cursor ?? null, category: opts.cat ? CAT_SERVER[opts.cat] : undefined, limit: opts.limit ?? 50 });
    const total = opts.cat ? (p.country?.categories[CAT_SERVER[opts.cat]] ?? 0) : (p.country?.total ?? 0);
    return { source: 'server', rows: p.items.map(serverRow), cursor: p.nextCursor, total };
  } catch (e) {
    if (opts.cursor) throw e; // 서버로 넘기던 중 실패 — 앱 데이터로 갈아타지 않고 오류로
    const all = await loadCountry(iso).catch(() => [] as DogamBottle[]);
    const rows = opts.cat ? all.filter((b) => b.cat === opts.cat) : all;
    return { source: 'local', rows, cursor: null, total: rows.length };
  }
}

// ── 국가별 목록 캐시 ─────────────────────────────────────────────────────
// 서버 국가별 목록은 한 번에 약 7초라(2026-11-28 측정) 시트에서 주종(전체·위스키·맥주…)을 바꿀 때마다 다시 부르면 너무 느리다.
// (국가, 주종)마다 불러온 목록(더 보기로 이어 붙인 것 포함)을 10분간 기억하고, 같은 요청이 진행 중이면 그 요청을 같이 기다린다.
// 다른 탭으로 옮긴 뒤 도착한 응답도 저장해 두어, 돌아오면 바로 보인다.
export interface CountryList { source: AtlasSource; rows: DogamBottle[]; cursor: string | null; total: number; at: number }
const LIST_TTL_MS = 10 * 60 * 1000;
const listCache = new Map<string, CountryList>();
const listInflight = new Map<string, Promise<CountryList>>();
const listKey = (iso: string, cat: Cat | null) => `${iso}:${cat ?? 'all'}`;

// 기억해 둔 목록(10분 이내) — 없으면 null
export function cachedCountryList(iso: string, cat: Cat | null): CountryList | null {
  const c = listCache.get(listKey(iso, cat));
  return c && Date.now() - c.at < LIST_TTL_MS ? c : null;
}

// 이 (국가, 주종)의 요청이 진행 중인지 — 목록 화면의 로딩 표시용
export const countryListLoading = (iso: string, cat: Cat | null, more = false): boolean =>
  listInflight.has(listKey(iso, cat) + (more ? ':more' : ''));

// 첫 페이지(more=false) 또는 다음 페이지(more=true)를 불러와 기억한다. 같은 요청이 진행 중이면 그 요청을 돌려준다.
export function loadCountryList(iso: string, cat: Cat | null, more = false): Promise<CountryList> {
  const k = listKey(iso, cat);
  const ik = k + (more ? ':more' : '');
  const running = listInflight.get(ik);
  if (running) return running;
  const prev = more ? listCache.get(k) : undefined;
  const p = countryPage(iso, { cursor: prev?.cursor ?? null, cat })
    .then((pg) => {
      const rows = prev ? prev.rows.concat(pg.rows.filter((r) => !prev.rows.some((x) => x.id === r.id))) : pg.rows;
      const next: CountryList = { source: pg.source, rows, cursor: pg.cursor, total: pg.total, at: Date.now() };
      // 서버 목록만 기억한다 — 앱 데이터(오프라인 대비)는 바로 읽히고, 다음엔 다시 서버를 시도해야 하므로
      if (pg.source === 'server') listCache.set(k, next);
      return next;
    })
    .finally(() => { listInflight.delete(ik); });
  listInflight.set(ik, p);
  return p;
}

// 검색 결과 캐시 — (국가, 검색어)마다. 주종 필터는 화면에서 걸러서 주종을 바꿔도 다시 검색하지 않는다.
const searchCache = new Map<string, { source: AtlasSource; rows: DogamBottle[]; at: number }>();
export async function searchCountryCached(iso: string, text: string, regionLabel: (rg: string | null) => string | null): Promise<{ source: AtlasSource; rows: DogamBottle[] }> {
  const k = iso + ':' + text.trim().toLowerCase();
  const c = searchCache.get(k);
  if (c && Date.now() - c.at < LIST_TTL_MS) return c;
  const r = await searchCountry(iso, text, regionLabel);
  if (r.source === 'server') searchCache.set(k, { ...r, at: Date.now() }); // 오프라인 결과는 기억하지 않음(연결되면 서버로)
  return r;
}

// 지구본 핀용 — 핀은 지도 위 점이라 앱 데이터 앞부분(maxLocal개)을 바로 쓴다. 앱 데이터에 없는 나라만 서버 첫 페이지.
// 서버 국가별 목록은 한 번에 약 7초라(2026-11-28 측정) 핀까지 서버로 부르면 시트 목록 요청과 겹쳐 둘 다 느려진다.
export async function countryPins(iso: string, maxLocal: number, maxServer: number): Promise<DogamBottle[]> {
  const local = await loadCountry(iso).catch(() => [] as DogamBottle[]);
  if (local.length) return local.slice(0, maxLocal);
  try {
    const p = await countryPage(iso, { limit: Math.min(50, maxServer) });
    return p.rows.slice(0, maxServer);
  } catch { return []; }
}

// 시트 검색 — 서버 /lookup(국가 무관 이름 매칭) 후보 중 그 나라 것. 서버 실패면 앱 데이터 이름·지역 필터.
export async function searchCountry(iso: string, text: string, regionLabel: (rg: string | null) => string | null): Promise<{ source: AtlasSource; rows: DogamBottle[] }> {
  const q = text.trim();
  if (!q) return { source: 'server', rows: [] };
  const r = await recognizeText(q, iso);
  if (!r.error) {
    return { source: 'server', rows: r.candidates.filter((c) => c.iso === iso).map((c) => ({ id: c.id, n: c.n, cat: c.cat, cl: c.cl, abv: c.abv, rg: c.rg, sub: c.sub, desc: c.desc, src: c.src })) };
  }
  const all = await loadCountry(iso).catch(() => [] as DogamBottle[]);
  const qt = q.toLowerCase();
  return { source: 'local', rows: all.filter((b) => (b.n + ' ' + (b.rg || '') + ' ' + (regionLabel(b.rg) || '')).toLowerCase().includes(qt)).slice(0, 300) };
}
