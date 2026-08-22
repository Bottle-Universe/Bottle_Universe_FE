// match.ts — 인식된 텍스트를 데이터셋 바틀에 매칭. VLM이 국가도 추출하므로 그 나라 샤드만 로드해
// 국가 내에서 이름 유사도로 후보를 뽑는다(전역 인덱스 불필요). 영문 국가명→ISO는 번들된 topojson에서 런타임 생성.
import { loadCountry, DogamBottle, hasCountry } from '../data/dogam';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const WORLD = require('../../assets/countries-50m.json');

// 백엔드 향미 벡터(15축) — 등록 전 미리보기용. scores[axis]=0~10 또는 null(미언급)
export interface FlavorInfo { scores: Record<string, number | null>; labels?: Record<string, string>; coverage?: number }
// fpos = 백엔드 향미 좌표(있으면). 별자리 배치에 사용, 없으면 엔진이 계열 중심으로 폴백.
export interface Candidate extends DogamBottle {
  iso: string; score: number; fpos?: number[] | null; flavor?: FlavorInfo | null;
}

// ── 영문 국가명 → ISO 숫자 id ──
const ALIASES: Record<string, string> = {
  scotland: '826', england: '826', wales: '826', 'northern ireland': '826', britain: '826',
  'great britain': '826', uk: '826', 'u.k.': '826', 'united kingdom': '826',
  usa: '840', 'u.s.a.': '840', 'u.s.': '840', us: '840', america: '840', 'united states': '840',
  'united states of america': '840',
  korea: '410', 'south korea': '410', 'republic of korea': '410',
  czech: '203', 'czech republic': '203', czechia: '203',
  'south africa': '710', russia: '643', 'russian federation': '643',
  taiwan: '158', 'chinese taipei': '158', 'united states virgin islands': '850',
};
let EN2ISO: Record<string, string> | null = null;
function en2isoMap(): Record<string, string> {
  if (EN2ISO) return EN2ISO;
  const m: Record<string, string> = {};
  try {
    const topo = (WORLD as { default?: unknown }).default || WORLD;
    const geoms = (topo as { objects: { countries: { geometries: { id: string | number; properties?: { name?: string } }[] } } }).objects.countries.geometries;
    geoms.forEach((g) => {
      const name = g.properties && g.properties.name;
      if (name) m[name.toLowerCase()] = String(g.id);
    });
  } catch { /* noop */ }
  Object.assign(m, ALIASES);
  EN2ISO = m;
  return m;
}
// 한글 국가명 / ISO2 코드 → world-atlas ISO 숫자 id.
// scripts/build-dogam.js의 CO 맵과 동일 — 백엔드 데이터셋은 국가명을 한글(또는 ISO2)로 주므로,
// 스캔 등록이 도감 샤드와 같은 기준으로 iso를 잡아 지구본에 정확히 집계되도록 이식.
const KO_ISO: Record<string, string> = {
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

export function countryToIso(country: string | null | undefined): string | null {
  if (!country) return null;
  const raw = country.trim();
  // 1) 영문명(+영문 별칭) — 번들 topojson 기반
  const en = en2isoMap()[raw.toLowerCase()];
  if (en) return en;
  // 2) 한글 국가명 / ISO2 코드 (백엔드 데이터셋 표기)
  return KO_ISO[raw] || KO_ISO[raw.toUpperCase()] || null;
}

// ── 이름 유사도 ──
function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9가-힣\s]/g, ' ').replace(/\s+/g, ' ').trim();
}
function tokens(s: string): string[] {
  return norm(s).split(' ').filter((t) => t.length > 1);
}
function score(query: string, name: string): number {
  const q = tokens(query);
  if (!q.length) return 0;
  const nSet = new Set(tokens(name));
  let overlap = 0;
  q.forEach((t) => { if (nSet.has(t)) overlap++; });
  let s = overlap / q.length; // 질의 토큰 중 매칭 비율
  const nn = norm(name), qq = norm(query);
  if (qq && (nn.includes(qq) || qq.includes(nn))) s += 0.5; // 부분 문자열 보너스
  if (q[0] && nSet.has(q[0])) s += 0.2; // 브랜드(첫 토큰) 보너스
  return s;
}

// 국가 내 이름 매칭 — 상위 후보 반환 (cat 힌트로 부스트)
export async function matchInCountry(iso: string, text: string, cat?: string | null, topK = 6): Promise<Candidate[]> {
  if (!hasCountry(iso)) return [];
  const bottles = await loadCountry(iso);
  const scored = bottles.map((b) => {
    let s = score(text, b.n);
    if (cat && b.cat === cat) s += 0.15; // 주종 일치 부스트
    return { ...b, iso, score: s };
  });
  scored.sort((a, b) => b.score - a.score);
  return scored.filter((c) => c.score >= 0.5).slice(0, topK);
}
