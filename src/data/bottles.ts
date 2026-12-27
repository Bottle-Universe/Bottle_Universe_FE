// bottles.ts — Bottle Universe 시드(데모) 데이터. price/delta/hero.delta 등은 비활성 필드로 UI에 표시하지 않음(가짜 시세·감정 제거).
import { CAT_INK } from '../theme/tokens';
import { getLang, tr } from '../i18n';
import { withKoName } from './localNames';
import { displayName, matchesName } from './names';
import type { Names, Rename } from './names';
import { wineFamily } from './wineFamily';
export type Cat = 'sake' | 'wine' | 'beer' | 'whisky';

export interface Hero { delta: number; radar: number[]; body: string }
// 시음 레코드 — 시드/데이터셋 공통. iso=원산지 국가(world-atlas 숫자 id). 지구본 집계·별자리·과제에 사용.
// at = 시음 기록 시각(ms) — 일일 과제 판정용.
// sub(주종_원문)·rg(원산지_지역)·desc(설명=소개)·src(출처)는 CSV 실데이터 — 도감 바틀 소개 구성용(등록 시 저장)
// 이름은 n(라벨 원래 이름)·nk(한국어)·ne(영어) — 화면에는 displayName() 으로 앱 언어에 맞는 것을 쓴다(names.ts)
export interface TastedRecord extends Names {
  id: string; iso: string | null; cat: Cat; cl: string; abv: number | null; at?: number;
  sub?: string | null; rg?: string | null; desc?: string | null; src?: string | null;
  fpos?: number[] | null; // 백엔드 향미 좌표(있으면). 별자리 배치에 사용, 없으면 계열 중심 폴백
  radar?: number[] | null; // 향미 육각 레이더 (main)
}
export interface Bottle {
  id: string; ko: string; en: string; cat: Cat; cl: string; // ko = 현재 언어의 표시 이름(필드 이름은 예전 그대로)
  names: Names; // 원래 이름과 한국어·영어 이름 — 원래 이름을 작게 붙일 때, 시음 기록으로 저장할 때
  abv: number; price: number; notes: string[]; lbl: boolean;
  pos: number[]; fpos: number[]; country: string | null;
  subKo: string; hero: Hero | null; delta: number;
  src?: string; // 'dataset' = 도감(데이터셋) 바틀 플래그
  desc?: string; region?: string; source?: string; // CSV 실데이터 소개 필드
  radar?: number[]; // 향미 육각 [과일,꽃,오크,스파이스,스모크,단맛] 0~5 (데이터셋 바틀; 시드는 hero.radar)
}

// ko = 현재 언어의 표시명(필드 이름은 예전 그대로). 언어를 바꾸면 바로 바뀌도록 getter.
const cat = (en: string, kr: string, plate: string, color: string) => ({ get ko() { return tr(en, kr); }, plate, color });
const CATS: Record<Cat, { readonly ko: string; plate: string; color: string }> = {
  sake: cat('Sake', '사케', 'C', CAT_INK.sake),
  wine: cat('Wine', '와인', 'M', CAT_INK.wine),
  beer: cat('Beer', '맥주', 'Y', CAT_INK.beer),
  whisky: cat('Whisky', '위스키', 'K', CAT_INK.whisky),
};

