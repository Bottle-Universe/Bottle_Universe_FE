// geocode-regions.js — 원산지_지역(rg) → 좌표 가제티어(assets/dogam/regions.json) 생성.
// 하이브리드: 고volume/유명 산지는 수작업(정확), 롱테일은 Nominatim 지오코딩(국경 bbox 검증).
// 키: "<iso>|<region>" → [lat, lon]. 실행: node scripts/geocode-regions.js  (Node PATH 필요, 네트워크)
const fs = require('fs');
const path = require('path');
const { feature: topoFeature } = require('topojson-client');

const CSV = path.resolve(__dirname, '..', '..', '주류_통합_데이터셋_최종완성.csv');
const OUT = path.resolve(__dirname, '..', 'assets', 'dogam', 'regions.json');
const WORLD = require('../assets/countries-50m.json');

// build-dogam.js의 CO 맵 재사용 (한글/ISO2 국가명 → ISO 숫자 id)
const bd = fs.readFileSync(path.resolve(__dirname, 'build-dogam.js'), 'utf8');
const CO = eval('(' + bd.match(/const CO = (\{[\s\S]*?\});/)[1] + ')');

// ── 미국 주 중심 좌표 (전체명 + 2글자 약어 둘 다 CSV에 등장) ──
const US = {
  Alabama: [32.8, -86.8, 'AL'], Alaska: [64.2, -152.0, 'AK'], Arizona: [34.2, -111.7, 'AZ'], Arkansas: [34.9, -92.4, 'AR'],
  California: [37.2, -119.4, 'CA'], Colorado: [39.0, -105.5, 'CO'], Connecticut: [41.6, -72.7, 'CT'], Delaware: [39.0, -75.5, 'DE'],
  Florida: [28.6, -82.4, 'FL'], Georgia: [32.6, -83.4, 'GA'], Hawaii: [20.7, -156.3, 'HI'], Idaho: [44.4, -114.6, 'ID'],
  Illinois: [40.0, -89.2, 'IL'], Indiana: [39.9, -86.3, 'IN'], Iowa: [42.0, -93.5, 'IA'], Kansas: [38.5, -98.4, 'KS'],
  Kentucky: [37.5, -85.3, 'KY'], Louisiana: [31.0, -92.0, 'LA'], Maine: [45.4, -69.2, 'ME'], Maryland: [39.0, -76.8, 'MD'],
  Massachusetts: [42.3, -71.8, 'MA'], Michigan: [44.3, -85.4, 'MI'], Minnesota: [46.3, -94.3, 'MN'], Mississippi: [32.7, -89.7, 'MS'],
  Missouri: [38.4, -92.5, 'MO'], Montana: [47.0, -109.6, 'MT'], Nebraska: [41.5, -99.8, 'NE'], Nevada: [39.3, -116.6, 'NV'],
  'New Hampshire': [43.7, -71.6, 'NH'], 'New Jersey': [40.1, -74.7, 'NJ'], 'New Mexico': [34.4, -106.1, 'NM'], 'New York': [42.9, -75.5, 'NY'],
  'North Carolina': [35.6, -79.4, 'NC'], 'North Dakota': [47.4, -100.5, 'ND'], Ohio: [40.3, -82.8, 'OH'], Oklahoma: [35.6, -97.5, 'OK'],
  Oregon: [44.0, -120.5, 'OR'], Pennsylvania: [40.9, -77.8, 'PA'], 'Rhode Island': [41.7, -71.5, 'RI'], 'South Carolina': [33.9, -80.9, 'SC'],
  'South Dakota': [44.4, -100.2, 'SD'], Tennessee: [35.9, -86.4, 'TN'], Texas: [31.5, -99.3, 'TX'], Utah: [39.3, -111.7, 'UT'],
  Vermont: [44.1, -72.7, 'VT'], Virginia: [37.5, -78.9, 'VA'], Washington: [47.4, -120.4, 'WA'], 'West Virginia': [38.6, -80.6, 'WV'],
  Wisconsin: [44.6, -89.9, 'WI'], Wyoming: [43.0, -107.5, 'WY'], 'Washington, D.C.': [38.9, -77.0, 'DC'],
};

