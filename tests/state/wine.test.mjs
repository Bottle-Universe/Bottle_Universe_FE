// 와인의 계열(레드·화이트·스파클링) — 품종과 이름으로 정하기, 앱에 든 도감 데이터, 저장된 기록과 별의 자리
// 실행: npm run test:state
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { act } from 'react';
import { loginBody, mockFetch, reply } from '../auth/helpers.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';
const { mount, press, settle, unmount } = await import('./mount.mjs');
const { default: DetailScreen } = await import('../../src/screens/DetailScreen.tsx?flags=pub0,desc0');
const { setSession } = await import('../../src/auth/session.ts');
const { setLang } = await import('../../src/i18n/index.ts');
const { wineByNote, wineCluster, wineKind } = await import('../../src/data/wine.ts');
const { wineFamily } = await import('../../src/data/wineFamily.ts');
const { BU } = await import('../../src/data/bottles.ts');
const { accountId, db } = await import('../../src/data/db.ts');
const { STARTERS, starterOf } = await import('../../src/data/starter.ts');
const { adapter, clusterFor } = await import('../../src/data/adapter.ts');
const { serverRow } = await import('../../src/data/atlas.ts');
const { productToCandidate } = await import('../../src/scan/recognizer.ts');
const { flavorPos } = await import('../../src/three/places.ts');

const same = (kind, list, f) => { for (const x of list) assert.equal(f(x), kind, JSON.stringify(x)); };
const byName = (name) => wineKind('', name);

beforeEach(() => { asyncStore.__reset(); setLang('ko'); mockFetch(async () => reply(404, { error: { code: 'not_found' } })); });
afterEach(() => BU.resetTasted([]));

test('품종으로 색을 정한다 — 소개 글에 품종이 나오지 않아도 된다', () => {
  const byVariety = (v) => wineKind(v, '');
  same('red', ['Pinot Noir', 'Cabernet Sauvignon', 'Bordeaux-style Red Blend', 'Tinto Fino', 'Blaufränkisch', 'St. Laurent', "Nero d'Avola", 'Öküzgözü', 'Port', 'Portuguese Red', '피노 누아'], byVariety);
  same('white', ['Chardonnay', 'Sauvignon Blanc', 'Grüner Veltliner', 'Gewürztraminer', 'Grenache Blanc', 'Tempranillo Blanco', 'Tinta Negra Mole', 'Sherry', 'White Blend', '소비뇽 블랑'], byVariety);
  same('rose', ['Rosé', 'Portuguese Rosé', 'Rosado', 'Rosato', '로제'], byVariety);
  same('spark', ['Champagne Blend', 'Sparkling Blend', 'Glera', 'Lambrusco', 'Moscato', '스파클링 와인'], byVariety);
  same(null, ['', 'Other', 'Pallagrello'], byVariety);
});

