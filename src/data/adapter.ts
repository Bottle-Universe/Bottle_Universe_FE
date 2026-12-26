// adapter.ts — 외부 주류 데이터셋 → Bottle Universe 내부 포맷 어댑터 (DB 연동 준비 계층)
// reference/data-adapter.js 이식 — window.BU 대신 bottles.ts의 BU를 확장, DOM 이벤트 대신 events.ts의 bus 사용
// ── 지원 kind ─────────────────────────────────────────────────────────────
//   wikiliq_spirit  : wikiliq_spirit.csv  — Name,Country,Brand,Categories,Tasting Notes,ABV("40%"),…,Price("$14.99")
//   wikiliq_beer    : wikiliq_beer.csv    — 위 + Type,IBU,칼로리,푸드페어링 등
//   wine_enthusiast : wine_enthusiasts_ratings.csv — country,points(80–100),title(빈티지 포함),province/region 계층
//   whisky_meta     : whisky.csv          — Meta-Critic, Cluster(A–J), Cost($~$$$$$), Country, Type
//   breweries       : breweries.csv       — name,city,country,longitude,latitude → 맥주 좌표 보강 인덱스
//   bjcp            : BJCP 2021 styles.json — 카테고리 34 · 스타일 122, bjcp 트리 보관
// ── 사용법 ────────────────────────────────────────────────────────────────
//   adapter.ingest('wikiliq_spirit', csvText, { limit: 800 });  // limit: 평점수 상위 N만 반영
//   adapter.clear();                                            // 시드(데모) 바틀만 남김
//   병합 즉시 bus.emit('bu-data-updated') → 3D 우주 점이 자동 갱신됨
//   installAdapter()를 호출하면 레퍼런스와 동일하게 BU.adapter 로도 접근 가능
//   (pandas 프리뷰의 index_col=0 형태 CSV — 빈 첫 헤더 셀 — 도 그대로 처리)
import { BU } from './bottles';
import type { Bottle, Cat } from './bottles';
import { bus } from '../lib/events';

export type AdapterKind = 'wikiliq_spirit' | 'wikiliq_beer' | 'wine_enthusiast' | 'whisky_meta' | 'breweries' | 'bjcp';
type MapperKind = 'wikiliq_spirit' | 'wikiliq_beer' | 'wine_enthusiast' | 'whisky_meta';

export interface BjcpCategory { styles?: unknown[]; [k: string]: unknown }
export interface BjcpInfo { categories: number; styles: number; tree: BjcpCategory[] | null }

export interface IngestResult {
  kind: AdapterKind;
  added?: number;
  skipped?: number;
  total?: number;
  indexed?: number;
  categories?: number;
  styles?: number;
  note?: string;
  error?: string;
}

// 레퍼런스의 window.BU._brewIdx / BU.bjcp — bottles.ts는 수정 금지이므로 런타임 확장으로 보관
type BUExt = typeof BU & { adapter?: typeof adapter; bjcp?: BjcpInfo; _brewIdx?: Record<string, [number, number]> };
const BUx = BU as BUExt;

// finalize()는 fpos 없이 레코드를 만들고 BU.add()가 클러스터 중심 기반 fpos를 채움 (레퍼런스 동작 동일)
type NewBottle = Omit<Bottle, 'fpos'> & { fpos?: number[] };