// ── 수작업 가제티어 (유명 산지 + 지오코딩 오매칭 + 모호 그룹 라벨) ──
const MANUAL = {};
// 미국 주 (전체명 + 약어)
for (const [name, v] of Object.entries(US)) { MANUAL['840|' + name] = [v[0], v[1]]; MANUAL['840|' + v[2]] = [v[0], v[1]]; }
Object.assign(MANUAL, {
  // 프랑스(250)
  '250|Bordeaux': [44.84, -0.58], '250|Burgundy': [47.05, 4.65], '250|Alsace': [48.3, 7.4], '250|Loire Valley': [47.4, 0.7],
  '250|Champagne': [49.0, 4.0], '250|Provence': [43.7, 6.0], '250|Rhône Valley': [44.7, 4.8], '250|Beaujolais': [46.1, 4.65],
  '250|Languedoc-Roussillon': [43.5, 3.0], '250|Southwest France': [44.0, 0.6], '250|France Other': [46.6, 2.4],
  // 이탈리아(380)
  '380|Tuscany': [43.4, 11.1], '380|Piedmont': [44.9, 8.0], '380|Veneto': [45.5, 11.8], '380|Sicily & Sardinia': [37.6, 14.0],
  '380|Northeastern Italy': [45.8, 12.0], '380|Southern Italy': [40.5, 16.0], '380|Central Italy': [42.8, 12.5], '380|Northern Italy': [45.4, 9.2],
  // 스페인(724)
  '724|Northern Spain': [42.5, -2.5], '724|Catalonia': [41.8, 1.6], '724|Central Spain': [39.6, -3.5], '724|Southern Spain': [37.4, -4.8],
  // 포르투갈(620)
  '620|Douro': [41.1, -7.5], '620|Alentejano': [38.5, -7.9], '620|Tejo': [39.3, -8.5], '620|Port': [41.1, -7.5], '620|Lisboa': [39.0, -9.0],
  // 독일(276)
  '276|Mosel': [49.9, 7.0], '276|Rheingau': [50.0, 8.0], '276|Pfalz': [49.4, 8.1],
  // 아르헨티나(032)
  '032|Mendoza Province': [-32.9, -68.8], '032|Other': [-33.5, -66.0], '032|Mendoza': [-32.9, -68.8],
  // 호주(036) / 뉴질랜드(554)
  '036|South Australia': [-34.9, 138.7], '036|Victoria': [-37.0, 144.5], '036|New South Wales': [-33.5, 149.5], '036|Western Australia': [-33.9, 115.6],
  '554|Marlborough': [-41.5, 173.9], '554|Hawke’s Bay': [-39.6, 176.8], '554|Central Otago': [-45.0, 169.2],
  // 칠레(152)
  '152|Colchagua Valley': [-34.6, -71.4], '152|Maipo Valley': [-33.7, -70.8], '152|Casablanca Valley': [-33.3, -71.4],
  '152|Aconcagua Valley': [-32.8, -70.9], '152|Rapel Valley': [-34.4, -71.5],
  // 오스트리아(040)
  '040|Burgenland': [47.6, 16.5], '040|Niederösterreich': [48.3, 15.7], '040|Steiermark': [46.9, 15.4],
  // 캐나다(124)
  '124|ON': [50.0, -85.0], '124|Ontario': [50.0, -85.0], '124|BC': [53.7, -124.5], '124|British Columbia': [53.7, -124.5],
  '124|QC': [52.0, -72.0], '124|Quebec': [52.0, -72.0], '124|NS': [45.0, -63.0], '124|Nova Scotia': [45.0, -63.0],
  // 영국(826) 위스키 지역 (한글 표기)
  '826|스페이사이드': [57.5, -3.2], '826|하이랜드': [57.0, -4.5], '826|아일라': [55.77, -6.2], '826|로우랜드': [55.6, -3.8], '826|로랜드': [55.6, -3.8],
  '826|캠벨타운': [55.43, -5.6], '826|아일랜즈': [57.3, -6.2], '826|아일랜드': [57.3, -6.2],
  // 미국(840) 한글 표기 보완
  '840|켄터키': [37.5, -85.3],
  // 프랑스(250) 한글 표기 보완
  '250|그랑드 샹파뉴': [45.6, -0.3], '250|칼바도스': [49.0, -0.1],
});
// 일본(392) 도도부현 — CSV가 한글 표기라 지오코더가 스킵 → 수작업 좌표(현 중심)
const JP = {
  니가타현: [37.5, 138.9], 나가노현: [36.1, 138.1], 후쿠시마현: [37.4, 140.3], 야마가타현: [38.5, 140.1], 효고현: [35.0, 134.9],
  교토부: [35.3, 135.4], 아키타현: [39.7, 140.4], 후쿠오카현: [33.5, 130.6], 미야기현: [38.4, 140.9], 이시카와현: [36.8, 136.8],
  기후현: [35.8, 137.0], 히로시마현: [34.6, 132.8], 이바라키현: [36.3, 140.3], 아이치현: [35.0, 137.2], 아오모리현: [40.7, 140.7],
  군마현: [36.5, 138.9], 나라현: [34.3, 135.9], 시가현: [35.2, 136.1], 이와테현: [39.6, 141.3], 도치기현: [36.7, 139.8],
  후쿠이현: [35.9, 136.2], 미에현: [34.5, 136.4], 시즈오카현: [34.9, 138.4], 오카야마현: [34.9, 133.8], 지바현: [35.5, 140.2],
  사이타마현: [35.9, 139.4], 시마네현: [35.1, 132.6], 홋카이도: [43.3, 142.8], 사가현: [33.3, 130.1], 도야마현: [36.7, 137.2],
  야마구치현: [34.2, 131.5], 고치현: [33.5, 133.5], 가나가와현: [35.4, 139.3], 에히메현: [33.6, 132.8], 와카야마현: [33.9, 135.4],
  도쿄도: [35.7, 139.5], 오사카부: [34.6, 135.5], 돗토리현: [35.4, 133.8], 구마모토현: [32.6, 130.7], 나가사키현: [33.0, 129.9],
  오이타현: [33.2, 131.4], 가가와현: [34.2, 134.0], 야마나시현: [35.6, 138.6], 도쿠시마현: [34.0, 134.3], 미야자키현: [32.2, 131.4],
  가고시마현: [31.6, 130.6], 오키나와현: [26.5, 128.0],
};
for (const [name, v] of Object.entries(JP)) MANUAL['392|' + name] = v;

