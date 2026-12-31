// dogam.ts — 도감 데이터 접근층. index(전 국가 요약)는 번들 즉시, 국가별 바틀 목록은 지연 로드.
// 원본 17만+ 바틀 CSV(주류_통합_데이터셋_최종완성)를 빌드 시 국가별 .dogam 에셋으로 전처리했고(scripts/build-dogam.js), 여기서 필요할 때 읽는다.
import { SHARD_ASSETS } from './shardAssets';
import { readPieces } from './pieces';
import indexJson from '../../assets/dogam/index.json';
import { getLang } from '../i18n';
import type { Names } from './names';

export type Cat = 'sake' | 'wine' | 'beer' | 'whisky';
// CSV 실데이터 필드 — sub(주종_원문)·desc(설명=소개)·src(출처 발행처)는 소개 구성에 사용
// radar = 향미 육각 정량 데이터 [과일,꽃,오크,스파이스,스모크,단맛] 각 0~5 (별도 레이더 데이터셋 병합, 있으면)
export interface DogamBottle extends Names { id: string; cat: Cat; cl: string; abv: number | null; rg: string | null; sub?: string | null; desc?: string | null; src?: string | null; radar?: number[] | null }
// named = 한국어·영어 이름을 붙인 바틀 수(scripts/dogam-names.js). 없으면 0
export interface CountryInfo { ko: string; total: number; cats: Partial<Record<Cat, number>>; named?: number }
export interface DogamIndex {
  meta: { total: number; generatedFrom: string; countries: number };
  countries: Record<string, CountryInfo>;
}

export const dogamIndex = indexJson as unknown as DogamIndex;

// 인덱스에 있는 국가만 도감 대상 (world-atlas 국가 중 데이터가 있는 92개국)
export function hasCountry(iso: string): boolean {
  return !!dogamIndex.countries[iso];
}
export function countryTotal(iso: string): number {
  const c = dogamIndex.countries[iso];
  return c ? c.total : 0;
}
// ── 영어 표준 표시명 ─────────────────────────────────────────────────────
// 데이터셋(index/shard)은 한국어 국가·지역명을 담고 있으나, 앱 표시는 영어 표준.
// 국가: world-atlas 영문명 기준(036 Australia는 atlas 중복 id 보정, 840은 단축형).
const C_EN: Record<string, string> = {
  '020': 'Andorra', '032': 'Argentina', '036': 'Australia', '040': 'Austria', '044': 'Bahamas',
  '051': 'Armenia', '052': 'Barbados', '056': 'Belgium', '060': 'Bermuda', '070': 'Bosnia and Herz.',
  '076': 'Brazil', '100': 'Bulgaria', '116': 'Cambodia', '124': 'Canada', '144': 'Sri Lanka',
  '152': 'Chile', '156': 'China', '158': 'Taiwan', '170': 'Colombia', '188': 'Costa Rica',
  '191': 'Croatia', '196': 'Cyprus', '203': 'Czechia', '208': 'Denmark', '214': 'Dominican Rep.',
  '233': 'Estonia', '234': 'Faeroe Is.', '246': 'Finland', '250': 'France', '268': 'Georgia',
  '275': 'Palestine', '276': 'Germany', '300': 'Greece', '320': 'Guatemala', '344': 'Hong Kong',
  '348': 'Hungary', '352': 'Iceland', '356': 'India', '360': 'Indonesia', '372': 'Ireland',
  '376': 'Israel', '380': 'Italy', '388': 'Jamaica', '392': 'Japan', '404': 'Kenya',
  '410': 'South Korea', '418': 'Laos', '422': 'Lebanon', '428': 'Latvia', '440': 'Lithuania',
  '442': 'Luxembourg', '470': 'Malta', '484': 'Mexico', '498': 'Moldova', '504': 'Morocco',
  '528': 'Netherlands', '554': 'New Zealand', '578': 'Norway', '586': 'Pakistan', '591': 'Panama',
  '604': 'Peru', '608': 'Philippines', '616': 'Poland', '620': 'Portugal', '630': 'Puerto Rico',
  '642': 'Romania', '643': 'Russia', '688': 'Serbia', '702': 'Singapore', '703': 'Slovakia',
  '704': 'Vietnam', '705': 'Slovenia', '710': 'South Africa', '716': 'Zimbabwe', '724': 'Spain',
  '752': 'Sweden', '756': 'Switzerland', '764': 'Thailand', '780': 'Trinidad and Tobago',
  '792': 'Turkey', '804': 'Ukraine', '807': 'Macedonia', '818': 'Egypt', '826': 'United Kingdom',
  '840': 'United States', '850': 'U.S. Virgin Is.', '858': 'Uruguay', '860': 'Uzbekistan', '862': 'Venezuela',
};
export function countryEn(iso: string): string {
  return C_EN[iso] || dogamIndex.countries[iso]?.ko || iso;
}

