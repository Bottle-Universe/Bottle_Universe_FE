// bottles.ts — Bottle Universe 시드(데모) 데이터. price/delta/hero.delta 등은 비활성 필드로 UI에 표시하지 않음(가짜 시세·감정 제거).
export type Cat = 'sake' | 'wine' | 'beer' | 'whisky';

export interface Hero { delta: number; radar: number[]; body: string }
// 시음 레코드 — 시드/데이터셋 공통. iso=원산지 국가(world-atlas 숫자 id). 지구본 집계·별자리·과제에 사용.
// at = 시음 기록 시각(ms) — 일일 과제 판정용.
// sub(주종_원문)·rg(원산지_지역)·desc(설명=소개)·src(출처)는 CSV 실데이터 — 도감 바틀 소개 구성용(등록 시 저장)
export interface TastedRecord {
  id: string; iso: string | null; cat: Cat; cl: string; abv: number | null; n: string; at?: number;
  sub?: string | null; rg?: string | null; desc?: string | null; src?: string | null;
  fpos?: number[] | null; // 백엔드 향미 좌표(있으면). 별자리 배치에 사용, 없으면 계열 중심 폴백
  radar?: number[] | null; // 향미 육각 레이더 (main)
}
export interface Bottle {
  id: string; ko: string; en: string; cat: Cat; cl: string;
  abv: number; price: number; notes: string[]; lbl: boolean;
  pos: number[]; fpos: number[]; country: string | null;
  subKo: string; hero: Hero | null; delta: number;
  src?: string; // 'dataset' = 도감(데이터셋) 바틀 플래그
  desc?: string; region?: string; source?: string; // CSV 실데이터 소개 필드
  radar?: number[]; // 향미 육각 [과일,꽃,오크,스파이스,스모크,단맛] 0~5 (데이터셋 바틀; 시드는 hero.radar)
}

const CATS: Record<Cat, { ko: string; plate: string; color: string }> = {
  sake: { ko: 'Sake', plate: 'C', color: '#7dd8e8' },
  wine: { ko: 'Wine', plate: 'M', color: '#e57fae' },
  beer: { ko: 'Beer', plate: 'Y', color: '#f0c96a' },
  whisky: { ko: 'Whisky', plate: 'K', color: '#eef0fa' },
};

const CL: Record<string, { c: number[]; s: number; ko: string }> = {
  sherry: { c: [2.3, 0.5, 0.3], s: 1.0, ko: 'Sherry cask' },
  peat: { c: [4.3, -1.1, -1.4], s: 0.9, ko: 'Peat · Smoky' },
  light: { c: [1.6, -0.3, -1.7], s: 1.0, ko: 'Light · Fruity' },
  bourbon: { c: [2.6, -1.7, 1.7], s: 0.8, ko: 'Bourbon · American oak' },
  belgian: { c: [0.9, 1.7, 1.1], s: 0.8, ko: 'Belgian ale' },
  hoppy: { c: [-0.9, 2.6, 2.2], s: 0.7, ko: 'Hoppy · IPA' },
  stout: { c: [2.2, -0.4, 2.9], s: 0.7, ko: 'Stout · Barrel-aged' },
  ginjo: { c: [-3.7, 0.9, -0.9], s: 0.8, ko: 'Daiginjo · Ginjo' },
  junmai: { c: [-2.9, -0.7, 0.2], s: 0.6, ko: 'Junmai' },
  white: { c: [-2.4, 1.9, -1.9], s: 0.7, ko: 'White · Mineral' },
  red: { c: [0.6, -2.4, -0.5], s: 0.8, ko: 'Red · Full-bodied' },
  spark: { c: [-1.9, 2.7, -1.6], s: 0.6, ko: 'Sparkling · Aromatic' },
  // 데이터셋 확장 계열 (data-adapter clusterFor)
  lager: { c: [0.2, 1.0, 0.4], s: 0.7, ko: 'Lager · Pilsner' },
  rum: { c: [3.2, 0.2, 2.0], s: 0.8, ko: 'Rum · Molasses' },
  gin: { c: [-1.5, 2.2, -0.5], s: 0.7, ko: 'Gin · Botanical' },
  agave: { c: [3.6, -0.8, 0.6], s: 0.8, ko: 'Agave · Tequila' },
  vodka: { c: [0, 0, 0], s: 0.5, ko: 'Vodka · Neutral' },
  liqueur: { c: [1.0, 1.5, 2.4], s: 0.8, ko: 'Liqueur · Sweet' },
  brandy: { c: [2.8, -0.4, -0.6], s: 0.8, ko: 'Brandy · Cognac' },
};

