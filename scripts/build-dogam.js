// build-dogam.js — 주류_통합_데이터셋_최종완성.csv → 국가별 샤드 JSON + 인덱스
// 런타임 통짜 파싱 불가라 빌드 시 전처리. 좌표는 런타임 centroid 계산이라 샤드는 최소 필드만.
// 실행:  node scripts/build-dogam.js   (프로젝트 루트에서, Node PATH 필요)
const fs = require('fs');
const path = require('path');

const CSV = path.resolve(__dirname, '..', '..', '주류_통합_데이터셋_최종완성.csv');
const OUT = path.resolve(__dirname, '..', 'assets', 'dogam');
const SHARDS = path.join(OUT, 'shards');

// ── 한글 국가명 / ISO2 코드 → world-atlas ISO 숫자 id (패딩 3자리 문자열) ──
const CO = {
  // 한글명
  미국: '840', 프랑스: '250', 이탈리아: '380', 스페인: '724', 포르투갈: '620', 칠레: '152',
  아르헨티나: '032', 스코틀랜드: '826', 오스트리아: '040', 캐나다: '124', 독일: '276', 호주: '036',
  뉴질랜드: '554', 일본: '392', 남아프리카공화국: '710', 영국: '826', 스웨덴: '752', 벨기에: '056',
  그리스: '300', 덴마크: '208', 이스라엘: '376', 네덜란드: '528', 헝가리: '348', 불가리아: '100',
  루마니아: '642', 우루과이: '858', 브라질: '076', 멕시코: '484', 아일랜드: '372', 튀르키예: '792',
  슬로베니아: '705', 조지아: '268', 크로아티아: '191', 잉글랜드: '826', 체코: '203', 에스토니아: '233',
  몰도바: '498', 노르웨이: '578', 러시아: '643', 폴란드: '616', 스위스: '756', 레바논: '422',
  우크라이나: '804', 대한민국: '410', 아이슬란드: '352', 핀란드: '246', 모로코: '504', 인도: '356',
  필리핀: '608', 페루: '604', 세르비아: '688', 북마케도니아: '807', 홍콩: '344', 키프로스: '196',
  대만: '158', 중국: '156', 싱가포르: '702', 리투아니아: '440', 룩셈부르크: '442', 라트비아: '428',
  베트남: '704', 태국: '764', 자메이카: '388', 아르메니아: '051', 보스니아헤르체고비나: '070',
  슬로바키아: '703', 도미니카공화국: '214', 바베이도스: '052', 이집트: '818', 베네수엘라: '862',
  파나마: '591', 인도네시아: '360',
  // ISO2 코드
  KH: '116', PR: '630', CO: '170', MT: '470', BS: '044', BM: '060', KE: '404', IL: '376', LB: '422',
  RS: '688', JM: '388', DO: '214', VE: '862', LA: '418', LK: '144', PS: '275', ZW: '716', PK: '586',
  CR: '188', TT: '780', BA: '070', CL: '152', BB: '052', VI: '850', VN: '704', MA: '504', PF: '258',
  ET: '231', NG: '566', GE: '268', GT: '320', UZ: '860', FO: '234', AD: '020',
};
// 대표 한글 국가명 (인덱스 표기용) — ISO2로 들어온 것도 한글로
const KO = {
  '840': '미국', '250': '프랑스', '380': '이탈리아', '724': '스페인', '620': '포르투갈', '152': '칠레',
  '032': '아르헨티나', '826': '영국', '040': '오스트리아', '124': '캐나다', '276': '독일', '036': '호주',
  '554': '뉴질랜드', '392': '일본', '710': '남아프리카공화국', '752': '스웨덴', '056': '벨기에',
  '300': '그리스', '208': '덴마크', '376': '이스라엘', '528': '네덜란드', '348': '헝가리', '100': '불가리아',
  '642': '루마니아', '858': '우루과이', '076': '브라질', '484': '멕시코', '372': '아일랜드', '792': '튀르키예',
  '705': '슬로베니아', '268': '조지아', '191': '크로아티아', '203': '체코', '233': '에스토니아', '498': '몰도바',
  '578': '노르웨이', '643': '러시아', '616': '폴란드', '756': '스위스', '422': '레바논', '804': '우크라이나',
  '410': '대한민국', '352': '아이슬란드', '246': '핀란드', '504': '모로코', '356': '인도', '608': '필리핀',
  '604': '페루', '688': '세르비아', '807': '북마케도니아', '344': '홍콩', '196': '키프로스', '158': '대만',
  '156': '중국', '702': '싱가포르', '440': '리투아니아', '442': '룩셈부르크', '428': '라트비아', '704': '베트남',
  '764': '태국', '388': '자메이카', '051': '아르메니아', '070': '보스니아', '703': '슬로바키아', '214': '도미니카공화국',
  '052': '바베이도스', '818': '이집트', '862': '베네수엘라', '591': '파나마', '360': '인도네시아', '116': '캄보디아',
  '630': '푸에르토리코', '170': '콜롬비아', '470': '몰타', '044': '바하마', '060': '버뮤다', '404': '케냐',
  '418': '라오스', '144': '스리랑카', '275': '팔레스타인', '716': '짐바브웨', '586': '파키스탄', '188': '코스타리카',
  '780': '트리니다드토바고', '850': '미국령버진아일랜드', '258': '프렌치폴리네시아', '231': '에티오피아',
  '566': '나이지리아', '320': '과테말라', '860': '우즈베키스탄', '234': '페로제도', '020': '안도라',
};

