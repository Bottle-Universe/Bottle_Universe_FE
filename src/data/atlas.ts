// atlas.ts — 도감 데이터 출처. 서버(GET /v1/dogam/…)가 기준, 앱에 든 데이터(dogam.ts, 빌드 시점 CSV)는 오프라인 대비.
//
// 국가 요약(국가별 총 바틀·주종 수)
//   - 앱 시작 시 앱 데이터로 바로 그리고(atlasIndex 의 source='local'), 서버 응답이 오면 교체(source='server') 후
//     'bu-atlas-updated' 를 보낸다. 지구본 색·과제·계정 통계는 이 값을 쓴다.
// 국가별 바틀 목록·검색
//   - countryPage(iso, {cursor, cat, q}): 서버가 앱 언어 이름순으로 50개씩(주종 필터, q = 상품명·지역명 부분 검색).
//     서버에 못 닿으면 앱 데이터에서 같은 조건으로 거른 앞부분(LOCAL_ROWS)과 개수를 돌려준다(source='local').
//   - loadCountryList: 위 목록을 (언어, 국가, 주종, 검색어)별로 10분간 기억(시트에서 주종·검색어를 바꿨다 돌아오면 즉시).
import { bus } from '../lib/events';
import { dogamIndex, eachBottle, regionEn } from './dogam';
import type { Cat, DogamBottle } from './dogam';
import { CatalogError, getCountryProducts, getDogamCountries } from '../catalog/api';
import type { DogamItem } from '../catalog/api';
import { clusterFor } from './adapter';
import { getLang } from '../i18n';
import type { Lang } from '../i18n';
import { matchesName } from './names';
import { wineFamily } from './wineFamily';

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
  const { id, name, names, region, abv } = it.product;
  const cat = CAT_KEY[it.product.category.trim()] ?? 'whisky';
  const cl = (cat === 'wine' && wineFamily({ id, n: name, rg: region })) || clusterFor(cat, name);
  return { id, ...names, cat, cl, abv, rg: region || null };
}


// total = 이 조건의 전체 개수. 검색(q)은 서버가 결과 개수를 주지 않아 -1(모름).
export interface CountryPage { source: AtlasSource; rows: DogamBottle[]; cursor: string | null; total: number }

export const LOCAL_ROWS = 300; // 앱 데이터 목록은 이만큼만 보여 준다(큰 나라는 9만 개)
// 앱 데이터(오프라인 대비)에서 검색어 일치 — 이름(원래·한국어·영어)·지역(원문·영어 표기)
const localMatch = (b: DogamBottle, q: string) => matchesName(b, q, b.rg, regionEn(b.rg));

// 국가별 바틀 한 페이지 — 서버 우선(이름순 50개, 주종 필터·검색어), 실패하면 앱 데이터(같은 조건으로 거름)
export async function countryPage(iso: string, opts: { cursor?: string | null; cat?: Cat | null; q?: string; limit?: number; lang?: Lang } = {}): Promise<CountryPage> {
  const q = (opts.q || '').trim();
  try {
    const p = await getCountryProducts(iso, { cursor: opts.cursor ?? null, category: opts.cat ? CAT_SERVER[opts.cat] : undefined, q: q || undefined, limit: opts.limit ?? 50, lang: opts.lang });
    const total = q ? -1 : opts.cat ? (p.country?.categories[CAT_SERVER[opts.cat]] ?? 0) : (p.country?.total ?? 0);
    return { source: 'server', rows: p.items.map(serverRow), cursor: p.nextCursor, total };
  } catch (e) {
    if (opts.cursor) throw e; // 서버로 넘기던 중 실패 — 앱 데이터로 갈아타지 않고 오류로
    return localPage(iso, opts.cat ?? null, q);
  }
}

// 앱 데이터(오프라인 대비)에서 같은 조건으로 거른 목록의 앞부분과 전체 개수.
// 검색어가 없으면 개수는 요약에 있어 앞부분만 읽고, 검색하면 세느라 끝까지 읽는다. more 가 false 를 돌려주면 다 세지 않고 그친다
async function localPage(iso: string, cat: Cat | null, q: string, more: (found: number) => boolean = () => true): Promise<CountryPage> {
  const all = dogamIndex.countries[iso], known = (cat ? all?.cats[cat] : all?.total) ?? 0, need = q ? Infinity : Math.min(known, LOCAL_ROWS);
  const rows: DogamBottle[] = [];
  let found = 0;
  await eachBottle(iso, (b) => {
    if ((!cat || b.cat === cat) && (!q || localMatch(b, q)) && ++found <= LOCAL_ROWS) rows.push(b);
    return found < need && more(found);
  });
  return { source: 'local', rows, cursor: null, total: q || !found ? found : known };
}