// [id, ko, en, cat, cluster, abv, price(KRW), notes, label3D?]
type Row = [string, string, string, Cat, string, number, number, string, number?];
const ROWS: Row[] = [
  ['kv-vinho', 'Kavalan Solist Vinho Barrique', 'Kavalan Solist Vinho Barrique', 'whisky', 'sherry', 58.6, 385000, 'Sherry·dried plum·dark chocolate', 1],
  ['kv-sherry', 'Kavalan Solist Sherry Cask', 'Kavalan Solist Sherry Cask', 'whisky', 'sherry', 57.8, 428000, 'Sherry·raisin·walnut'],
  ['mc12', 'Macallan 12 Sherry Oak', 'Macallan 12 Sherry Oak', 'whisky', 'sherry', 43, 118000, 'Sherry·vanilla·ginger'],
  ['mc18', 'Macallan 18 Sherry Oak', 'Macallan 18 Sherry Oak', 'whisky', 'sherry', 43, 549000, 'Sherry·orange peel·cinnamon'],
  ['gd12', 'GlenDronach 12', 'GlenDronach 12', 'whisky', 'sherry', 43, 89000, 'Sherry·plum·cocoa'],
  ['gf105', 'Glenfarclas 105', 'Glenfarclas 105', 'whisky', 'sherry', 60, 112000, 'Sherry·spice·caramel'],
  ['abunadh', "Aberlour A'bunadh", "Aberlour A'bunadh", 'whisky', 'sherry', 60.9, 135000, 'Sherry·cherry·dark chocolate'],
  ['bv12', 'Balvenie DoubleWood 12', 'Balvenie DoubleWood 12', 'whisky', 'sherry', 40, 98000, 'Honey·vanilla·sherry finish'],
  ['ga12', 'GlenAllachie 12', 'GlenAllachie 12', 'whisky', 'sherry', 46, 96000, 'Sherry·butterscotch·prune'],
  ['ad10', 'Ardbeg 10', 'Ardbeg 10', 'whisky', 'peat', 46, 95000, 'Peat·tar·lemon', 1],
  ['lp10', 'Laphroaig 10', 'Laphroaig 10', 'whisky', 'peat', 43, 92000, 'Peat·iodine·vanilla'],
  ['lg16', 'Lagavulin 16', 'Lagavulin 16', 'whisky', 'peat', 43, 158000, 'Peat·sherry·seaweed'],
  ['tk10', 'Talisker 10', 'Talisker 10', 'whisky', 'peat', 45.8, 99000, 'Peat·pepper·sea salt'],
  ['bm12', 'Bowmore 12', 'Bowmore 12', 'whisky', 'peat', 40, 78000, 'Peat·honey·lemon'],
  ['ci12', 'Caol Ila 12', 'Caol Ila 12', 'whisky', 'peat', 43, 105000, 'Peat·fruit·olive'],
  ['ym12', 'Yamazaki 12', 'Yamazaki 12', 'whisky', 'light', 43, 249000, 'Mizunara·honey·citrus', 1],
  ['hibiki', 'Hibiki Japanese Harmony', 'Hibiki Japanese Harmony', 'whisky', 'light', 43, 139000, 'Honey·orange·sandalwood'],
  ['hk12', 'Hakushu 12', 'Hakushu 12', 'whisky', 'light', 43, 225000, 'Herbs·mint·light peat'],
  ['gfd12', 'Glenfiddich 12', 'Glenfiddich 12', 'whisky', 'light', 40, 65000, 'Pear·apple·oak'],
  ['gl12', 'Glenlivet 12', 'Glenlivet 12', 'whisky', 'light', 40, 62000, 'Apple·honey·floral'],
  ['jwblack', 'Johnnie Walker Black', 'Johnnie Walker Black', 'whisky', 'light', 40, 42000, 'Smoke·vanilla·dried fruit'],
  ['bt17', "Ballantine's 17", "Ballantine's 17", 'whisky', 'light', 40, 98000, 'Cream·oak·floral'],
  ['btrace', 'Buffalo Trace', 'Buffalo Trace', 'whisky', 'bourbon', 45, 55000, 'Vanilla·caramel·mint'],
  ['makers', "Maker's Mark", "Maker's Mark", 'whisky', 'bourbon', 45, 52000, 'Caramel·wheat·vanilla'],
  ['wt101', 'Wild Turkey 101', 'Wild Turkey 101', 'whisky', 'bourbon', 50.5, 58000, 'Oak·honey·spice'],
  ['woodford', 'Woodford Reserve', 'Woodford Reserve', 'whisky', 'bourbon', 43.2, 68000, 'Toffee·nuts·spice'],
  ['er10', 'Eagle Rare 10', 'Eagle Rare 10', 'whisky', 'bourbon', 45, 89000, 'Oak·cocoa·orange'],
  ['dl-tremens', 'Delirium Tremens', 'Delirium Tremens', 'beer', 'belgian', 8.5, 6900, 'Esters·pear·spicy yeast', 1],
  ['duvel', 'Duvel', 'Duvel', 'beer', 'belgian', 8.5, 5500, 'Esters·pear·dry'],
  ['chimay', 'Chimay Blue', 'Chimay Blue', 'beer', 'belgian', 9, 6800, 'Raisin·caramel·yeast'],
  ['rochefort', 'Rochefort 10', 'Rochefort 10', 'beer', 'belgian', 11.3, 8900, 'Fig·dark fruit·cocoa'],
  ['westmalle', 'Westmalle Tripel', 'Westmalle Tripel', 'beer', 'belgian', 9.5, 7200, 'Banana·clove·honey'],
  ['chouffe', 'La Chouffe', 'La Chouffe', 'beer', 'belgian', 8, 5900, 'Coriander·peach·yeast'],
  ['gipa', 'Goose Island IPA', 'Goose Island IPA', 'beer', 'hoppy', 5.9, 4500, 'Citrus hops·caramel malt'],
  ['sculpin', 'Ballast Point Sculpin', 'Ballast Point Sculpin', 'beer', 'hoppy', 7, 6500, 'Grapefruit·mango·piney hops'],
  ['hazy', 'Hazy Little Thing', 'Hazy Little Thing', 'beer', 'hoppy', 6.7, 5200, 'Tropical fruit·hazy·juicy'],
  ['guinness', 'Guinness Draught', 'Guinness Draught', 'beer', 'stout', 4.2, 4200, 'Roasted malt·coffee·cream', 1],
  ['bcbs', 'Bourbon County Stout', 'Bourbon County Brand Stout', 'beer', 'stout', 14.3, 19000, 'Bourbon barrel·fudge·vanilla'],
  ['kbs', 'Founders KBS', 'Founders KBS', 'beer', 'stout', 12, 15000, 'Coffee·chocolate·barrel'],
  ['dassai23', 'Dassai 23', 'Dassai 23 Junmai Daiginjo', 'sake', 'ginjo', 16, 118000, 'Melon·pear·clean finish', 1],
  ['dassai39', 'Dassai 39', 'Dassai 39 Junmai Daiginjo', 'sake', 'ginjo', 16, 62000, 'Apple·rice sweetness·clean'],
  ['juyondai', 'Juyondai Honmaru', 'Juyondai Honmaru', 'sake', 'ginjo', 15, 320000, 'White peach·umami·silky'],
  ['kubota', 'Kubota Manju', 'Kubota Manju', 'sake', 'ginjo', 15.6, 98000, 'Subtle melon·dry·smooth'],
  ['denshu', 'Denshu Junmai Ginjo', 'Denshu Junmai Ginjo', 'sake', 'ginjo', 16, 89000, 'Green apple·mineral·clean'],
  ['nabeshima', 'Nabeshima Junmai', 'Nabeshima Junmai', 'sake', 'junmai', 15, 68000, 'Umami·grain·acidity'],
  ['tatenokawa', 'Tatenokawa Junmai', 'Tatenokawa Junmai', 'sake', 'junmai', 15, 72000, 'Rice·quiet sweetness·clean'],
  ['mizubasho', 'Mizubasho Junmai', 'Mizubasho Junmai', 'sake', 'junmai', 15, 58000, 'Rice·creamy·light'],
  ['cloudybay', 'Cloudy Bay Sauvignon Blanc', 'Cloudy Bay Sauvignon Blanc', 'wine', 'white', 13, 45000, 'Gooseberry·lime·herbs', 1],
  ['chablis', 'William Fèvre Chablis', 'William Fèvre Chablis', 'wine', 'white', 12.5, 52000, 'Mineral·lemon·oyster shell'],
  ['loosen', 'Dr. Loosen Riesling', 'Dr. Loosen Riesling', 'wine', 'white', 8.5, 38000, 'Lime·peach·off-dry'],
  ['sancerre', 'Henri Bourgeois Sancerre', 'Henri Bourgeois Sancerre', 'wine', 'white', 13, 58000, 'Citrus·flint·herbs'],
  ['opusone', 'Opus One', 'Opus One 2019', 'wine', 'red', 14.5, 590000, 'Cassis·cedar·velvet tannin', 1],
  ['caymus', 'Caymus Cabernet', 'Caymus Cabernet Sauvignon', 'wine', 'red', 14.6, 128000, 'Dark berry·vanilla·cocoa'],
  ['barolo', 'Barolo Riserva', 'Barolo Riserva', 'wine', 'red', 14, 95000, 'Rose·tar·cherry'],
  ['penfolds', 'Penfolds Bin 389', 'Penfolds Bin 389', 'wine', 'red', 14.5, 110000, 'Blackberry·mocha·oak'],
  ['dom', 'Dom Pérignon 2013', 'Dom Pérignon 2013', 'wine', 'spark', 12.5, 320000, 'Brioche·citrus·mineral'],
  ['moscato', "Moscato d'Asti", "Moscato d'Asti", 'wine', 'spark', 5.5, 25000, 'Peach·honey·crisp bubbles'],
];