test('품종 칸이 없으면 이름으로 — 유럽 와인은 산지만 적혀 있어도 안다', () => {
  same('red', [
    'Domaine Serene 2012 Evenstad Reserve Pinot Noir (Willamette Valley)', 'Marchesi di Barolo 2008 Riserva  (Barolo)', 'Louis Jadot 2010 Les Suchots Premier Cru  (Vosne-Romanée)',
    'Château Léoville Barton 2010  Saint-Julien', 'Château Cheval Blanc 2015', 'Penfolds Bin 389 Cabernet Shiraz 2019', 'Fonseca NV Bin No. 27 Reserve  (Port)', '19 Crimes Red',
  ], byName);
  same('white', [
    'William Fèvre 2006 Montmains Premier Cru  (Chablis)', "Donnhoff 2015 Oberhäuser Leistenberg Kabinett Riesling (Nahe)", 'Château Rieussec 2011  Sauternes', 'Cloudy Bay Sauvignon Blanc 2022',
    'Fonseca NV Siroco White  (Port)', 'Emilio Lustau NV Solera Reserva Don Nuño Dry Oloroso Sherry (Jerez)',
  ], byName);
  same('rose', ['Château Miraval 2016 Rosé (Côtes de Provence)', 'E. Guigal 2015  Tavel', 'Beringer White Zinfandel', 'Mateus NV Rosado (Portugal)'], byName);
  same('spark', ['Krug NV Grande Cuvée Brut  (Champagne)', 'Juvé y Camps 2010 Reserva de la Familia  (Cava)', 'Ferrari 2004 Perlé Chardonnay (Trento)', "La Spinetta 2015 Bricco Quaglia  (Moscato d'Asti)", 'Freixenet Cordon Rosado'], byName);
  same(null, ['Opus One 2006', '', 'Dominus Estate 2010  Napa Valley'], byName);
  assert.equal(wineKind('', 'Dom Pérignon 2012', 'Champagne'), 'spark', '이름으로 모르면 지역으로');
  assert.equal(wineKind('', 'Château Rieussec 2011  Sauternes', 'Bordeaux'), 'white', '지역은 이름으로 모를 때만');
});

test('와이너리·산지·밭의 이름에 든 낱말에 속지 않는다', () => {
  same('red', [
    'Brutocao 2010 Merlot (Mendocino)', "Cava d'Onice 2010  Brunello di Montalcino", 'Bric Cenciurio 2013 Coste di Rose  (Barolo)',
    'Domaine de Bel Air 2015 Granits Rosés  (Fleurie)', 'Valentin Bianchi 2012 Enzo Bianchi Red (San Rafael)', 'I Balzini 2002 White Label Red (Colli della Toscana Centrale)', 'White Rose 2010 Pinot Noir (Dundee Hills)',
    'Shafer 2012 Hillside Select Cabernet Sauvignon (Diamond Mountain District)',
  ], byName);
  same('white', [
    'Red Newt 2010 Dry Riesling (Finger Lakes)', 'Grandes Vinos y Viñedos 2014 Corona de Aragón Macabeo-Chardonnay (Cariñena)', 'Chateau Grand Traverse 2012 Dry Riesling (Old Mission Peninsula)',
    'Oveja Negra 2013 Reserva Sauvignon Blanc-Carmenère White (Maule Valley)', 'Royal Tokaji 2013 Red Label 5 Puttonyos Aszú (Tokaji)', 'Bret Brothers 2008 Climat la Côte Rôtie  (Saint-Véran)',
  ], byName);
  // 레드 품종으로 만든 화이트와 로제
  assert.equal(wineKind('Pinot Noir', 'Left Coast Cellars 2016 White Pinot Noir (Willamette Valley)'), 'white');
  assert.equal(wineKind('Malbec', 'Vicentin 2016 Blanc de Malbec (Mendoza)'), 'white');
  assert.equal(wineKind('Nebbiolo', "Pasquale Pelissero 2012 Crosè' Nebbiolo (Langhe)"), 'rose');
  // 품종을 알면 밭의 이름에 든 색보다 품종이 먼저
  assert.equal(wineKind('Pinot Noir', 'Domaine A. Machard de Gramont 2010 Clos Blanc Premier Cru  (Pommard)'), 'red');
  assert.equal(wineKind('Riesling', 'Dr. Loosen 2009 Red Slate Dry Riesling (Mosel)'), 'white');
});