const GAZ: Record<string, [number, number]> = { scotland: [56.8, -4.2], 'united kingdom': [54, -2], uk: [54, -2], england: [52.4, -1.5], wales: [52.3, -3.7], ireland: [53.2, -7.6], 'northern ireland': [54.6, -6.7],
  usa: [39, -98], us: [39, -98], 'united states': [39, -98], 'united states of america': [39, -98], canada: [50, -100], mexico: [23.3, -102.4],
  japan: [36.2, 138.3], taiwan: [23.8, 121], china: [34.5, 104], india: [21, 78], 'south korea': [36.5, 127.9], korea: [36.5, 127.9], thailand: [15.8, 101], philippines: [13, 122], vietnam: [14, 108], indonesia: [-2.5, 118],
  france: [46.6, 2.4], italy: [43, 12], spain: [40.2, -3.5], portugal: [39.8, -8], germany: [50.5, 9], austria: [47.6, 14.5], switzerland: [46.8, 8.2], belgium: [50.6, 4.6], netherlands: [52.2, 5.4], luxembourg: [49.8, 6.1],
  denmark: [55.9, 10], sweden: [59.3, 18], norway: [60.5, 8.5], finland: [61.9, 25.7], iceland: [64.9, -18.6], poland: [52.1, 19.4], 'czech republic': [49.8, 15.5], czechia: [49.8, 15.5], slovakia: [48.7, 19.7], hungary: [47.2, 19.5],
  greece: [39, 22], turkey: [39, 35], israel: [31.5, 34.9], lebanon: [33.9, 35.9], georgia: [42, 43.5], armenia: [40.3, 45], russia: [55.7, 37.6], ukraine: [49, 32], moldova: [47, 28.4], romania: [45.9, 25], bulgaria: [42.7, 25.5], croatia: [45.2, 15.5], slovenia: [46.1, 14.8], serbia: [44.2, 20.9],
  australia: [-33.9, 138.7], 'new zealand': [-41.5, 173.9], 'south africa': [-33.9, 18.9],
  chile: [-34.6, -71], argentina: [-33, -68.8], brazil: [-14.2, -51.9], peru: [-9.2, -75], uruguay: [-32.5, -55.8],
  'puerto rico': [18.2, -66.4], cuba: [21.5, -79.5], jamaica: [18.1, -77.3], barbados: [13.2, -59.6], 'dominican republic': [18.7, -70.2], 'trinidad and tobago': [10.4, -61.3], guyana: [4.9, -58.9], venezuela: [7.1, -66.2], colombia: [4.6, -74.1], guatemala: [15.5, -90.3], panama: [8.5, -80.1], nicaragua: [12.9, -85.2] };
const PROV: Record<string, [number, number]> = { california: [38.5, -122.5], napa: [38.44, -122.4], sonoma: [38.5, -122.9], oregon: [45.2, -123], washington: [46.8, -120.5], 'new york': [42.8, -76.9], kentucky: [37.8, -85.3], tennessee: [35.9, -86.4], texas: [31, -99], colorado: [39.3, -105.5], michigan: [43, -85.4], illinois: [41.8, -88],
  bordeaux: [44.85, -0.58], burgundy: [47.05, 4.85], bourgogne: [47.05, 4.85], champagne: [49.05, 4], alsace: [48.3, 7.4], 'loire valley': [47.3, 0.7], 'rhône valley': [44.1, 4.8], rhone: [44.1, 4.8], provence: [43.5, 6], languedoc: [43.5, 3.2], beaujolais: [46.1, 4.7],
  tuscany: [43.35, 11.3], piedmont: [44.7, 8.1], veneto: [45.6, 11.8], sicily: [37.6, 14.1], 'sicily & sardinia': [38.5, 12.5], puglia: [40.9, 16.8],
  rioja: [42.45, -2.45], 'northern spain': [42.5, -2.8], catalonia: [41.5, 1.5], andalucia: [37.3, -5.5], galicia: [42.8, -8.1], douro: [41.2, -7.6], port: [41.2, -7.6],
  mosel: [49.9, 7], rheingau: [50, 8], pfalz: [49.3, 8.1], bayern: [48.9, 11.4], bavaria: [48.9, 11.4], vlaanderen: [51, 4.4], flanders: [51, 4.4], wallonie: [50.3, 4.9],
  mendoza: [-32.9, -68.8], 'south australia': [-34.4, 138.7], victoria: [-37, 144.3], 'western australia': [-33.8, 116], marlborough: [-41.5, 173.9], 'central otago': [-45, 169.2], 'western cape': [-33.8, 19.9], 'casablanca valley': [-33.3, -71.4], 'maipo valley': [-33.8, -70.8], 'colchagua valley': [-34.7, -71.3],
  speyside: [57.45, -3.2], islay: [55.75, -6.15], highlands: [57.5, -4.5], lowlands: [55.6, -3.8], campbeltown: [55.42, -5.6], hokkaido: [43.2, 142.8], honshu: [36.5, 138] };