const CL_KR: Record<string, string> = {'sherry':'셰리 캐스크', 'peat':'피트 · 스모키', 'light':'라이트 · 프루티', 'bourbon':'버번 · 아메리칸 오크', 'belgian':'벨지안 에일', 'hoppy':'홉 · IPA', 'stout':'스타우트 · 배럴 숙성', 'ginjo':'다이긴조 · 긴조', 'junmai':'준마이', 'white':'화이트 · 미네랄', 'red':'레드 · 풀바디', 'spark':'스파클링 · 아로마틱', 'lager':'라거 · 필스너', 'rum':'럼 · 당밀', 'gin':'진 · 보태니컬', 'agave':'아가베 · 데킬라', 'vodka':'보드카 · 뉴트럴', 'liqueur':'리큐어 · 스위트', 'brandy':'브랜디 · 코냑'};
const CL: Record<string, { c: number[]; s: number; readonly ko: string }> = {
  sherry: { c: [2.3, 0.5, 0.3], s: 1.0, get ko() { return tr('Sherry cask', CL_KR.sherry); } },
  peat: { c: [4.3, -1.1, -1.4], s: 0.9, get ko() { return tr('Peat · Smoky', CL_KR.peat); } },
  light: { c: [1.6, -0.3, -1.7], s: 1.0, get ko() { return tr('Light · Fruity', CL_KR.light); } },
  bourbon: { c: [2.6, -1.7, 1.7], s: 0.8, get ko() { return tr('Bourbon · American oak', CL_KR.bourbon); } },
  belgian: { c: [0.9, 1.7, 1.1], s: 0.8, get ko() { return tr('Belgian ale', CL_KR.belgian); } },
  hoppy: { c: [-0.9, 2.6, 2.2], s: 0.7, get ko() { return tr('Hoppy · IPA', CL_KR.hoppy); } },
  stout: { c: [2.2, -0.4, 2.9], s: 0.7, get ko() { return tr('Stout · Barrel-aged', CL_KR.stout); } },
  ginjo: { c: [-3.7, 0.9, -0.9], s: 0.8, get ko() { return tr('Daiginjo · Ginjo', CL_KR.ginjo); } },
  junmai: { c: [-2.9, -0.7, 0.2], s: 0.6, get ko() { return tr('Junmai', CL_KR.junmai); } },
  white: { c: [-2.4, 1.9, -1.9], s: 0.7, get ko() { return tr('White · Mineral', CL_KR.white); } },
  red: { c: [0.6, -2.4, -0.5], s: 0.8, get ko() { return tr('Red · Full-bodied', CL_KR.red); } },
  spark: { c: [-1.9, 2.7, -1.6], s: 0.6, get ko() { return tr('Sparkling · Aromatic', CL_KR.spark); } },
  // 데이터셋 확장 계열 (data-adapter clusterFor)
  lager: { c: [0.2, 1.0, 0.4], s: 0.7, get ko() { return tr('Lager · Pilsner', CL_KR.lager); } },
  rum: { c: [3.2, 0.2, 2.0], s: 0.8, get ko() { return tr('Rum · Molasses', CL_KR.rum); } },
  gin: { c: [-1.5, 2.2, -0.5], s: 0.7, get ko() { return tr('Gin · Botanical', CL_KR.gin); } },
  agave: { c: [3.6, -0.8, 0.6], s: 0.8, get ko() { return tr('Agave · Tequila', CL_KR.agave); } },
  vodka: { c: [0, 0, 0], s: 0.5, get ko() { return tr('Vodka · Neutral', CL_KR.vodka); } },
  liqueur: { c: [1.0, 1.5, 2.4], s: 0.8, get ko() { return tr('Liqueur · Sweet', CL_KR.liqueur); } },
  brandy: { c: [2.8, -0.4, -0.6], s: 0.8, get ko() { return tr('Brandy · Cognac', CL_KR.brandy); } },
};