test('모스카토는 스파클링 — 파시토·드라이처럼 탄산이 없는 것이 분명하면 아니다', () => {
  const moscato = (name) => wineKind('Moscato', name);
  same('spark', ["Vietti 2015 Cascinetta  (Moscato d'Asti)", 'Barefoot NV Moscato (California)', 'Il Conte d\'Alba NV Stella Rosa Imperiale Moscato (Piedmont)'], moscato);
  same('white', ['Planeta 2010  Passito di Noto', 'Uvaggio 2015 Secco Moscato (Lodi)', 'Planeta 2015 Bianco Dry Moscato (Noto)', 'Benanti 2009 Il Musico Moscato (Sicilia)'], moscato);
  assert.equal(wineKind('Moscato Giallo', 'Manincor 2011 Moscato Giallo (Alto Adige)'), 'white');
  assert.equal(moscato('Franz Haas 2009 Moscato Rosa Moscato (Alto Adige)'), 'red');
  same('white', ['플라네타 모스카토 디 노토 2016', '돈나푸가타 모스카토 디 판텔레리아', '베난티 시칠리아 모스카토'], byName);
});

test('스파클링만 나는 지역이면 이름에 로제나 품종만 적혀 있어도 스파클링', () => {
  assert.equal(wineKind('', '뽀므리 팝 로제', 'Champagne'), 'spark');
  assert.equal(wineKind('', 'Thiénot 2008 Cuvée Garance Pinot Noir', 'Champagne'), 'spark');
  assert.equal(wineKind('', 'Juvé y Camps Rosado', 'Cava'), 'spark');
  assert.equal(wineKind('', 'Ferrari 2004 Perlé Chardonnay', 'Trento'), 'spark');
  assert.equal(wineKind('', "Michele Chiarlo Barbera d'Asti", 'Asti'), 'red', '아스티에서는 레드도 난다');
});

test('아주 긴 이름도 바로 끝난다 — 스캔한 글은 길이를 알 수 없다', () => {
  const at = performance.now();
  for (const tail of [' ', '\n', '(', '(a', '2019 '].map((s) => s.repeat(100000))) assert.equal(wineKind('Merlot', 'A 2019' + tail), 'red');
  assert.ok(performance.now() - at < 2000);
});

test('웹에서 찾은 와인은 이름이 한국어일 수 있다', () => {
  same('red', ['몬테스 알파 까베르네 소비뇽 2019', '슈발 블랑 2015', '샤또 마고 2015', '파이니스트 바롤로', '콘차이토로 디아블로 데블스 레드', '테일러 토니 포트 10년', '이기갈 코트 로티', '니포짜노 리제르바', '킨타 두 크라스토 토리가 나시오날'], byName);
  same('white', ['클라우디 베이 소비뇽 블랑', '킴 크로포드 샤도네이', '루이 자도 샤블리', '에라스 화이트 피노 누아', '테일러 화이트 포트', '아벨레다 비뉴 베르드', '루이 라뚜르 몽타니'], byName);
  same('rose', ['미라발 로제', '베린저 화이트 진판델'], byName);
  same('spark', ['뵈브 클리코 옐로 라벨 브뤼', '프레시넷 코든 네그로 까바', '간치아 모스카토 다스티', '모엣 샹동 로제 샴페인'], byName);
  // 짧은 낱말이 다른 말의 앞부분일 때
  same(null, ['몬타나 리저브', '포트폴리오 2015', '까바니 에스테이트', '브뤼노 콜랭', '마고리스 에스테이트'], byName);
});

test('앱의 계열 — 로제 계열이 아직 없어 화이트로 넣고, 모르면 null', () => {
  assert.deepEqual([wineCluster('Rosé', ''), wineCluster('Syrah', ''), wineCluster('Riesling', ''), wineCluster('Glera', ''), wineCluster('', 'Opus One 2006')], ['white', 'red', 'white', 'spark', null]);
});

