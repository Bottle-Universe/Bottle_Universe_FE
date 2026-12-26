// starter.ts — 앱이 이름을 아는 술 목록. id 는 모두 서버 상품 id.
// 온보딩(첫 잔 카드·이름 찾기)과 바틀 길잡이의 두 리스트(bottleGuide.ts), 향미 점수가 아직 없는 술의 길잡이 별(guides.ts)에 함께 쓴다.
// 도감의 계열(cl)은 소개 글까지 훑어 붙인 값이라 어긋날 때가 있어, 여기 있는 술은 계열을 직접 적었다.
import { BU } from './bottles';
import type { Bottle, Cat, TastedRecord } from './bottles';
import { nameKey, withKoName } from './localNames';
import { matchesName, squash } from './names';
import type { Names } from './names';

// kind = "같은 ○○예요"라고 말할 수 있는 묶음(guides.ts KIND). 비었거나 표에 없으면 그런 말을 하지 않는다
export interface Starter { id: string; names: Names; cat: Cat; cl: string; kind: string; abv: number | null; iso: string | null }

// 이름 — 위스키·사케는 [라벨, 한국어, 영어]를 도감 데이터와 똑같이 적는다(어긋나면 tests/collection/names.test.mjs 가 알려 준다).
// 맥주·와인은 도감의 이름이 카드에 쓰기에는 길어, 원래 이름만 적고 localNames.ts 의 짧은 이름을 쓴다
type Row = [id: string, name: string | [string, string, string], cat: Cat, cl: string, kind: string, abv: number | null, iso: string];
// 이름만 들어도 떠올릴 수 있는 술
const ROWS: Row[] = [
  // 주종마다 앞의 네 개가 온보딩의 첫 잔 카드 — 모두 사진이 있는 상품
  ['whisky_1260', ['Glenfiddich 12 year old', '글렌피딕 12년', 'Glenfiddich 12 Year Old'], 'whisky', 'light', 'malt', 40, '826'],
  ['whisky_wd_0547', ['Balvenie DoubleWood 12 year old', '발베니 12년 더블우드', 'Balvenie 12 Year Old DoubleWood'], 'whisky', 'sherry', 'malt', 43, '826'],
  ['whisky_0777', ['Johnnie Walker Black Label 12 year old', '조니워커 블랙 라벨 12년', 'Johnnie Walker Black Label 12 Year Old'], 'whisky', 'light', 'blend', 40, '826'],
  ['whisky_wd_0695', ['Macallan 12 year old Sherry Oak', '맥캘란 12년 셰리 오크', 'Macallan 12 Year Old Sherry Oak'], 'whisky', 'sherry', 'malt', 43, '826'],
  ['whisky_0731', ['Ballantine’s 17 year old', '발렌타인 17년', "Ballantine's 17 Year Old"], 'whisky', 'light', 'blend', 40, '826'],
  ['whisky_wp_0329', ["Maker's Mark", '메이커스 마크', "Maker's Mark"], 'whisky', 'bourbon', 'american', 45, '840'],
  ['whisky_wp_0429', ['Wild Turkey 101', '와일드 터키 101', 'Wild Turkey 101'], 'whisky', 'bourbon', 'american', 50.5, '840'],
  ['whisky_wp_0113', ['Buffalo Trace', '버팔로 트레이스', 'Buffalo Trace'], 'whisky', 'bourbon', 'american', 45, '840'],
  ['jpwhisky_001', ['Hibiki Japanese Harmony', '히비키 하모니', 'Hibiki Japanese Harmony'], 'whisky', 'light', 'japanese', 43, '392'],
  ['jpwhisky_011', ['Yamazaki 12 Year Old', '야마자키 12년', 'Yamazaki 12 Year Old'], 'whisky', 'light', 'japanese', 43, '392'],
  ['whisky_wp_0262', ['Jameson', '제임슨', 'Jameson'], 'whisky', 'light', 'irish', 40, '372'],
  ['whisky_wd_0162', ['Ardbeg 10 year old', '아드벡 10년', 'Ardbeg 10 Year Old'], 'whisky', 'peat', 'malt', 46, '826'],
  ['whisky_wp_0293', ['Lagavulin 16', '라가불린 16년', 'Lagavulin 16 Year Old'], 'whisky', 'peat', 'malt', 43, '826'],
  ['whisky_wp_0395', ['Talisker 10', '탈리스커 10년', 'Talisker 10 Year Old'], 'whisky', 'peat', 'malt', 45.8, '826'],
  ['whisky_wp_0198', ['GlenDronach 12 Original', '글렌드로낙 12년 오리지널', 'Glendronach 12 Year Old Original'], 'whisky', 'sherry', 'malt', 43, '826'],

  ['beer_1185', 'Heineken Lager Beer', 'beer', 'lager', 'lager', 5, '528'],
  ['beer_1308', 'Asahi Super Dry', 'beer', 'lager', 'lager', 5, '392'],
  ['beer_3101', 'Hoegaarden Original White Ale', 'beer', 'belgian', 'belgian', 4.9, '056'],
  ['beer_2618', 'Guinness Extra Stout (Original)', 'beer', 'stout', 'stout', 5.6, '372'],
  ['beer_1098', 'Kirin Ichiban', 'beer', 'lager', 'lager', 5, '392'],
  ['beer_1190', 'Kronenbourg 1664', 'beer', 'lager', 'lager', 5.5, '250'],
  ['beer_08261', 'Tsingtao Pure Draft', 'beer', 'lager', 'lager', 4.8, '156'],
  ['beer_1019', 'Corona Extra', 'beer', 'lager', 'lager', 4.6, '484'],
  ['beer_1017', 'Budweiser', 'beer', 'lager', 'lager', 5, '840'],
  ['beer_2619', "Murphy's Irish Stout", 'beer', 'stout', 'stout', 4, '372'],
  ['beer_2692', 'Old Rasputin', 'beer', 'stout', 'stout', 9, '840'],
  ['beer_19417', 'Goose IPA', 'beer', 'hoppy', 'hoppy', 5.9, '840'],
  ['beer_45761', 'Hazy Little Thing IPA', 'beer', 'hoppy', 'hoppy', 6.7, '840'],
  ['beer_0802', '60 Minute IPA', 'beer', 'hoppy', 'hoppy', 6, '840'],

  ['sake_0474', ['獺祭', '닷사이', 'Dassai'], 'sake', 'ginjo', 'ginjo', 16, '392'],
  ['sake_0232', ['久保田', '쿠보타', 'Kubota'], 'sake', 'ginjo', 'ginjo', 15.6, '392'],
  ['sake_0209', ['八海山', '핫카이산', 'Hakkaisan'], 'sake', 'ginjo', 'ginjo', null, '392'],
  ['sake_0586', ['月桂冠', '월계관', 'Gekkeikan'], 'sake', 'junmai', 'junmai', null, '392'],
  ['sake_0413', ['白鶴', '하쿠츠루', 'Hakutsuru'], 'sake', 'junmai', 'junmai', null, '392'],
  ['sake_0189', ['上善如水', '죠젠미즈노고토시', 'Jozen Mizu no Gotoshi'], 'sake', 'ginjo', 'ginjo', null, '392'],
  ['sake_0010', ['田酒', '덴슈', 'Denshu'], 'sake', 'ginjo', 'ginjo', 16, '392'],

  // 와인의 도수는 라벨에 적힌 값(도감의 와인 도수는 추정치다, abv.ts). 빈티지에 따라 조금 다를 수 있다
  ['wine_037250', 'Casillero del Diablo Cabernet Sauvignon', 'wine', 'red', 'red', 13.5, '152'],
  ['wine_072420', 'Yellow Tail Malbec', 'wine', 'red', 'red', 13.5, '036'],
  ['wine_030728', 'Moët & Chandon Impérial Brut', 'wine', 'spark', 'spark', 12, '250'],
  ['wine_114347', 'Cloudy Bay Sauvignon Blanc', 'wine', 'white', 'white', 13.5, '554'],
  ['wine_076698', '19 Crimes Red', 'wine', 'red', 'red', 13.5, '036'],
  ['wine_020171', 'Veuve Clicquot Yellow Label Brut', 'wine', 'spark', 'spark', 12.5, '250'],
  ['wine_033554', 'Kim Crawford Sauvignon Blanc', 'wine', 'white', 'white', 12.5, '554'],
  ['wine_095138', 'Oyster Bay Sauvignon Blanc', 'wine', 'white', 'white', 13, '554'],
];