const HERO: Record<string, Hero> = {
  'kv-vinho': { delta: 4.2, radar: [4.5, 2, 4.5, 3.5, 1, 4.2], body: 'Cask-strength spirit matured in re-toasted wine barriques. Dark red fruit, dark chocolate, and dense cask-strength texture.' },
  'dl-tremens': { delta: 0.8, radar: [4.6, 3, 0.8, 3.4, 0.4, 3.2], body: 'A showcase of complex esters brushing up against the sherry-cask whisky cluster — where category boundaries blur.' },
  ym12: { delta: 2.1, radar: [3.4, 3.2, 4, 2.4, 1.4, 3], body: 'Sandalwood and spice notes from Mizunara oak. The defining benchmark of Japanese single malt.' },
  dassai23: { delta: 1.4, radar: [3.4, 4.2, 0.6, 0.8, 0, 3], body: 'Rice polished to 23% for an extremely clean profile — the "clean" pole of the flavor universe.' },
};

function hash(s: string, n: number): number {
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); }
  x ^= n * 2654435761; x >>>= 0;
  return (x % 1000) / 1000 - 0.5;
}

// 국가 배정 — world-atlas countries의 ISO 숫자 id 기준
const CO: Record<string, string[]> = {
  '158': ['kv-vinho', 'kv-sherry'],
  '826': ['mc12', 'mc18', 'gd12', 'gf105', 'abunadh', 'bv12', 'ga12', 'ad10', 'lp10', 'lg16', 'tk10', 'bm12', 'ci12', 'gfd12', 'gl12', 'jwblack', 'bt17'],
  '392': ['ym12', 'hibiki', 'hk12', 'dassai23', 'dassai39', 'juyondai', 'kubota', 'denshu', 'nabeshima', 'tatenokawa', 'mizubasho'],
  '840': ['btrace', 'makers', 'wt101', 'woodford', 'er10', 'gipa', 'sculpin', 'hazy', 'bcbs', 'kbs', 'opusone', 'caymus'],
  '56': ['dl-tremens', 'duvel', 'chimay', 'rochefort', 'westmalle', 'chouffe'],
  '372': ['guinness'], '554': ['cloudybay'],
  '250': ['chablis', 'sancerre', 'dom'], '276': ['loosen'],
  '380': ['barolo', 'moscato'], '36': ['penfolds'],
};