test('도감 데이터 — 모든 와인의 계열이 규칙과 같고, 앱이 직접 적어 둔 와인과도 같다', () => {
  const dir = new URL('../../assets/dogam/shards/', import.meta.url);
  const wines = readdirSync(dir).flatMap((f) => JSON.parse(readFileSync(new URL(f, dir), 'utf8')).filter((b) => b.cat === 'wine'));
  assert.ok(wines.length > 118000);
  // 어긋나면 node scripts/dogam-wine.js 로 다시 매긴다
  assert.deepEqual(wines.filter((b) => b.cl !== (wineCluster(b.sub, b.n, b.rg ?? '') ?? wineByNote(b.desc))).map((b) => b.id), []);
  const unsure = wines.filter((b) => !wineCluster(b.sub, b.n, b.rg ?? ''));
  assert.ok(unsure.length <= 12, `계열을 모르는 와인 ${unsure.length}개`);
  // 서버 목록에는 품종이 없다 — 이름만으로도 거의 같아야 목록과 상세의 계열이 어긋나지 않는다
  const differ = wines.filter((b) => (wineCluster('', b.n, b.rg ?? '') ?? 'white') !== b.cl);
  assert.ok(differ.length / wines.length < 0.01, `이름만으로는 다른 와인 ${differ.length}개`);
  // 그런 와인은 번호로 찾는다 — 품종이나 지역 없이 만난 도감의 와인도 모두 도감과 같은 계열이다
  assert.deepEqual(wines.filter((b) => wineFamily({ id: b.id, n: b.n, rg: b.rg }) !== b.cl || wineFamily({ id: b.id, n: b.n }) !== b.cl).map((b) => b.id), []);
  // 온보딩·바틀 길잡이·기본 바틀에 계열을 직접 적은 와인
  const known = wines.map((b) => [b, starterOf(b.id) ?? BU.get(b.id)]).filter(([, k]) => k);
  assert.ok(known.length >= STARTERS.filter((s) => s.cat === 'wine').length + 10);
  assert.deepEqual(known.filter(([b, k]) => k.cl !== b.cl).map(([b]) => b.n), []);
  // 앱에 적어 둔 짧은 이름으로 찾아도 어긋나지 않는다. "Apothic Crush"처럼 알 수 없는 이름이면 기록에 저장된 계열을 쓰고, 기본 바틀은 모두 안다
  assert.deepEqual(known.filter(([b, k]) => (wineFamily({ id: b.id, n: k.names.n }) ?? k.cl) !== k.cl).map(([b]) => b.n), []);
  assert.deepEqual(BU.list.filter((b) => b.cat === 'wine' && wineFamily({ id: b.id, n: b.names.n }) !== b.cl).map((b) => b.id), []);
});

test('국가별 목록·스캔·직접 추가가 같은 규칙을 쓴다', () => {
  const row = (name, region = '') => serverRow({ product: { id: 'x', name, names: { n: name }, category: '와인', region, abv: 13 } }).cl;
  assert.equal(row('Louis Jadot 2010 Les Suchots Premier Cru  (Vosne-Romanée)'), 'red');
  assert.equal(row('Opus One 2006', 'California'), 'white', '이름으로 모르면 화이트');
  const SANCERRE = { id: 'wine_001077', name: 'Alphonse Mellot 2014 En Grands Champs  (Sancerre)', category: '와인', region: 'Loire Valley' }; // 이름으로는 화이트인 피노 누아
  assert.equal(serverRow({ product: { ...SANCERRE, names: { n: SANCERRE.name }, abv: 13 } }).cl, 'red');
  assert.equal(productToCandidate(SANCERRE, 1, '').cl, 'red', '품종 없이 온 추천·보관함');
  const scan = (over) => productToCandidate({ id: 'x', name: 'X', category: '와인', ...over }, 1, '').cl;
  assert.equal(scan({ variety: 'Pinot Noir', description: 'Crisp apple and white flowers over chalky, sparkling acidity.' }), 'red', '소개 글보다 품종');
  assert.equal(scan({ variety: 'Riesling', description: 'Notes of red apple and red berries.' }), 'white');
  assert.equal(scan({ name: '뽀므리 팝 로제', region: 'Champagne' }), 'spark', '지역');
  assert.equal(scan({ name: 'Opus One 2018', region: 'Napa Valley', description: '카베르네 소비뇽을 중심으로 블렌딩한 와인.' }), 'red', '품종도 이름도 지역도 모르면 소개 글로');
  assert.equal(clusterFor('wine', '이름 모를 와인'), 'white');
  adapter.ingest('wine_enthusiast', 'country,description,points,price,title,variety\nFrance,Lemon and apple.,90,20,Domaine X 2012 Cuvée,Pinot Noir');
  const added = BU.list.at(-1);
  assert.equal(added.cl, 'red', 'CSV');
  BU.resetTasted([{ id: added.id, iso: null, cat: 'wine', cl: 'red', abv: 13, n: 'Domaine X 2012 Chardonnay', at: 1 }]);
  assert.equal(BU.tastedList()[0].cl, added.cl, '앱이 아는 바틀의 기록은 그 바틀의 계열');
  adapter.clear();
});