// [id, ko, en, cat, cluster, abv, price(KRW), notes, label3D?] — ko 가 en 과 같으면 서버에 아직 한국어 이름이 없는 바틀(localNames.ts 의 이름을 쓴다)
type Row = [string, string, string, Cat, string, number, number, string, number?];
const ROWS: Row[] = [
  ['whisky_wp_0281', '카발란 솔리스트 비노 바리끄', 'Kavalan Solist Vinho Barrique', 'whisky', 'sherry', 58.6, 385000, 'Sherry·dried plum·dark chocolate', 1],
  ['whisky_wp_0280', '카발란 솔리스트 셰리', 'Kavalan Solist Sherry', 'whisky', 'sherry', 57.8, 428000, 'Sherry·raisin·walnut'],
  ['whisky_wd_0695', '맥캘란 12년 셰리 오크', 'Macallan 12 Year Old Sherry Oak', 'whisky', 'sherry', 43, 118000, 'Sherry·vanilla·ginger'],
  ['whisky_wd_0230', '맥캘란 18년 셰리 오크', 'Macallan 18 Year Old Sherry Oak', 'whisky', 'sherry', 43, 549000, 'Sherry·orange peel·cinnamon'],
  ['whisky_wp_0197', '글렌드로낙 12년', 'Glendronach 12 Year Old', 'whisky', 'sherry', 43, 89000, 'Sherry·plum·cocoa'],
  ['whisky_wp_0204', '글렌파클라스 105 캐스크 스트렝스', 'Glenfarclas 105 Cask Strength', 'whisky', 'sherry', 60, 112000, 'Sherry·spice·caramel'],
  ['whisky_0396', '아벨라워 아부나흐', "Aberlour A'bunadh", 'whisky', 'sherry', 59.9, 135000, 'Sherry·cherry·dark chocolate'],
  ['whisky_wp_0049', '발베니 12년 더블우드', 'Balvenie 12 Year Old DoubleWood', 'whisky', 'sherry', 40, 98000, 'Honey·vanilla·sherry finish'],
  ['whisky_wd_0467', '글렌알라키 12년', 'GlenAllachie 12 Year Old', 'whisky', 'sherry', 46, 96000, 'Sherry·butterscotch·prune'],
  ['whisky_wp_0029', '아드벡 10년', 'Ardbeg 10 Year Old', 'whisky', 'peat', 46, 95000, 'Peat·tar·lemon', 1],
  ['whisky_wp_0297', '라프로익 10년 캐스크 스트렝스', 'Laphroaig 10 Year Old Cask Strength', 'whisky', 'peat', 43, 92000, 'Peat·iodine·vanilla'],
  ['whisky_wp_0293', '라가불린 16년', 'Lagavulin 16 Year Old', 'whisky', 'peat', 43, 158000, 'Peat·sherry·seaweed'],
  ['whisky_wp_0395', '탈리스커 10년', 'Talisker 10 Year Old', 'whisky', 'peat', 45.8, 99000, 'Peat·pepper·sea salt'],
  ['whisky_wd_0273', '보모어 12년', 'Bowmore 12 Year Old', 'whisky', 'peat', 40, 78000, 'Peat·honey·lemon'],
  ['whisky_wp_0124', '쿨일라 12년', 'Caol Ila 12 Year Old', 'whisky', 'peat', 43, 105000, 'Peat·fruit·olive'],
  ['whisky_wp_0441', '야마자키 12년', 'Yamazaki 12 Year Old', 'whisky', 'light', 43, 249000, 'Mizunara·honey·citrus', 1],
  ['jpwhisky_001', '히비키 하모니', 'Hibiki Japanese Harmony', 'whisky', 'light', 43, 139000, 'Honey·orange·sandalwood'],
  ['whisky_wp_0237', '하쿠슈 12년', 'Hakushu 12 Year Old', 'whisky', 'light', 43, 225000, 'Herbs·mint·light peat'],
  ['whisky_wp_0212', '글렌피딕 12년', 'Glenfiddich 12 Year Old', 'whisky', 'light', 40, 65000, 'Pear·apple·oak'],
  ['whisky_wp_0223', '글렌리벳 12년', 'Glenlivet 12 Year Old', 'whisky', 'light', 40, 62000, 'Apple·honey·floral'],
  ['whisky_wp_0274', '조니워커 블랙 라벨', 'Johnnie Walker Black Label', 'whisky', 'light', 40, 42000, 'Smoke·vanilla·dried fruit'],
  ['whisky_0731', '발렌타인 17년', "Ballantine's 17 Year Old", 'whisky', 'light', 40, 98000, 'Cream·oak·floral'],
  ['whisky_wp_0113', '버팔로 트레이스', 'Buffalo Trace', 'whisky', 'bourbon', 45, 55000, 'Vanilla·caramel·mint'],
  ['whisky_wp_0329', '메이커스 마크', "Maker's Mark", 'whisky', 'bourbon', 45, 52000, 'Caramel·wheat·vanilla'],
  ['whisky_wp_0429', '와일드 터키 101', 'Wild Turkey 101', 'whisky', 'bourbon', 50.5, 58000, 'Oak·honey·spice'],
  ['whisky_wp_0438', '우드포드 리저브', 'Woodford Reserve', 'whisky', 'bourbon', 43.2, 68000, 'Toffee·nuts·spice'],
  ['whisky_wp_0152', '이글레어 10년', 'Eagle Rare 10 Year Old', 'whisky', 'bourbon', 45, 89000, 'Oak·cocoa·orange'],
  ['beer_2818', '델리리움 트레멘스', 'Delirium Tremens', 'beer', 'belgian', 8.5, 6900, 'Esters·pear·spicy yeast', 1],
  ['beer_2817', '듀벨', 'Duvel', 'beer', 'belgian', 8.5, 5500, 'Esters·pear·dry'],
  ['beer_18363', '시메이 블루', 'Chimay Grande Réserve (Blue)', 'beer', 'belgian', 9, 6800, 'Raisin·caramel·yeast'],
  ['beer_0588', '베스트말러 트라피스트 두벨', 'Westmalle Trappist Dubbel', 'beer', 'belgian', 7, 7200, 'Raisin·caramel·dark fruit'],
  ['beer_13305', '라 쇼페', 'La Chouffe', 'beer', 'belgian', 8, 5900, 'Coriander·peach·yeast'],
  ['beer_19417', '구스 아일랜드 IPA', 'Goose Island Goose IPA', 'beer', 'hoppy', 5.9, 4500, 'Citrus hops·caramel malt'],
  ['beer_22373', '밸러스트 포인트 스컬핀 IPA', 'Ballast Point Sculpin IPA', 'beer', 'hoppy', 7, 6500, 'Grapefruit·mango·piney hops'],
  ['beer_45761', '시에라 네바다 헤이지 리틀 씽 IPA', 'Sierra Nevada Hazy Little Thing IPA', 'beer', 'hoppy', 6.7, 5200, 'Tropical fruit·hazy·juicy'],
  ['beer_2618', '기네스 엑스트라 스타우트', 'Guinness Extra Stout (Original)', 'beer', 'stout', 5.6, 4200, 'Roasted malt·coffee·cream', 1],
  ['beer_2491', '구스 아일랜드 버번 카운티 브랜드 스타우트', 'Goose Island Bourbon County Brand Stout', 'beer', 'stout', 14.7, 19000, 'Bourbon barrel·fudge·vanilla'],
  ['beer_2490', '파운더스 KBS', 'Founders KBS (Kentucky Breakfast Stout)', 'beer', 'stout', 12.3, 15000, 'Coffee·chocolate·barrel'],
  ['sake_0474', '닷사이', 'Dassai', 'sake', 'ginjo', 16, 118000, 'Melon·pear·clean finish', 1],
  ['sake_0081', '쥬욘다이', 'Juyondai', 'sake', 'ginjo', 15, 320000, 'White peach·umami·silky'],
  ['sake_0232', '쿠보타', 'Kubota', 'sake', 'ginjo', 15.6, 98000, 'Subtle melon·dry·smooth'],
  ['sake_0010', '덴슈', 'Denshu', 'sake', 'ginjo', 16, 89000, 'Green apple·mineral·clean'],
  ['sake_0527', '나베시마', 'Nabeshima', 'sake', 'junmai', 15, 68000, 'Umami·grain·acidity'],
  ['sake_0068', '타테노카와', 'Tatenokawa', 'sake', 'junmai', 15, 72000, 'Rice·quiet sweetness·clean'],
  ['sake_0149', '미즈바쇼', 'Mizubasho', 'sake', 'junmai', 15, 58000, 'Rice·creamy·light'],
  ['wine_031782', '클라우디 베이 소비뇽 블랑 2016', 'Cloudy Bay Sauvignon Blanc 2016', 'wine', 'white', 12.5, 45000, 'Gooseberry·lime·herbs', 1],
  ['wine_085368', '윌리엄 페브르 샤블리 2006', 'William Fèvre Chablis 2006', 'wine', 'white', 13.5, 52000, 'Mineral·lemon·oyster shell'],
  ['wine_005194', '닥터 루젠 아이스바인 리슬링 2009', 'Dr. Loosen Eiswein Riesling 2009', 'wine', 'white', 11.5, 38000, 'Apricot·honey·lime'],
  ['wine_038994', '앙리 부르주아 상세르 자디스 2011', 'Henri Bourgeois Sancerre Jadis 2011', 'wine', 'white', 12.5, 58000, 'Citrus·flint·herbs'],
  ['wine_028151', '오퍼스 원 2006', 'Opus One 2006', 'wine', 'red', 13.8, 590000, 'Cassis·cedar·velvet tannin', 1],
  ['wine_078245', '케이머스 카베르네 소비뇽 2006', 'Caymus Cabernet Sauvignon 2006', 'wine', 'red', 13.8, 128000, 'Dark berry·vanilla·cocoa'],
  ['wine_009655', '마르케시 디 바롤로 바롤로 리제르바 2008', 'Marchesi di Barolo Barolo Riserva 2008', 'wine', 'red', 13.8, 95000, 'Rose·tar·cherry'],
  ['wine_029787', '펜폴즈 사우스 오스트레일리아 빈 389 카베르네 소비뇽-쉬라즈 2009', 'Penfolds South Australia Bin 389 Cabernet Sauvignon-Shiraz 2009', 'wine', 'red', 14.5, 110000, 'Blackberry·mocha·oak'],
  ['wine_095065', '돔 페리뇽 브뤼 2005', 'Dom Pérignon Brut 2005', 'wine', 'spark', 12, 320000, 'Brioche·citrus·mineral'],
  ['wine_124788', '간치아 모스카토 다스티', "Gancia Moscato d'Asti", 'wine', 'spark', 8, 25000, 'Peach·honey·crisp bubbles'],
];