// 지역: 데이터셋에 한국어로 남은 지역명(스카치 리전·일본 도도부현·데킬라 산지 등) → 영어 표준.
// 라틴 문자 지역명(Rhône, Rosé 등)은 이미 표준 표기이므로 맵에 없으면 원문 유지.
const REGION_EN: Record<string, string> = {
  '아일라': 'Islay', '하이랜드': 'Highlands', '스페이사이드': 'Speyside', '아일랜즈': 'Islands',
  '캠벨타운': 'Campbeltown', '로우랜드': 'Lowlands', '런던': 'London',
  '캘리포니아': 'California', '켄터키': 'Kentucky',
  '홋카이도': 'Hokkaido', '아오모리현': 'Aomori', '이와테현': 'Iwate', '미야기현': 'Miyagi',
  '아키타현': 'Akita', '야마가타현': 'Yamagata', '후쿠시마현': 'Fukushima', '이바라키현': 'Ibaraki',
  '도치기현': 'Tochigi', '군마현': 'Gunma', '사이타마현': 'Saitama', '지바현': 'Chiba',
  '도쿄도': 'Tokyo', '가나가와현': 'Kanagawa', '니가타현': 'Niigata', '도야마현': 'Toyama',
  '이시카와현': 'Ishikawa', '후쿠이현': 'Fukui', '야마나시현': 'Yamanashi', '나가노현': 'Nagano',
  '기후현': 'Gifu', '시즈오카현': 'Shizuoka', '아이치현': 'Aichi', '미에현': 'Mie',
  '시가현': 'Shiga', '교토부': 'Kyoto', '오사카부': 'Osaka', '효고현': 'Hyogo',
  '나라현': 'Nara', '와카야마현': 'Wakayama', '돗토리현': 'Tottori', '시마네현': 'Shimane',
  '오카야마현': 'Okayama', '히로시마현': 'Hiroshima', '야마구치현': 'Yamaguchi', '도쿠시마현': 'Tokushima',
  '가가와현': 'Kagawa', '에히메현': 'Ehime', '고치현': 'Kochi', '후쿠오카현': 'Fukuoka',
  '사가현': 'Saga', '나가사키현': 'Nagasaki', '구마모토현': 'Kumamoto', '오이타현': 'Oita',
  '미야자키현': 'Miyazaki', '가고시마현': 'Kagoshima', '오키나와현': 'Okinawa',
  '그랑드 샹파뉴': 'Grande Champagne', '칼바도스': 'Calvados', '블랙 포레스트': 'Black Forest',
  '세인트 필립': 'Saint Philip', '도르드레흐트': 'Dordrecht',
  '할리스코': 'Jalisco', '로스 알토스, 할리스코': 'Los Altos, Jalisco', '오아하카': 'Oaxaca',
  '기타': 'Other',
};
export function regionEn(rg: string | null | undefined): string | null {
  if (!rg) return null;
  return REGION_EN[rg] || rg;
}

// 현재 언어의 국가·지역 표시명 — 한국어는 데이터셋 원래 이름(한국어), 영어는 위 표준명
export function countryName(iso: string): string {
  if (getLang() === 'ko') return dogamIndex.countries[iso]?.ko || C_EN[iso] || iso;
  return countryEn(iso);
}
export function regionName(rg: string | null | undefined): string | null {
  if (!rg) return null;
  return getLang() === 'ko' ? rg : regionEn(rg);
}

// ── 국가별 바틀 읽기 ─────────────────────────────────────────────────────
// 나라 파일은 크다(미국 36MB, 9만 병). 통째로 풀면 화면이 0.7초 멈추고 메모리에도 다 남으므로, 조각으로 읽고 찾을 만큼 찾으면 그친다.
const NEXT = '},{"id":"'; // 술과 술 사이. 이름이나 소개에 든 따옴표는 \" 로 적혀 있어 헷갈리지 않는다

// 그 나라의 술을 파일 순서대로 하나씩 보여 준다. visit 이 false 를 돌려주면 그친다.
// 돌려주는 값은 읽었는지 — 앱에 없는 나라이거나 파일을 읽지 못했으면 false
export async function eachBottle(iso: string, visit: (b: DogamBottle) => unknown): Promise<boolean> {
  const mod = SHARD_ASSETS[iso];
  if (mod == null) return false;
  let rest = ''; // 아직 보여 주지 않은 글. 첫 글자는 여는 괄호이거나 술 사이의 쉼표이고, 끝에서 잘린 술은 다음 조각을 이어 붙여 본다
  try {
    await readPieces(mod, (text, end) => {
      rest += text;
      const cut = end ? rest.length - 1 : rest.lastIndexOf(NEXT) + 1;
      if (cut < 1) return;
      const rows = JSON.parse(`[${rest.slice(1, cut)}]`) as DogamBottle[];
      rest = rest.slice(cut);
      return rows.every((b) => visit(b) !== false);
    });
    return true;
  } catch { return false; }
}

// id 로 찾기. 파일을 읽지 못했으면 null
export async function bottlesById(iso: string, ids: Iterable<string>): Promise<Map<string, DogamBottle> | null> {
  const want = new Set(ids), out = new Map<string, DogamBottle>();
  const read = await eachBottle(iso, (b) => {
    if (want.has(b.id)) out.set(b.id, b);
    return out.size < want.size;
  });
  return read ? out : null;
}