// ── 카테고리 → 앱 4주종 (증류주는 위스키군에 통합) ──
const CAT = { 와인: 'wine', 맥주: 'beer', 위스키: 'whisky', 사케: 'sake', 증류주: 'whisky' };

// ── 향미 계열 추론 (data-adapter.js clusterFor 이식) ──
function kw(s, ws) { for (const w of ws) if (s.indexOf(w) >= 0) return true; return false; }
function clusterFor(cat, s) {
  s = (s || '').toLowerCase();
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

// ── 설명(소개) 정규화 + 길이 캡 (300자, 단어 경계) — 카드/상세용 실데이터 소개 ──
function capDesc(s) {
  s = (s || '').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  if (s.length <= 300) return s;
  let cut = s.slice(0, 300);
  const sp = cut.lastIndexOf(' ');
  if (sp > 200) cut = cut.slice(0, sp);
  return cut + '…';
}
// ── 출처 → 발행처만 (괄호 안), 없으면 원문 ──
function cleanSrc(s) {
  s = (s || '').trim();
  if (!s) return null;
  const m = s.match(/\(([^)]+)\)/);
  return (m ? m[1] : s).trim() || null;
}
// ── 향미 레이더 정규화 — 6값 [과일,꽃,오크,스파이스,스모크,단맛], 각 0~5(소수1) ──
function normRadar(v) {
  if (!Array.isArray(v) || v.length !== 6) return null;
  const o = v.map((x) => Math.max(0, Math.min(5, +(+x).toFixed(1))));
  return o.every((num) => isFinite(num)) ? o : null;
}
// ── (선택) 향미 레이더 데이터셋 로드 — id → [6]. 없으면 {} (radar=null, 프레임만 준비) ──
// 우선순위: 상위폴더 주류_레이더.json({id:[6]}) → 주류_레이더.csv(id,과일,꽃,오크,스파이스,스모크,단맛)
function loadRadar() {
  const J = path.resolve(__dirname, '..', '..', '주류_레이더.json');
  const C = path.resolve(__dirname, '..', '..', '주류_레이더.csv');
  const out = {};
  if (fs.existsSync(J)) {
    const obj = JSON.parse(fs.readFileSync(J, 'utf8'));
    for (const id in obj) { const r = normRadar(obj[id]); if (r) out[id] = r; }
  } else if (fs.existsSync(C)) {
    let head = null;
    for (const row of rows(fs.readFileSync(C, 'utf8'))) {
      if (!head) { head = row; continue; }
      const id = (row[0] || '').trim(); if (!id) continue;
      const r = normRadar(row.slice(1, 7).map(Number)); if (r) out[id] = r;
    }
  }
  return out;
}

// ── CSV 문자 단위 파서 (따옴표 안 줄바꿈·쉼표 처리) ──
function* rows(t) {
  let c = '', row = [], q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(c); c = ''; }
    else if (ch === '\n') { row.push(c); yield row; row = []; c = ''; }
    else if (ch !== '\r') c += ch;
  }
  if (c !== '' || row.length) { row.push(c); yield row; }
}