// 서버의 원래 이름(name)이 영어 이름과 다른 시드 — 사케는 라벨 글자, 나머지는 출처에 적힌 그대로.
// 도감 데이터(assets/dogam)와 어긋나면 tests/collection/names.test.mjs 가 알려 준다.
const LABEL: Record<string, string> = {
  'sake_0474': '獺祭', 'sake_0081': '十四代', 'sake_0232': '久保田', 'sake_0010': '田酒', 'sake_0527': '鍋島', 'sake_0068': '楯野川', 'sake_0149': '水芭蕉',
  'whisky_wd_0695': 'Macallan 12 year old Sherry Oak', 'whisky_wd_0230': 'The Macallan 18 year old Sherry Oak', 'whisky_wp_0197': 'Glendronach 12', 'whisky_0396': "Aberlour a'bunadh",
  'whisky_wp_0049': 'Balvenie 12 Doublewood', 'whisky_wd_0467': 'GlenAllachie 12 year old', 'whisky_wp_0029': 'Ardbeg 10', 'whisky_wp_0297': 'Laphroaig 10 Cask Strength',
  'whisky_wp_0293': 'Lagavulin 16', 'whisky_wp_0395': 'Talisker 10', 'whisky_wd_0273': 'Bowmore 12 year old', 'whisky_wp_0124': 'Caol Ila 12', 'whisky_wp_0441': 'Yamazaki 12',
  'whisky_wp_0237': 'Hakushu 12', 'whisky_wp_0212': 'Glenfiddich 12', 'whisky_wp_0223': 'Glenlivet 12', 'whisky_0731': 'Ballantine’s 17 year old', 'whisky_wp_0152': 'Eagle Rare 10',
  'beer_19417': 'Goose IPA', 'beer_22373': 'Sculpin IPA', 'beer_45761': 'Hazy Little Thing IPA',
  'beer_2491': 'Bourbon County Brand Stout', 'beer_2490': 'KBS (Kentucky Breakfast Stout)', 'wine_031782': 'Cloudy Bay 2016 Sauvignon Blanc (Marlborough)',
  'wine_085368': 'William Fèvre 2006  Chablis', 'wine_005194': 'Dr. Loosen 2009 Eiswein Riesling (Mosel)', 'wine_038994': 'Henri Bourgeois 2011 Sancerre Jadis  (Sancerre)',
  'wine_028151': 'Opus One 2006 Red (Napa Valley)', 'wine_078245': 'Caymus 2006 Cabernet Sauvignon (Napa Valley)', 'wine_009655': 'Marchesi di Barolo 2008 Riserva  (Barolo)',
  'wine_029787': 'Penfolds 2009 Bin 389 Cabernet Sauvignon-Shiraz (South Australia)', 'wine_095065': 'Moët & Chandon 2005 Dom Pérignon Brut  (Champagne)', 'wine_124788': "Gancia NV  Moscato d'Asti",
};