const C_KO: Record<string, string> = { '158': 'Taiwan', '826': 'United Kingdom', '392': 'Japan', '840': 'United States', '56': 'Belgium', '372': 'Ireland', '554': 'New Zealand', '250': 'France', '276': 'Germany', '380': 'Italy', '36': 'Australia' };

const CBY: Record<string, string> = {};
Object.keys(CO).forEach((c) => { CO[c].forEach((id) => { CBY[id] = c; }); });

// 시음 기록 — 첫 접속엔 비어 있음(별자리 텅 빔·지구본 ??? 핀). 계정별로 DB에서 로드해 채움.
// 시드 바틀과 도감(데이터셋) 바틀을 함께 담기 위해 레코드로 관리 — 국가별 집계·별자리 렌더에 사용.
const drunkSet = new Set<string>();
const tastedRecs = new Map<string, TastedRecord>();

const R = 2.27; // 코어 구 표면 반지름

// 실제 원산지 좌표 [lat, lon] — 증류소/양조장/와이너리 소재지 기준
const LL: Record<string, [number, number]> = {
  'kv-vinho': [24.75, 121.75], 'kv-sherry': [24.75, 121.75],
  mc12: [57.48, -3.2], mc18: [57.48, -3.2], gd12: [57.51, -2.62], gf105: [57.4, -3.31],
  abunadh: [57.47, -3.23], bv12: [57.45, -3.13], ga12: [57.4, -3.2],
  ad10: [55.64, -6.1], lp10: [55.63, -6.15], lg16: [55.63, -6.13], tk10: [57.3, -6.35],
  bm12: [55.76, -6.29], ci12: [55.85, -6.11],
  ym12: [34.89, 135.67], hibiki: [34.7, 135.5], hk12: [35.83, 138.35],
  gfd12: [57.46, -3.12], gl12: [57.34, -3.35], jwblack: [55.61, -4.5], bt17: [55.95, -4.57],
  btrace: [38.2, -84.87], makers: [37.65, -85.35], wt101: [38.03, -84.9], woodford: [38.05, -84.73], er10: [38.19, -84.88],
  'dl-tremens': [50.99, 3.8], duvel: [51.07, 4.28], chimay: [50.05, 4.32], rochefort: [50.16, 5.22],
  westmalle: [51.3, 4.68], chouffe: [50.13, 5.58],
  gipa: [41.88, -87.65], sculpin: [32.7, -117.2], hazy: [39.73, -121.84],
  guinness: [53.34, -6.29], bcbs: [41.87, -87.66], kbs: [42.96, -85.67],
  dassai23: [34.17, 132.18], dassai39: [34.17, 132.18], juyondai: [38.4, 140.1], kubota: [37.46, 138.86],
  denshu: [40.82, 140.74], nabeshima: [33.18, 130.02], tatenokawa: [38.85, 139.9], mizubasho: [36.8, 139.1],
  cloudybay: [-41.5, 173.9], chablis: [47.8, 3.8], loosen: [49.92, 7.07], sancerre: [47.33, 2.83],
  opusone: [38.44, -122.4], caymus: [38.46, -122.42], barolo: [44.61, 7.94], penfolds: [-34.5, 138.95],
  dom: [49.04, 3.96], moscato: [44.9, 8.2],
};