test('품종도 이름도 모르면 소개 글의 색과 맛으로 — 도감의 소개 글로 재면 열에 아홉은 맞는다', () => {
  same('red', [
    'Ripe blackberry and plum with firm tannins and a hint of apple skin.', '카베르네 소비뇽을 중심으로 블렌딩한 와인.', '매끈한 타닌에 흰 후추 향이 이어진다', '스페인 프리오라트의 가르나차와 카리냥 고목에서 얻은 와인',
    '만화에 나와 유명해진 보르도 와인. 잘 익은 과일과 부드러운 질감.', // 색도 맛도 없으면 산지
  ], wineByNote);
  same('white', [
    'Lemon, red apple and white flowers.', '레몬, 라임, 자몽의 상큼한 향과 깔끔한 산미', '소테른의 귀부 와인. 세미용과 소비뇽 블랑으로 만들며 살구와 꿀의 풍미가 있다.', '프로방스를 대표하는 드라이 로제로 그르나슈를 블렌딩했다. 붉은 베리 향.', '', '프랑스의 와이너리가 만든 와인',
  ], wineByNote);
  same('spark', ['Fine bubbles and a creamy mousse, with cherry and raspberry.', '섬세한 기포와 토스트 향', '피노 누아와 샤르도네를 섞은 샴페인. 붉은 과일 향.', '스파클링 레드 와인으로 자두와 체리 향이 난다'], wineByNote);
  const usa = JSON.parse(readFileSync(new URL('../../assets/dogam/shards/840.dogam', import.meta.url), 'utf8')).filter((b) => b.cat === 'wine' && b.desc);
  assert.ok(usa.filter((b) => wineByNote(b.desc) === b.cl).length / usa.length > 0.9);
});

test('소개 글에 종류가 적혀 있으면 맛보다 먼저 — 탄산이 없다는 말은 스파클링이 아니다', () => {
  same('red', ['레드 와인으로 자두 향과 함께 자몽, 복숭아, 레몬 향이 난다', '발포되지 않은 드라이 레드와인'], wineByNote);
  same('white', ['화이트 와인으로 타닌, 자두, 체리, 감초의 느낌도 있다', '피노 누아로 만든 화이트와인. 딸기 향.', '탄산이 없는 드라이 화이트 와인', '발포되지 않은 스틸 와인으로 레몬과 사과 향이 난다', '비뉴 베르드의 가벼운 화이트 와인. 약한 기포감이 있다.'], wineByNote);
});

test('직접 등록한 와인 — 저장한 계열과 화면의 계열이 같다', async () => {
  await setSession(loginBody());
  const store = await mount(() => null);
  try {
    for (const [brand, name] of [['Left Coast Cellars', '2016 Rosé Pinot Noir'], ['Marchesi di Barolo', '2008 Riserva (Barolo)'], ['Opus One', '2018']]) {
      await act(async () => { store().set({ scanResult: { candidates: [], source: 'vlm', extract: { brand, name, category: '와인', country: null, abv: 13 } } }); });
      await act(async () => { store().registerManual(); });
    }
    await settle();
    for (const list of [await db.getTasted(accountId(store().st.profile)), BU.tastedList()]) assert.deepEqual(list.map((r) => r.cl), ['white', 'red', 'white']);
  } finally { await unmount(); }
});