// 시드 노트 한국어 — 한국어 화면에서 노트 태그·검색에 쓴다
const NOTE_KO: Record<string, string> = {'sherry': '셰리', 'dried plum': '말린 자두', 'dark chocolate': '다크 초콜릿', 'raisin': '건포도', 'walnut': '호두', 'vanilla': '바닐라', 'ginger': '생강', 'orange peel': '오렌지 껍질', 'cinnamon': '시나몬', 'plum': '자두', 'cocoa': '코코아', 'spice': '스파이스', 'caramel': '캐러멜', 'cherry': '체리', 'honey': '꿀', 'sherry finish': '셰리 피니시', 'butterscotch': '버터스카치', 'prune': '프룬', 'peat': '피트', 'tar': '타르', 'lemon': '레몬', 'iodine': '요오드', 'seaweed': '해초', 'pepper': '후추', 'sea salt': '바다 소금', 'fruit': '과일', 'olive': '올리브', 'mizunara': '미즈나라', 'citrus': '시트러스', 'orange': '오렌지', 'sandalwood': '백단향', 'herbs': '허브', 'mint': '민트', 'light peat': '은은한 피트', 'pear': '배', 'apple': '사과', 'oak': '오크', 'floral': '꽃향', 'smoke': '스모크', 'dried fruit': '말린 과일', 'cream': '크림', 'wheat': '밀', 'toffee': '토피', 'nuts': '견과', 'esters': '에스테르', 'spicy yeast': '스파이시한 효모', 'dry': '드라이', 'yeast': '효모', 'dark fruit': '검은 과일', 'coriander': '고수 씨', 'peach': '복숭아', 'citrus hops': '시트러스 홉', 'caramel malt': '캐러멜 몰트', 'grapefruit': '자몽', 'mango': '망고', 'piney hops': '솔향 홉', 'tropical fruit': '열대 과일', 'hazy': '헤이지', 'juicy': '쥬시', 'roasted malt': '로스팅 몰트', 'coffee': '커피', 'bourbon barrel': '버번 배럴', 'fudge': '퍼지', 'chocolate': '초콜릿', 'barrel': '배럴', 'melon': '멜론', 'clean finish': '깔끔한 피니시', 'white peach': '백도', 'umami': '감칠맛', 'silky': '실키', 'subtle melon': '은은한 멜론', 'smooth': '부드러움', 'green apple': '청사과', 'mineral': '미네랄', 'clean': '깔끔함', 'grain': '곡물', 'acidity': '산미', 'rice': '쌀', 'quiet sweetness': '잔잔한 단맛', 'creamy': '크리미', 'light': '가벼움', 'gooseberry': '구스베리', 'lime': '라임', 'oyster shell': '굴 껍데기', 'apricot': '살구', 'flint': '부싯돌', 'cassis': '카시스', 'cedar': '삼나무', 'velvet tannin': '벨벳 같은 타닌', 'dark berry': '검은 베리', 'rose': '장미', 'blackberry': '블랙베리', 'mocha': '모카', 'brioche': '브리오슈', 'crisp bubbles': '산뜻한 기포'};
const noteText = (n: string): string => tr(n, NOTE_KO[n.toLowerCase()] || n);