export function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch !== '\r') cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

type HeadIdx = { [k: string]: number | undefined };
function headIdx(h: string[]): HeadIdx {
  const m: HeadIdx = {};
  h.forEach((c, i) => { m[c.trim().toLowerCase()] = i; });
  return m;
}
function pct(s: string): number | null { const n = parseFloat(String(s || '').replace('%', '')); return isFinite(n) ? n : null; }
function usd(s: string): number | null { const n = parseFloat(String(s || '').replace(/[$,]/g, '')); return isFinite(n) && n > 0 ? n : null; }
function krw(u: number): number { return Math.round(u * 1400 / 100) * 100; }
function tags(s: string): string[] { return String(s || '').split(',').map((t) => t.trim()).filter(Boolean); }
function kw(s: string, ws: string[]): boolean { for (let i = 0; i < ws.length; i++) if (s.indexOf(ws[i]) >= 0) return true; return false; }
function geoFor(country: string, provs: string[]): [number, number] | null {
  for (let i = 0; i < provs.length; i++) { const p = String(provs[i] || '').trim().toLowerCase(); if (p && PROV[p]) return PROV[p]; }
  return GAZ[String(country || '').trim().toLowerCase()] || null;
}
export function clusterFor(cat: Cat, s: string): string {
  s = s.toLowerCase();
  if (cat === 'whisky') {
    if (kw(s, ['peat', 'smok', 'iodine', 'maritime', 'medicinal'])) return 'peat';
    if (kw(s, ['sherry', 'raisin', 'dried fruit', 'fig', 'dark fruit'])) return 'sherry';
    if (kw(s, ['bourbon', 'rye', 'corn', 'charred'])) return 'bourbon';
    if (kw(s, ['rum', 'molasses', 'tropical'])) return 'rum';
    if (kw(s, ['gin', 'juniper', 'botanical'])) return 'gin';
    if (kw(s, ['tequila', 'mezcal', 'agave'])) return 'agave';
    if (kw(s, ['vodka', 'neutral'])) return 'vodka';
    if (kw(s, ['liqueur', 'cream', 'amaro', 'bitter'])) return 'liqueur';
    if (kw(s, ['cognac', 'brandy', 'armagnac', 'calvados'])) return 'brandy';
    return 'light';
  }
  if (cat === 'beer') {
    if (kw(s, ['stout', 'porter', 'roast', 'coffee'])) return 'stout';
    if (kw(s, ['ipa', 'hop', 'pale ale'])) return 'hoppy';
    if (kw(s, ['belgian', 'tripel', 'dubbel', 'quad', 'saison', 'abbey', 'wit', 'lambic', 'sour'])) return 'belgian';
    return 'lager';
  }
  if (cat === 'wine') {
    if (kw(s, ['sparkling', 'champagne', 'prosecco', 'brut', 'moscato', 'cava'])) return 'spark';
    if (kw(s, ['cabernet', 'merlot', 'syrah', 'shiraz', 'pinot noir', 'malbec', 'nebbiolo', 'tempranillo', 'zinfandel', 'sangiovese', 'red blend', 'grenache', ' red'])) return 'red';
    return 'white';
  }
  if (cat === 'sake') return kw(s, ['daiginjo', 'ginjo']) ? 'ginjo' : 'junmai';
  return 'light';
}
const EXTRA_CL: Record<string, string> = { lager: '라거 · 필스너', rum: '럼', gin: '진 · 보태니컬', agave: '아가베', vodka: '보드카 · 뉴트럴', liqueur: '리큐르', brandy: '브랜디 · 꼬냑' };
const METACL: Record<string, string> = { a: 'sherry', b: 'sherry', c: 'sherry', e: 'light', f: 'light', g: 'light', h: 'light', i: 'peat', j: 'peat' };
const ABV_DEF: Record<Cat, number> = { whisky: 43, beer: 5.5, wine: 13, sake: 15.5 };
let _n = 0;
function G(row: string[], H: HeadIdx, name: string): string { const i = H[name]; return i == null ? '' : (row[i] || ''); }

