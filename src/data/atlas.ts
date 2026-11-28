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

// 지구본 핀용 — 서버 앞쪽 몇 페이지(이름순, 최대 maxServer개). 서버에 못 닿으면 앱 데이터 앞부분(maxLocal개).
export async function countryPins(iso: string, maxLocal: number, maxServer: number): Promise<DogamBottle[]> {
  const out: DogamBottle[] = [];
  let cursor: string | null = null;
  try {
    do {
      const p = await countryPage(iso, { cursor, limit: 50 });
      if (p.source === 'local') return p.rows.slice(0, maxLocal);
      out.push(...p.rows);
      cursor = p.cursor;
    } while (cursor && out.length < maxServer);
  } catch { /* 중간 실패 — 받은 데까지 */ }
  return out.slice(0, maxServer);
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