const HERO_KO: Record<string, string> = {
  'whisky_wp_0281': '다시 토스팅한 와인 바리크에서 숙성한 캐스크 스트렝스 원액. 검붉은 과일과 다크 초콜릿, 캐스크 스트렝스 특유의 밀도 있는 질감.',
  'beer_2818': '복합적인 에스테르가 셰리 캐스크 위스키 계열에 닿을 듯 가까워요 — 주종의 경계가 흐려지는 곳.',
  'whisky_wp_0441': '미즈나라 오크에서 오는 백단향과 스파이스. 일본 싱글 몰트의 기준이 되는 한 병.',
  'sake_0474': '쌀을 아주 많이 깎아 극도로 깔끔한 맛 — 향미 우주의 "깔끔함" 쪽 끝.',
};

const HERO: Record<string, Hero> = {
  'whisky_wp_0281': { delta: 4.2, radar: [4.5, 2, 4.5, 3.5, 1, 4.2], body: 'Cask-strength spirit matured in re-toasted wine barriques. Dark red fruit, dark chocolate, and dense cask-strength texture.' },
  'beer_2818': { delta: 0.8, radar: [4.6, 3, 0.8, 3.4, 0.4, 3.2], body: 'A showcase of complex esters brushing up against the sherry-cask whisky cluster — where category boundaries blur.' },
  'whisky_wp_0441': { delta: 2.1, radar: [3.4, 3.2, 4, 2.4, 1.4, 3], body: 'Sandalwood and spice notes from Mizunara oak. The defining benchmark of Japanese single malt.' },
  'sake_0474': { delta: 1.4, radar: [3.4, 4.2, 0.6, 0.8, 0, 3], body: 'Highly polished rice for an extremely clean profile — the "clean" pole of the flavor universe.' },
};

function hash(s: string, n: number): number {
  let x = 2166136261;
  for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); }
  x ^= n * 2654435761; x >>>= 0;
  return (x % 1000) / 1000 - 0.5;
}

// 국가 배정 — world-atlas countries의 ISO 숫자 id 기준
// 국가 코드는 world-atlas·도감과 같은 3자리(예: '056' 벨기에, '036' 호주) — 2자리면 지구본 색·국가 집계에서 빠진다
const CO: Record<string, string[]> = {
  '158': ['whisky_wp_0281', 'whisky_wp_0280'],
  '826': ['whisky_wd_0695', 'whisky_wd_0230', 'whisky_wp_0197', 'whisky_wp_0204', 'whisky_0396', 'whisky_wp_0049', 'whisky_wd_0467', 'whisky_wp_0029', 'whisky_wp_0297', 'whisky_wp_0293', 'whisky_wp_0395', 'whisky_wd_0273', 'whisky_wp_0124', 'whisky_wp_0212', 'whisky_wp_0223', 'whisky_wp_0274', 'whisky_0731'],
  '392': ['whisky_wp_0441', 'jpwhisky_001', 'whisky_wp_0237', 'sake_0474', 'sake_0081', 'sake_0232', 'sake_0010', 'sake_0527', 'sake_0068', 'sake_0149'],
  '840': ['whisky_wp_0113', 'whisky_wp_0329', 'whisky_wp_0429', 'whisky_wp_0438', 'whisky_wp_0152', 'beer_19417', 'beer_22373', 'beer_45761', 'beer_2491', 'beer_2490', 'wine_028151', 'wine_078245'],
  '056': ['beer_2818', 'beer_2817', 'beer_18363', 'beer_0588', 'beer_13305'],
  '372': ['beer_2618'], '554': ['wine_031782'],
  '250': ['wine_085368', 'wine_038994', 'wine_095065'], '276': ['wine_005194'],
  '380': ['wine_009655', 'wine_124788'], '036': ['wine_029787'],
};

const C_KO: Record<string, string> = { '158': 'Taiwan', '826': 'United Kingdom', '392': 'Japan', '840': 'United States', '056': 'Belgium', '372': 'Ireland', '554': 'New Zealand', '250': 'France', '276': 'Germany', '380': 'Italy', '036': 'Australia' };

const CBY: Record<string, string> = {};
Object.keys(CO).forEach((c) => { CO[c].forEach((id) => { CBY[id] = c; }); });