// three.js SphereGeometry UV와 일치하는 위경도→3D 변환 (텍스처 지도와 정렬)
function llPos(lat: number, lon: number): [number, number, number] {
  const la = (lat * Math.PI) / 180;
  const lo = (lon * Math.PI) / 180;
  return [R * Math.cos(la) * Math.cos(lo), R * Math.sin(la), -R * Math.cos(la) * Math.sin(lo)];
}

const list: Bottle[] = ROWS.map((r) => {
  const cl = CL[r[4]];
  const g = LL[r[0]] || [0, 0];
  // 동일 지역 밀집 병합 방지용 미세 오프셋(±0.5°, 결정적) — 원산지 좌표 기반
  const lat = g[0] + hash(r[0], 0);
  const lon = g[1] + hash(r[0], 1);
  const pos = llPos(lat, lon).map((v) => +v.toFixed(3));
  // 향미 임베딩 좌표 — 클러스터 중심(CL.c) + 결정적 지터, 큐브(±4.4)에 분포
  const fp = [0, 1, 2].map((ax) => {
    const v = cl.c[ax] * 1.25 + hash(r[0], 3 + ax) * 2.3 * cl.s;
    return +Math.max(-4.4, Math.min(4.4, v)).toFixed(3);
  });
  const hero = HERO[r[0]] || null;
  return {
    id: r[0], ko: r[1], en: r[2], cat: r[3], cl: r[4], abv: r[5], price: r[6],
    notes: r[7].split('·'), lbl: !!r[8], pos, fpos: fp, country: CBY[r[0]] || null,
    subKo: CATS[r[3]].ko + ' · ' + cl.ko, hero,
    delta: hero ? hero.delta : +(hash(r[0], 9) * 7).toFixed(1),
  };
});