// 매퍼가 만드는 중간 레코드 (finalize에서 Bottle로 확정)
interface Mapped {
  name: string; country: string; provs: string[]; cat: Cat; cl: string;
  abv: number | null; price: number; notes: string[];
  geo?: [number, number] | null; _score: number;
}
type Mapper = (row: string[], H: HeadIdx) => Mapped | null;

const MAPPERS: Record<MapperKind, Mapper> = {
  wikiliq_spirit(row, H) {
    const cats = G(row, H, 'categories'), notes = G(row, H, 'tasting notes'), name = G(row, H, 'name');
    if (!name) return null;
    const txt = cats + ' ' + notes + ' ' + name;
    const cat: Cat = /sake/i.test(cats) ? 'sake' : (/\bwine|mead|cider/i.test(cats) ? 'wine' : (/beer/i.test(cats) ? 'beer' : 'whisky'));
    const u = usd(G(row, H, 'price')); if (!u) return null;
    return { name, country: G(row, H, 'country'), provs: [], cat, cl: clusterFor(cat, txt),
      abv: pct(G(row, H, 'abv')), price: krw(u), notes: tags(notes).slice(0, 4).length ? tags(notes).slice(0, 4) : tags(cats).slice(0, 3),
      _score: parseInt(G(row, H, 'rate count'), 10) || 0 };
  },
  wikiliq_beer(row, H) {
    const name = G(row, H, 'name'); if (!name) return null;
    const txt = G(row, H, 'categories') + ' ' + G(row, H, 'type') + ' ' + G(row, H, 'tasting notes') + ' ' + name;
    const u = usd(G(row, H, 'price')); if (!u) return null;
    const brand = G(row, H, 'brand');
    const geo = (BUx._brewIdx && (BUx._brewIdx[brand.toLowerCase()] || BUx._brewIdx[name.toLowerCase()])) || null;
    return { name, country: G(row, H, 'country'), provs: [], geo, cat: 'beer', cl: clusterFor('beer', txt),
      abv: pct(G(row, H, 'abv')), price: krw(u), notes: tags(G(row, H, 'tasting notes')).slice(0, 4).length ? tags(G(row, H, 'tasting notes')).slice(0, 4) : [G(row, H, 'type') || '맥주'],
      _score: parseInt(G(row, H, 'rate count'), 10) || 0 };
  },
  wine_enthusiast(row, H) {
    const title = G(row, H, 'title'); if (!title) return null;
    const u = usd(G(row, H, 'price')); if (!u) return null;
    const variety = G(row, H, 'variety'), prov = G(row, H, 'province');
    const txt = variety + ' ' + title + ' ' + G(row, H, 'description');
    const notes = [variety, G(row, H, 'region_1') || prov].filter(Boolean);
    return { name: title.replace(/\s*\(.*\)\s*$/, ''), country: G(row, H, 'country'), provs: [G(row, H, 'region_1'), prov], cat: 'wine', cl: clusterFor('wine', txt),
      abv: 13, price: krw(u), notes, _score: parseInt(G(row, H, 'points'), 10) || 0 };
  },
  whisky_meta(row, H) {
    const name = G(row, H, 'whisky'); if (!name) return null;
    const type = G(row, H, 'type'), clRaw = String(G(row, H, 'cluster')).trim().toLowerCase();
    const cl = /bourbon|rye/i.test(type) ? 'bourbon' : (/rum/i.test(type) ? 'rum' : (METACL[clRaw] || clusterFor('whisky', type + ' ' + name)));
    const band = (String(G(row, H, 'cost')).match(/\$/g) || []).length;
    return { name, country: G(row, H, 'country'), provs: [name.split(' ')[0]], cat: 'whisky', cl,
      abv: ABV_DEF.whisky, price: [0, 45000, 80000, 130000, 200000, 320000, 550000][band] || 100000,
      notes: [type || '위스키'].concat(clRaw ? ['클러스터 ' + clRaw.toUpperCase()] : []),
      _score: parseFloat(G(row, H, 'meta critic')) * (parseInt(G(row, H, '#'), 10) || 1) || 0 };
  },
};