// 시음 기록 — 첫 접속엔 비어 있음(별자리 텅 빔·지구본 ??? 핀). 계정별로 DB에서 로드해 채움.
// 시드 바틀과 도감(데이터셋) 바틀을 함께 담기 위해 레코드로 관리 — 국가별 집계·별자리 렌더에 사용.
const drunkSet = new Set<string>();
const tastedRecs = new Map<string, TastedRecord>();

const R = 2.27; // 코어 구 표면 반지름

// 실제 원산지 좌표 [lat, lon] — 증류소/양조장/와이너리 소재지 기준
const LL: Record<string, [number, number]> = {
  'whisky_wp_0281': [24.75, 121.75], 'whisky_wp_0280': [24.75, 121.75],
  'whisky_wd_0695': [57.48, -3.2], 'whisky_wd_0230': [57.48, -3.2], 'whisky_wp_0197': [57.51, -2.62], 'whisky_wp_0204': [57.4, -3.31],
  'whisky_0396': [57.47, -3.23], 'whisky_wp_0049': [57.45, -3.13], 'whisky_wd_0467': [57.4, -3.2],
  'whisky_wp_0029': [55.64, -6.1], 'whisky_wp_0297': [55.63, -6.15], 'whisky_wp_0293': [55.63, -6.13], 'whisky_wp_0395': [57.3, -6.35],
  'whisky_wd_0273': [55.76, -6.29], 'whisky_wp_0124': [55.85, -6.11],
  'whisky_wp_0441': [34.89, 135.67], 'jpwhisky_001': [34.7, 135.5], 'whisky_wp_0237': [35.83, 138.35],
  'whisky_wp_0212': [57.46, -3.12], 'whisky_wp_0223': [57.34, -3.35], 'whisky_wp_0274': [55.61, -4.5], 'whisky_0731': [55.95, -4.57],
  'whisky_wp_0113': [38.2, -84.87], 'whisky_wp_0329': [37.65, -85.35], 'whisky_wp_0429': [38.03, -84.9], 'whisky_wp_0438': [38.05, -84.73], 'whisky_wp_0152': [38.19, -84.88],
  'beer_2818': [50.99, 3.8], 'beer_2817': [51.07, 4.28], 'beer_18363': [50.05, 4.32],
  'beer_0588': [51.3, 4.68], 'beer_13305': [50.13, 5.58],
  'beer_19417': [41.88, -87.65], 'beer_22373': [32.7, -117.2], 'beer_45761': [39.73, -121.84],
  'beer_2618': [53.34, -6.29], 'beer_2491': [41.87, -87.66], 'beer_2490': [42.96, -85.67],
  'sake_0474': [34.17, 132.18], 'sake_0081': [38.4, 140.1], 'sake_0232': [37.46, 138.86],
  'sake_0010': [40.82, 140.74], 'sake_0527': [33.18, 130.02], 'sake_0068': [38.85, 139.9], 'sake_0149': [36.8, 139.1],
  'wine_031782': [-41.5, 173.9], 'wine_085368': [47.8, 3.8], 'wine_005194': [49.92, 7.07], 'wine_038994': [47.33, 2.83],
  'wine_028151': [38.44, -122.4], 'wine_078245': [38.46, -122.42], 'wine_009655': [44.61, 7.94], 'wine_029787': [-34.5, 138.95],
  'wine_095065': [49.04, 3.96], 'wine_124788': [44.9, 8.2],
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
  const h = HERO[r[0]];
  const hero: Hero | null = h ? { delta: h.delta, radar: h.radar, get body() { return tr(h.body, HERO_KO[r[0]] || h.body); } } : null;
  const notes = r[7].split('·');
  const named = r[1] !== r[2];
  const names: Names = withKoName(r[0], { n: LABEL[r[0]] ?? r[2], nk: named ? r[1] : null, ne: named ? r[2] : null });
  return {
    id: r[0], names, get ko() { return displayName(names); }, en: r[2], cat: r[3], cl: r[4], abv: r[5], price: r[6],
    get notes() { return notes.map(noteText); }, lbl: !!r[8], pos, fpos: fp, country: CBY[r[0]] || null,
    get subKo() { return CATS[r[3]].ko + ' · ' + cl.ko; }, hero,
    delta: hero ? hero.delta : +(hash(r[0], 9) * 7).toFixed(1),
  };
});

const byId: Record<string, Bottle> = {};
list.forEach((b) => { byId[b.id] = b; });

// 시드 바틀의 기록은 이름을 시드에 맞춘다 — 카드·검색은 시드의 이름을, 목록·별자리는 기록의 이름을 보여 주므로 다르면
// 같은 술이 두 이름으로 나온다. 예전 기록에는 로마자나 상품 ID가 이름으로 들어 있다.
// 시드가 아니어도 앱이 한국어 이름을 아는 맥주·와인이면 채운다 — 온보딩·스캔·다른 기기, 어디서 온 기록이든 별 이름이 같다.
const withSeedNames = (r: TastedRecord): TastedRecord => {
  const seed = byId[r.id];
  return seed && !seed.src ? { ...r, ...seed.names } : withKoName(r.id, r);
};