console.log('CSV 로드:', CSV);
const txt = fs.readFileSync(CSV, 'utf8');
const radarById = loadRadar();
console.log('레이더 데이터:', Object.keys(radarById).length ? Object.keys(radarById).length + '종 병합' : '없음 (파일 미제공 → radar=null, 프레임만 준비)');
fs.mkdirSync(SHARDS, { recursive: true });

const buckets = {}; // iso → [ {id,n,cat,cl,abv,rg} ]
let head = null, n = 0, skipped = 0, noCat = 0;
for (const r of rows(txt)) {
  if (!head) { head = r.map((s) => s.replace(/^﻿/, '')); continue; }
  if (r.length < 8) { skipped++; continue; }
  const [id, name, kcat, , ksub, kco, region, dosu] = r;
  const descFull = (r[8] || '') + ' ' + (r[9] || '');
  const cat = CAT[(kcat || '').trim()];
  if (!cat) { noCat++; continue; }
  const iso = CO[(kco || '').trim()];
  if (!iso) { skipped++; continue; } // 국가 매핑 실패 → 지구본 표시 불가라 제외
  const abv = parseFloat(dosu);
  const cl = clusterFor(cat, descFull); // 계열 추론은 전체 설명 기준
  (buckets[iso] = buckets[iso] || []).push({
    id, n: (name || '').trim(), cat, cl,
    abv: isFinite(abv) ? +abv.toFixed(1) : null,
    rg: (region || '').trim() || null,
    sub: (ksub || '').trim() || null, // 주종_원문 (예: Single Malt Scotch)
    desc: capDesc(r[8] || ''),         // 설명 = 소개 (300자 캡)
    src: cleanSrc(r[10] || ''),        // 출처 발행처
    radar: radarById[id] || null,      // 향미 육각 [6] (레이더 데이터셋 있으면)
  });
  n++;
}

// 기존 샤드 정리 (확장자 변경 잔여물 제거)
if (fs.existsSync(SHARDS)) fs.readdirSync(SHARDS).forEach((f) => fs.unlinkSync(path.join(SHARDS, f)));

// 샤드(.dogam 에셋) + 인덱스 작성 — .dogam은 metro assetExts라 런타임 지연 로드됨
const index = { meta: { total: 0, generatedFrom: '주류_통합_데이터셋_최종완성.csv', countries: 0 }, countries: {} };
let total = 0, biggest = { iso: null, count: 0, bytes: 0 };
const isos = Object.keys(buckets).sort();
for (const iso of isos) {
  const arr = buckets[iso];
  const cats = {};
  arr.forEach((b) => { cats[b.cat] = (cats[b.cat] || 0) + 1; });
  const json = JSON.stringify(arr);
  fs.writeFileSync(path.join(SHARDS, iso + '.dogam'), json);
  index.countries[iso] = { ko: KO[iso] || iso, total: arr.length, cats };
  total += arr.length;
  if (arr.length > biggest.count) biggest = { iso, count: arr.length, bytes: json.length };
}
index.meta.total = total;
index.meta.countries = isos.length;
fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify(index));

// 정적 require 맵 — Metro는 동적 require 불가라 국가별 에셋을 명시 등록
const mapLines = isos.map((iso) => `  '${iso}': require('../../assets/dogam/shards/${iso}.dogam'),`).join('\n');
const shardTs = `// 자동 생성 (scripts/build-dogam.js) — 국가 ISO id → .dogam 에셋 모듈. 지연 로드용.\n// eslint-disable\nexport const SHARD_ASSETS: Record<string, number> = {\n${mapLines}\n};\n`;
fs.writeFileSync(path.resolve(__dirname, '..', 'src', 'data', 'shardAssets.ts'), shardTs);

console.log('── 완료 ──');
console.log('매핑 성공:', n, ' / 국가매핑 실패·불량행:', skipped, ' / 카테고리 없음:', noCat);
console.log('국가 수:', index.meta.countries, ' 총 바틀:', total);
console.log('최대 샤드:', biggest.iso, KO[biggest.iso], biggest.count + '개', (biggest.bytes / 1e6).toFixed(1) + 'MB');
const idxBytes = fs.statSync(path.join(OUT, 'index.json')).size;
console.log('index.json:', (idxBytes / 1024).toFixed(1) + 'KB');
let shardTotal = 0;
fs.readdirSync(SHARDS).forEach((f) => { shardTotal += fs.statSync(path.join(SHARDS, f)).size; });
console.log('샤드 총합:', (shardTotal / 1e6).toFixed(1) + 'MB');