// ── 국가별 bbox (지오코딩 결과 국경 검증용) + 영문명 ──
const topo = WORLD.default || WORLD;
const fc = topoFeature(topo, topo.objects.countries);
const CBOX = {}; // iso → {en, box:[mnLo,mnLa,mxLo,mxLa]}
for (const f of fc.features) {
  if (!f.geometry) continue;
  let mnLo = 999, mxLo = -999, mnLa = 999, mxLa = -999;
  const walk = (a) => { if (typeof a[0] === 'number') { if (a[0] < mnLo) mnLo = a[0]; if (a[0] > mxLo) mxLo = a[0]; if (a[1] < mnLa) mnLa = a[1]; if (a[1] > mxLa) mxLa = a[1]; } else a.forEach(walk); };
  walk(f.geometry.coordinates);
  CBOX[String(f.id)] = { en: (f.properties && f.properties.name) || '', box: [mnLo, mnLa, mxLo, mxLa] };
}

// ── CSV에서 고유 (iso|region) 수집 (+count) ──
function* rows(t) { let c = '', row = [], q = false; for (let i = 0; i < t.length; i++) { const ch = t[i]; if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; } else if (ch === '"') q = true; else if (ch === ',') { row.push(c); c = ''; } else if (ch === '\n') { row.push(c); yield row; row = []; c = ''; } else if (ch !== '\r') c += ch; } if (c !== '' || row.length) { row.push(c); yield row; } }
const txt = fs.readFileSync(CSV, 'utf8');
let head = null; const cnt = {};
for (const r of rows(txt)) { if (!head) { head = r; continue; } if (r.length < 8) continue; const iso = CO[(r[5] || '').trim()]; const rg = (r[6] || '').trim(); if (!iso || !rg) continue; cnt[iso + '|' + rg] = (cnt[iso + '|' + rg] || 0) + 1; }
const uniq = Object.entries(cnt).sort((a, b) => b[1] - a[1]);
console.log('고유 지역:', uniq.length, '| 수작업 엔트리:', Object.keys(MANUAL).length);