// 서버 응답(약 7초)을 기다리는 동안 먼저 보여 줄 앱 데이터 목록. 기억하지 않는다 — 서버 값이 오면 바로 교체된다.
// 화면에 놓을 만큼 찾았거나 그사이 다른 것을 찾으면(wanted 가 false) 더 읽지 않는다
export async function previewCountryList(iso: string, cat: Cat | null, q = '', wanted: () => boolean = () => true): Promise<CountryList> {
  return { ...(await localPage(iso, cat, q.trim(), (found) => found < LOCAL_ROWS && wanted())), at: Date.now() };
}

// ── 국가별 목록 캐시 ─────────────────────────────────────────────────────
// 서버 국가별 목록은 한 번에 약 7초라(2026-11-28·29 측정) 시트에서 주종(전체·위스키·맥주…)이나 검색어를 바꿀 때마다
// 다시 부르면 너무 느리다. (언어, 국가, 주종, 검색어)마다 불러온 목록(더 보기로 이어 붙인 것 포함)을 10분간 기억하고,
// 같은 요청이 진행 중이면 그 요청을 같이 기다린다. 다른 탭으로 옮긴 뒤 도착한 응답도 저장해 두어, 돌아오면 바로 보인다.
export interface CountryList { source: AtlasSource; rows: DogamBottle[]; cursor: string | null; total: number; at: number }
const LIST_TTL_MS = 10 * 60 * 1000;
const listCache = new Map<string, CountryList>();
const listInflight = new Map<string, Promise<CountryList>>();
export function clearAtlasListCache(): void { listCache.clear(); listInflight.clear(); }
const listKey = (iso: string, cat: Cat | null, q: string) => `${getLang()}:${iso}:${cat ?? 'all'}:${q.trim().toLowerCase()}`;

// 기억해 둔 목록(10분 이내) — 없으면 null
export function cachedCountryList(iso: string, cat: Cat | null, q = ''): CountryList | null {
  const c = listCache.get(listKey(iso, cat, q));
  return c && Date.now() - c.at < LIST_TTL_MS ? c : null;
}

// 첫 페이지(more=false) 또는 다음 페이지(more=true)를 불러와 기억한다. 같은 요청이 진행 중이면 그 요청을 돌려준다.
// 서버가 바뀌어 이어 받을 위치(cursor)를 못 쓰게 됐으면 첫 페이지부터 다시 받는다 — 그대로 두면 다시 눌러도 계속 실패한다.
export function loadCountryList(iso: string, cat: Cat | null, more = false, q = ''): Promise<CountryList> {
  const k = listKey(iso, cat, q);
  const ik = k + (more ? ':more' : '');
  const running = listInflight.get(ik);
  if (running) return running;
  let prev = more ? listCache.get(k) : undefined;
  const lang = getLang(); // 기다리는 동안 언어를 바꿔도, 다시 받는 첫 페이지는 k 와 같은 언어여야 한다
  const p = countryPage(iso, { cursor: prev?.cursor ?? null, cat, q, lang })
    .catch((e) => {
      if (!(prev && e instanceof CatalogError && e.code === 'invalid_cursor')) throw e;
      prev = undefined;
      return countryPage(iso, { cat, q, lang });
    })
    .then((pg) => {
      const had = prev?.rows ?? [];
      const rows = had.concat(pg.rows.filter((r) => !had.some((x) => x.id === r.id)));
      const next: CountryList = { source: pg.source, rows, cursor: pg.cursor, total: pg.total, at: Date.now() };
      // 서버 목록만 기억한다 — 앱 데이터(오프라인 대비)는 바로 읽히고, 다음엔 다시 서버를 시도해야 하므로
      if (pg.source === 'server') listCache.set(k, next);
      return next;
    })
    .finally(() => { listInflight.delete(ik); });
  listInflight.set(ik, p);
  return p;
}

// 지구본 핀용 — 핀은 지도 위 점이라 앱 데이터 앞부분(maxLocal개)을 바로 쓴다. 앱 데이터에 없는 나라만 서버 첫 페이지.
// 서버 국가별 목록은 한 번에 약 7초라(2026-11-28 측정) 핀까지 서버로 부르면 시트 목록 요청과 겹쳐 둘 다 느려진다.
export async function countryPins(iso: string, maxLocal: number, maxServer: number): Promise<DogamBottle[]> {
  const local: DogamBottle[] = [];
  await eachBottle(iso, (b) => local.push(b) < maxLocal);
  if (local.length) return local;
  try {
    const p = await countryPage(iso, { limit: Math.min(50, maxServer) });
    return p.rows.slice(0, maxServer);
  } catch { return []; }
}