// 좋아하는 맛으로 추천할 때(tastes.ts) 더 필요한 술. 덜 알려졌거나 맛이 치우쳐 있어 첫 잔 카드와 같은 종류 추천에는 쓰지 않는다
const MORE_ROWS: Row[] = [
  ['beer_07217', 'Lindemans Pêche', 'beer', 'belgian', 'belgian', 2.5, '056'],
  ['beer_07567', 'Lindemans Framboise', 'beer', 'belgian', 'belgian', 2.5, '056'],
  ['beer_20313', 'Organic Honeydew', 'beer', 'hoppy', 'hoppy', 5, '826'],
  ['beer_22960', 'Organic Chocolate Stout', 'beer', 'stout', 'stout', 5, '826'],
  ['beer_1492', 'Aecht Schlenkerla Rauchbier Märzen', 'beer', 'lager', 'lager', 5.4, '276'],
  ['beer_2982', 'Erdinger Weissbier Dunkel', 'beer', 'belgian', '', 5.3, '276'],
  ['beer_24288', 'Innis & Gunn Original', 'beer', 'stout', '', 6.6, '826'],
  ['beer_1984', 'Anchor Porter', 'beer', 'stout', 'stout', 5.6, '840'],

  ['wine_069666', 'Apothic Crush', 'wine', 'red', 'red', 13.9, '840'],
  ['wine_069275', 'Apothic Red', 'wine', 'red', 'red', 13.5, '840'],
  ['wine_098238', 'Apothic White', 'wine', 'white', 'white', 12.5, '840'],
  ['wine_037440', 'Dow’s 20 Year Old Tawny Port', 'wine', 'red', 'dessert', 20, '620'],
  ['wine_005240', 'González Byass Nectar Pedro Ximénez', 'wine', 'white', 'dessert', 15, '724'],
  ['wine_038911', 'Lustau Medium Golden Sherry', 'wine', 'white', 'dessert', 18.5, '724'],
  ['wine_050448', 'Barista Pinotage', 'wine', 'red', 'red', 13, '710'],
  ['wine_092651', 'Josh Cellars Chardonnay', 'wine', 'white', 'white', 13.5, '840'],
  ['wine_049252', 'Alamos Chardonnay', 'wine', 'white', 'white', 13.5, '032'],
  ['wine_094598', 'Bogle Chardonnay', 'wine', 'white', 'white', 14.5, '840'],
  ['wine_093940', 'Alamos Selección Malbec', 'wine', 'red', 'red', 13.5, '032'],
  ['wine_110907', 'Josh Cellars Pinot Noir', 'wine', 'red', 'red', 13.5, '840'],
  ['wine_080169', 'Meiomi Chardonnay', 'wine', 'white', 'white', 13.5, '840'],
  ['wine_087743', 'Taylor Fladgate 10 Year Old Tawny Port', 'wine', 'red', 'dessert', 20, '620'],
  ['wine_063758', 'Château Dereszla Tokaji Aszú 5 Puttonyos', 'wine', 'white', 'dessert', 11, '348'],
  ['wine_055559', 'Freixenet Cordon Rosado', 'wine', 'spark', 'spark', 11.5, '724'],

  ['whisky_wp_0231', ['Glenmorangie 10 Original', '글렌모렌지 오리지널 10년', 'Glenmorangie Original 10 Year Old'], 'whisky', 'light', 'malt', 40, '826'],
  ['whisky_wd_0582', ['Dalmore 12 year old', '달모어 12년', 'Dalmore 12 Year Old'], 'whisky', 'sherry', 'malt', 40, '826'],
  ['whisky_1197', ['Chivas Regal 12 year old', '시바스 리갈 12년', 'Chivas Regal 12 Year Old'], 'whisky', 'light', 'blend', 40, '826'],
  ['whisky_wp_0002', ['Aberfeldy 12', '애버펠디 12년', 'Aberfeldy 12 Year Old'], 'whisky', 'light', 'malt', 40, '826'],
  ['whisky_wd_0561', ['Johnnie Walker Gold Label Reserve', '조니워커 골드 라벨 리저브', 'Johnnie Walker Gold Label Reserve'], 'whisky', 'light', 'blend', 40, '826'],
  ['whisky_wd_0186', ['Glenmorangie 14 year old Quinta Ruban', '글렌모렌지 퀸타루반 14년', 'Glenmorangie Quinta Ruban 14 Year Old'], 'whisky', 'sherry', 'malt', 46, '826'],
];