function finalize(m: Mapped, kind: AdapterKind): NewBottle | null {
  const id = kind.slice(0, 2) + '-' + (++_n);
  const g = m.geo || geoFor(m.country, m.provs || []);
  if (!g) return null;
  const lat = g[0] + BU.hash(id, 0) * 1.6, lon = g[1] + BU.hash(id, 1) * 1.6;
  const pos = BU.ll(lat, lon).map((v) => +v.toFixed(3));
  if (!BU.clusters[m.cl]) BU.clusters[m.cl] = { c: [0, 0, 0], s: 0, ko: EXTRA_CL[m.cl] || m.cl };
  return { id, ko: m.name, names: { n: m.name }, en: (m.country || '') + (m.provs && m.provs[1] ? ' · ' + m.provs[1] : ''), cat: m.cat, cl: m.cl,
    abv: m.abv || ABV_DEF[m.cat] || 40, price: m.price, notes: m.notes && m.notes.length ? m.notes : ['—'],
    lbl: false, pos, country: null, get subKo() { return BU.cats[m.cat].ko + ' · ' + BU.clusters[m.cl].ko; }, hero: null,
    delta: +(BU.hash(id, 9) * 7).toFixed(1), src: kind };
}

export const adapter = {
  parseCSV,
  ingest(kind: AdapterKind, data: unknown, opts?: { limit?: number }): IngestResult {
    const o = opts || {};
    if (kind === 'bjcp') {
      const tree = (typeof data === 'string' ? JSON.parse(data) : data) as BjcpCategory[] | null;
      let nStyles = 0; (tree || []).forEach((c) => { nStyles += (c.styles || []).length; });
      BUx.bjcp = { categories: (tree || []).length, styles: nStyles, tree };
      return { kind, categories: BUx.bjcp.categories, styles: nStyles };
    }
    const rows = parseCSV(typeof data === 'string' ? data : '');
    if (rows.length < 2) return { kind, added: 0, skipped: 0, error: 'empty' };
    const H = headIdx(rows[0]);
    if (kind === 'breweries') {
      const idx: Record<string, [number, number]> = {};
      let n = 0;
      for (let i = 1; i < rows.length; i++) {
        const la = parseFloat(G(rows[i], H, 'latitude')), lo = parseFloat(G(rows[i], H, 'longitude'));
        const nm = G(rows[i], H, 'name').trim().toLowerCase();
        if (nm && isFinite(la) && isFinite(lo)) { idx[nm] = [la, lo]; n++; }
      }
      BUx._brewIdx = idx;
      return { kind, indexed: n, note: '이후 wikiliq_beer ingest 시 브랜드/이름 일치 행이 양조장 좌표로 보강됨' };
    }
    const map: Mapper | undefined = MAPPERS[kind];
    if (!map) return { kind, error: 'unknown kind' };
    const recs: Mapped[] = [];
    for (let r = 1; r < rows.length; r++) { const m = map(rows[r], H); if (m) recs.push(m); }
    recs.sort((a, b) => b._score - a._score);
    const limit = o.limit || 800;
    let added = 0, skipped = recs.length ? rows.length - 1 - Math.min(recs.length, limit) : rows.length - 1;
    recs.slice(0, limit).forEach((m) => {
      const rec = finalize(m, kind);
      if (rec) { BU.add(rec as Bottle); added++; } else skipped++;
    });
    bus.emit('bu-data-updated');
    return { kind, added, skipped, total: BU.list.length };
  },
  clear(): { total: number } {
    BU.clearAdded();
    bus.emit('bu-data-updated');
    return { total: BU.list.length };
  },
};

// 레퍼런스 호환: BU.adapter.ingest(...) 형태로도 쓸 수 있게 BU에 주입 (bottles.ts 무수정)
export function installAdapter(): typeof adapter {
  BUx.adapter = adapter;
  return adapter;
}