// 와인 기록의 계열은 불러올 때마다 다시 정한다 — 예전 앱이 소개 글로 짐작해 저장한 기록에는 화이트로 적힌 레드 와인이 많다.
const withWineFamily = (r: TastedRecord): TastedRecord =>
  (r.cat === 'wine' ? { ...r, cl: byId[r.id]?.cl ?? wineFamily(r) ?? r.cl } : r);

// 시음 레코드 → 표시용 Bottle. 데이터셋(도감) 바틀은 seed 목록에 없어 카드·상세에서 이걸로 폴백.
// pos/fpos는 UI에서 쓰지 않아 더미 — 3D 엔진은 자체 _byId로 실제 좌표를 계산한다.
function recordToBottle(r: TastedRecord): Bottle {
  const cl = CL[r.cl];
  const names: Names = { n: r.n, nk: r.nk, ne: r.ne };
  return {
    // sub(서버 주종 원문)는 한국어일 때가 있다("테네시 위스키") — 영어 화면에서는 카드·상세 부제에 쓰지 않는다
    id: r.id, names, get ko() { return displayName(names); }, en: r.sub && (getLang() === 'ko' || !/[가-힣]/.test(r.sub)) ? r.sub : '', cat: r.cat, cl: r.cl, abv: r.abv ?? 0,
    price: 0, notes: [], lbl: true, pos: [0, 0, 0], fpos: [0, 0, 0],
    country: r.iso, get subKo() { return CATS[r.cat].ko + (cl ? ' · ' + cl.ko : ''); }, hero: null, delta: 0, src: 'dataset',
    desc: r.desc || undefined, region: r.rg || undefined, source: r.src || undefined,
    radar: r.radar && r.radar.length === 6 ? r.radar : undefined,
  };
}

// en 자리에는 시드면 영어 이름, 시음 기록이면 서버의 세부 종류가 들어 있다 — 이름이 아닐 때만 부제로 쓴다
export const subtitleOf = (b: Bottle): string => (b.en === b.names.n || b.en === b.names.ne ? '' : b.en);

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
  countries: C_KO, // 영어 이름(시드 국가) — 화면에는 countryName(iso)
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
  dogamToBottle(b: Names & { id: string; cat: Cat; cl: string; abv: number | null; rg?: string | null; sub?: string | null; desc?: string | null; src?: string | null; radar?: number[] | null }, iso: string): Bottle {
    return recordToBottle({ id: b.id, iso, cat: b.cat, cl: b.cl, abv: b.abv, n: b.n, nk: b.nk, ne: b.ne, sub: b.sub ?? null, rg: b.rg ?? null, desc: b.desc ?? null, src: b.src ?? null, radar: b.radar ?? null });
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
    recs.forEach((r) => BU.addTastedRec(r));
  },
  addTastedRec(r: TastedRecord) { drunkSet.add(r.id); tastedRecs.set(r.id, withWineFamily(withSeedNames(r))); },
  // 시음 기록의 이름만 바꾼다. 그사이 취소한 기록은 되살리지 않고, 다시 등록한 기록의 날짜는 그대로 둔다. 바꾼 것이 있으면 true
  renameTasted(renames: Rename[]): boolean {
    const mine = renames.filter((x) => tastedRecs.has(x.id));
    mine.forEach(({ id, n, nk, ne }) => BU.addTastedRec({ ...tastedRecs.get(id)!, n, nk, ne }));
    return mine.length > 0;
  },
  removeTastedRec(id: string) { drunkSet.delete(id); tastedRecs.delete(id); },
  tastedList(): TastedRecord[] { return Array.from(tastedRecs.values()); },
  // 우주 화면 검색 — 시음한 바틀(스캔·도감 등록 포함) 먼저, 그다음 기본 바틀. 이름·부제·노트·주종 원문·지역에서 찾는다.
  search(q: string, limit = 6, exclude?: string | null): Bottle[] {
    const qt = q.trim().toLowerCase();
    if (!qt) return [];
    const seen = new Set<string>();
    const out: Bottle[] = [];
    const hit = (b: Bottle, r?: TastedRecord) => matchesName(b.names, qt, b.en, b.notes.join(' '), r?.sub, r?.rg);
    const push = (b: Bottle | undefined, r?: TastedRecord) => {
      if (!b || out.length >= limit || seen.has(b.id) || b.id === exclude || !hit(b, r)) return;
      seen.add(b.id); out.push(b);
    };
    tastedRecs.forEach((r) => push(byId[r.id] || recordToBottle(r), r));
    list.forEach((b) => push(b));
    return out;
  },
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