const byId: Record<string, Bottle> = {};
list.forEach((b) => { byId[b.id] = b; });

// 시음 레코드 → 표시용 Bottle. 데이터셋(도감) 바틀은 seed 목록에 없어 카드·상세에서 이걸로 폴백.
// pos/fpos는 UI에서 쓰지 않아 더미 — 3D 엔진은 자체 _byId로 실제 좌표를 계산한다.
function recordToBottle(r: TastedRecord): Bottle {
  const cl = CL[r.cl];
  return {
    id: r.id, ko: r.n, en: r.sub || '', cat: r.cat, cl: r.cl, abv: r.abv ?? 0,
    price: 0, notes: [], lbl: true, pos: [0, 0, 0], fpos: [0, 0, 0],
    country: r.iso, subKo: CATS[r.cat].ko + (cl ? ' · ' + cl.ko : ''), hero: null, delta: 0, src: 'dataset',
    desc: r.desc || undefined, region: r.rg || undefined, source: r.src || undefined,
    radar: r.radar && r.radar.length === 6 ? r.radar : undefined,
  };
}

export interface Neighbor { id: string; dist: number; cross: boolean }

function near(id: string, k?: number): Neighbor[] {
  const b = byId[id];
  if (!b) return [];
  const all = list
    .filter((o) => o.id !== id)
    .map((o) => {
      const fb = b.fpos || b.pos;
      const fo = o.fpos || o.pos;
      return { id: o.id, dist: Math.hypot(fo[0] - fb[0], fo[1] - fb[1], fo[2] - fb[2]), cross: byId[o.id].cat !== b.cat };
    })
    .sort((a, c) => a.dist - c.dist);
  const top = all.slice(0, k || 3);
  // 주종 경계 스토리: top-k가 전부 동일 주종이면 가장 가까운 타 주종 바틀을 마지막 자리에 노출
  if (top.length && !top.some((n) => n.cross)) {
    const cx = all.find((n) => n.cross);
    if (cx) top[top.length - 1] = cx;
  }
  return top;
}