test('상세에서 등록한 와인 — 지역도 저장해 다시 불러와도 계열이 같다', async () => {
  const bottle = { id: 'web_pop', n: '뽀므리 팝 로제', cat: 'wine', cl: 'spark', abv: 12, rg: 'Champagne', iso: '250' }; // 이름만으로는 로제
  await setSession(loginBody());
  const store = await mount(DetailScreen);
  try {
    await act(async () => { store().set({ page: 'detail', detailId: bottle.id, detailBottle: bottle, detailNamed: bottle.id }); });
    await press('내 우주에 기록하기');
    const saved = await db.getTasted(accountId(store().st.profile));
    assert.deepEqual(saved.map((r) => [r.cl, r.rg]), [['spark', 'Champagne']]);
    BU.resetTasted(saved);
    assert.deepEqual(BU.tastedList().map((r) => r.cl), ['spark']);
  } finally { await unmount(); }
});

test('저장된 와인 기록의 계열을 불러올 때 바로잡는다 — 모르는 와인과 다른 주종은 그대로', () => {
  const rec = (id, cat, cl, n, over = {}) => ({ id, iso: null, cat, cl, abv: 13, n, at: 1, ...over });
  BU.resetTasted([
    rec('wine_x1', 'wine', 'white', 'Louis Jadot 2010 Les Suchots', { sub: 'Pinot Noir' }), rec('wine_x2', 'wine', 'white', 'Marchesi di Barolo 2008 Riserva  (Barolo)'),
    rec('wine_x3', 'wine', 'red', 'Pago del Alba 2010 Cuvée'), rec('wine_028151', 'wine', 'white', 'Opus One 2006'), rec('beer_x', 'beer', 'lager', 'Red Ale'),
    rec('wine_001077', 'wine', 'red', 'Alphonse Mellot 2014 En Grands Champs  (Sancerre)'), // 이름으로는 화이트로 보이지만 레드
  ]);
  const families = () => BU.tastedList().map((r) => r.cl);
  assert.deepEqual(families(), ['red', 'red', 'red', 'red', 'lager', 'red']);
  BU.renameTasted([{ id: 'wine_001077', n: 'Alphonse Mellot 2014 En Grands Champs  (Sancerre)', nk: '알퐁스 멜로', ne: null }]);
  assert.equal(families().at(-1), 'red', '이름을 바꿔도 그대로');
  assert.equal(BU.resolve('wine_x1').subKo, '와인 · 레드 · 풀바디');
});

test('별의 자리 — 와인은 서버 좌표가 다른 계열의 자리에 있으면 쓰지 않는다', () => {
  const center = (cl) => BU.clusters[cl].c.map((v) => v * 1.25);
  const from = (p, cl) => Math.hypot(...center(cl).map((v, i) => v - p[i]));
  const inRed = center('red').map((v) => v + 0.4), inWhite = center('white');
  assert.deepEqual(flavorPos('wine_x1', 'red', inRed), inRed, '같은 계열의 자리면 그대로');
  assert.deepEqual(flavorPos('wine_x1', 'red', inWhite), flavorPos('wine_x1', 'red'), '화이트 자리에 있는 레드 와인');
  assert.ok(from(flavorPos('wine_x1', 'red', inWhite), 'red') < 2);
  assert.deepEqual(flavorPos('wine_x1', 'red', [0, 0, 0]), flavorPos('wine_x1', 'red'), '상세에서 등록한 기록의 빈 좌표');
  assert.deepEqual(flavorPos('beer_x', 'lager', center('hoppy')), center('hoppy'), '다른 술은 서버 좌표 그대로');
});