// ── 지오코딩 (Nominatim, 1.1s/req, 국경 bbox 검증) ──
const inBox = (iso, lat, lon) => { const b = CBOX[iso]; if (!b) return true; const [mnLo, mnLa, mxLo, mxLa] = b.box; return lon >= mnLo - 1.5 && lon <= mxLo + 1.5 && lat >= mnLa - 1.5 && lat <= mxLa + 1.5; };
const isHangul = (s) => /[가-힣]/.test(s);
async function geocode(query) {
  const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&q=' + encodeURIComponent(query);
  const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 12000);
  try { const r = await fetch(url, { headers: { 'User-Agent': 'BottleUniverse-hackathon/1.0 (region gazetteer)' }, signal: ctl.signal }); const j = await r.json(); clearTimeout(to); return j[0] ? [+j[0].lat, +j[0].lon] : null; }
  catch { clearTimeout(to); return null; }
}

(async () => {
  // 기존 regions.json을 캐시로 로드 → 재실행 시 이미 지오코딩된 항목 스킵(빠른 증분 실행)
  let gaz = {};
  try { gaz = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch { gaz = {}; }
  // 1) 수작업(권위) — 캐시 위에 덮어씀
  for (const [k, v] of Object.entries(MANUAL)) gaz[k] = [+v[0].toFixed(3), +v[1].toFixed(3)];
  fs.writeFileSync(OUT, JSON.stringify(gaz)); // 조기 기록 (import 가능하도록)
  // 2) 롱테일 지오코딩 (캐시/수작업에 없고 count>=2, 한글 지역은 스킵→수작업 또는 폴백)
  const todo = uniq.filter(([k, c]) => !gaz[k] && c >= 2 && !isHangul(k.split('|')[1]));
  console.log('지오코딩 대상:', todo.length, '(count>=2, 비한글)');
  let done = 0, hit = 0, i = 0;
  for (const [k, c] of todo) {
    const [iso, rg] = k.split('|', 2);
    let region = rg;
    if (iso === '840' && US[rg]) region = rg; // 이미 수작업이라 여기 안 옴
    const en = (CBOX[iso] && CBOX[iso].en) || '';
    const ll = await geocode(region + ', ' + en);
    if (ll && inBox(iso, ll[0], ll[1])) { gaz[k] = [+ll[0].toFixed(3), +ll[1].toFixed(3)]; hit++; }
    done++;
    if (++i % 25 === 0) { fs.writeFileSync(OUT, JSON.stringify(gaz)); console.log('  진행', done + '/' + todo.length, 'hit', hit); }
    await new Promise((r) => setTimeout(r, 1100));
  }
  fs.writeFileSync(OUT, JSON.stringify(gaz));
  const bytes = fs.statSync(OUT).size;
  console.log('── 완료 ──  총 엔트리:', Object.keys(gaz).length, '(수작업', Object.keys(MANUAL).length, '+ 지오코딩', hit + ')', '|', (bytes / 1024).toFixed(1) + 'KB');
  // 커버리지 추정
  let covered = 0, all = 0; for (const [k, c] of uniq) { all += c; if (gaz[k]) covered += c; }
  console.log('바틀 커버리지:', (100 * covered / all).toFixed(1) + '% (' + covered + '/' + all + ')');
})();