export const BU = {
  cats: CATS,
  clusters: CL,
  list,
  near,
  countries: C_KO,
  drunk: drunkSet,
  stats(hidden?: Set<string>): Record<string, { total: number; drunk: number }> {
    const m: Record<string, { total: number; drunk: number }> = {};
    list.forEach((b) => {
      if (!b.country || (hidden && hidden.has(b.id))) return;
      const s = m[b.country] || (m[b.country] = { total: 0, drunk: 0 });
      s.total++;
      if (drunkSet.has(b.id)) s.drunk++;
    });
    return m;
  },
  get(id: string): Bottle | undefined { return byId[id]; },
  getTasted(id: string): TastedRecord | undefined { return tastedRecs.get(id); },
  // seed 또는 시음한 데이터셋 바틀을 표시용 Bottle로 반환 — 카드/상세가 등록된 도감 바틀도 다룰 수 있게.
  resolve(id: string): Bottle | undefined {
    if (byId[id]) return byId[id];
    const r = tastedRecs.get(id);
    return r ? recordToBottle(r) : undefined;
  },
  // 도감 시트의 바틀(DogamBottle+iso, 시음 여부 무관)을 표시용 Bottle로 — 미시음 상세 접속용.
  dogamToBottle(b: { id: string; n: string; cat: Cat; cl: string; abv: number | null; rg?: string | null; sub?: string | null; desc?: string | null; src?: string | null; radar?: number[] | null }, iso: string): Bottle {
    return recordToBottle({ id: b.id, iso, cat: b.cat, cl: b.cl, abv: b.abv, n: b.n, sub: b.sub ?? null, rg: b.rg ?? null, desc: b.desc ?? null, src: b.src ?? null, radar: b.radar ?? null });
  },
  add(rec: Bottle) {
    if (!rec.fpos) {
      const c = CL[rec.cl];
      rec.fpos = [0, 1, 2].map((ax) => {
        const v = (c ? c.c[ax] * 1.25 : hash(rec.id, 6 + ax) * 8.2) + hash(rec.id, 3 + ax) * 2.3 * (c ? c.s : 1);
        return Math.max(-4.4, Math.min(4.4, v));
      });
    }
    list.push(rec); byId[rec.id] = rec;
  },
  clearAdded() {
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].src) { delete byId[list[i].id]; list.splice(i, 1); }
    }
  },
  // 계정 전환 시 시음 기록 교체 (DB → 메모리). 파생 뷰는 bu-data-updated로 재구성.
  resetDrunk(ids: string[]) { drunkSet.clear(); ids.forEach((id) => drunkSet.add(id)); },
  // 시음 레코드 교체/추가 — drunk Set과 국가별 집계를 함께 갱신
  resetTasted(recs: TastedRecord[]) {
    drunkSet.clear(); tastedRecs.clear();
    recs.forEach((r) => { drunkSet.add(r.id); tastedRecs.set(r.id, r); });
  },
  addTastedRec(r: TastedRecord) { drunkSet.add(r.id); tastedRecs.set(r.id, r); },
  tastedList(): TastedRecord[] { return Array.from(tastedRecs.values()); },
  // 국가(iso) → 시음 개수 — 지구본 진행률 색칠에 사용
  drunkByCountry(): Record<string, number> {
    const m: Record<string, number> = {};
    tastedRecs.forEach((r) => { if (r.iso) m[r.iso] = (m[r.iso] || 0) + 1; });
    return m;
  },
  ll: llPos,
  hash,
  R,
  fmt(n: number): string { return '₩' + (n || 0).toLocaleString('ko-KR'); },
};

export type BUType = typeof BU;