const starters = (rows: Row[]): Starter[] => rows.map(([id, name, cat, cl, kind, abv, iso]) => {
  const [n, nk, ne] = typeof name === 'string' ? [name, null, null] : name;
  return { id, names: withKoName(id, { n, nk, ne }), cat, cl, kind, abv, iso };
});
export const STARTERS = starters(ROWS);
const MORE = starters(MORE_ROWS);
const byId = new Map([...STARTERS, ...MORE].map((s) => [s.id, s]));
export const starterOf = (id: string): Starter | undefined => byId.get(id);

// 위 목록에 없어도 앱이 품고 있는 바틀(보모어·듀벨·돔 페리뇽…)이면 같은 모양으로 돌려준다
const ofSeed = (b: Bottle): Starter => ({ id: b.id, names: b.names, cat: b.cat, cl: b.cl, kind: '', abv: b.abv || null, iso: b.country });
export function drinkOf(id: string): Starter | undefined {
  const seed = BU.get(id);
  return byId.get(id) ?? (seed && ofSeed(seed));
}

export const FIRST_CATS: Cat[] = ['whisky', 'wine', 'beer', 'sake'];
export const firstGlasses = (cat: Cat): Starter[] => STARTERS.filter((s) => s.cat === cat).slice(0, 4);

// 서버를 기다리지 않고 바로 별이 되게
export const starterRecord = (s: Starter, at: number): TastedRecord => ({ id: s.id, iso: s.iso, cat: s.cat, cl: s.cl, abv: s.abv, ...s.names, at });

// 이름 찾기 — 한글·영어 이름 모두, 띄어쓰기나 소리가 같은 다른 표기는 무시(names.ts). 위 목록에 앱이 품고 있는 나머지 바틀까지 찾고,
// 그 이름으로 시작하는 술을 앞에 둔다. 영어 이름이 따로 없는 술은 원래 이름이 영어 이름이다
const listed = new Set([...byId.values()].map((s) => nameKey(s.names)));
const FINDABLE = [
  ...byId.values(),
  ...BU.list.filter((b) => !byId.has(b.id) && !listed.has(nameKey(b.names))).map(ofSeed),
].map((s) => ({ s, look: { ...s.names, ne: s.names.ne ?? s.names.n } }));
export function searchStarters(q: string, limit = 5): Starter[] {
  const k = squash(q);
  if (!k) return [];
  const hits = FINDABLE.filter((o) => matchesName(o.look, q));
  const first = ({ look }: (typeof hits)[number]) => [look.n, look.nk, look.ne].some((v) => squash(v ?? '').startsWith(k));
  return [...hits.filter(first), ...hits.filter((o) => !first(o))].slice(0, limit).map((o) => o.s);
}
