// 술 이름 표시 — 앱 언어 이름 고르기, 원래 이름 덧붙이기, 검색, 저장된 시음 기록의 이름 맞추기, 앱에 든 이름 데이터
// 실행: npm run test:collection
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { mockFetch, reply, loginBody } from '../auth/helpers.mjs';

const S = await import('../../src/auth/session.ts');
const C = await import('../../src/collection/api.ts');
const { setLang } = await import('../../src/i18n/index.ts');
const { displayName, listName, matchesName, originalName, squash, toNames } = await import('../../src/data/names.ts');
const { BU } = await import('../../src/data/bottles.ts');
const { FAMILIAR } = await import('../../src/data/starter.ts');
const { bundledNames, serverToDogam } = await import('../../src/collection/records.ts');
const { loaded } = await import('../auth/stubs/dogam-names.mjs');

const DASSAI = { n: '獺祭', nk: '닷사이', ne: 'Dassai' };
const MACALLAN = { n: 'The Macallan Double Cask 12 year old', nk: '맥캘란 12년 더블 캐스크', ne: 'Macallan 12 Year Old Double Cask' };
const rec = (id, names) => ({ id, iso: '392', cat: 'sake', cl: 'ginjo', abv: 16, at: 1, ...names });

beforeEach(async () => { await S.setSession(loginBody()); S.setForcedLogoutHandler(() => {}); });
afterEach(() => { setLang('en'); BU.resetTasted([]); });

test('권하는 목록에서는 와인의 빈티지와 산지를 뺀다. 이름의 일부인 숫자와 다른 술의 연도는 그대로', () => {
  const list = (n, cat = 'wine', nk) => listName({ n, nk }, cat);
  setLang('ko');
  assert.deepEqual([list('Cloudy Bay 2014 Sauvignon Blanc (Marlborough)'), list('x', 'wine', '샤또 디켐 2005'), list('Taittinger NV Brut (Champagne)')], ['Cloudy Bay Sauvignon Blanc', '샤또 디켐', 'Taittinger Brut']);
  assert.deepEqual([list('x', 'wine', '1865 카베르네 소비뇽'), list('19 Crimes Red'), list('2012')], ['1865 카베르네 소비뇽', '19 Crimes Red', '2012']);
  assert.equal(list('x', 'whisky', '글렌드로낙 1993 (한정판)'), '글렌드로낙 1993 (한정판)');
});

test('앱 언어에 맞는 이름을 크게, 원래 이름을 작게 — 언어를 바꾸면 바로 바뀐다', () => {
  assert.deepEqual([displayName(DASSAI), originalName(DASSAI)], ['Dassai', '獺祭']);
  setLang('ko');
  assert.deepEqual([displayName(DASSAI), originalName(DASSAI)], ['닷사이', '獺祭']);
});

test('로마자 라벨은 출처마다 다른 원래 이름 대신 정리한 영어 이름을 작게 붙인다', () => {
  assert.deepEqual([displayName(MACALLAN), originalName(MACALLAN)], [MACALLAN.ne, '']);
  setLang('ko');
  assert.deepEqual([displayName(MACALLAN), originalName(MACALLAN)], [MACALLAN.nk, MACALLAN.ne]);
  assert.equal(originalName({ n: 'MELLOW', nk: '멜로우', ne: 'Mellow' }), 'Mellow');
  assert.equal(originalName({ n: '참이슬', nk: '참이슬', ne: 'Chamisul' }), '');
});

test('옮긴 이름이 없으면 원래 이름만, 같은 이름이면 두 번 쓰지 않는다', () => {
  setLang('ko');
  assert.deepEqual([displayName({ n: 'Ardbeg 10' }), originalName({ n: 'Ardbeg 10' })], ['Ardbeg 10', '']);
  for (const names of [{ n: '獺祭', nk: null, ne: 'Dassai' }, { n: 'The Macallan 12 year old', nk: null, ne: 'Macallan 12 Year Old' }]) {
    assert.deepEqual([displayName(names), originalName(names)], [names.n, '']); // 한국어 이름만 아직 없음
  }
  assert.equal(originalName({ n: 'ＡＲＲＯＺ', nk: 'Arroz' }), ''); // 전각·대소문자만 다름
  assert.equal(originalName({ n: '？？？', nk: '???' }), '');
});

test('서버 상품의 빈 이름은 없는 것으로, 이름 칸이 없는 예전 서버의 이름은 모르는 것으로 본다', () => {
  assert.deepEqual(toNames({ name: ' 獺祭 ', name_ko: ' ', name_en: null }), { n: '獺祭', nk: null, ne: null });
  assert.deepEqual(toNames({ name: 'Ardbeg 10' }), { n: 'Ardbeg 10', nk: undefined, ne: undefined });
});

test('검색 — 세 이름과 지역에서 찾고, 옮긴 이름은 띄어쓰기가 달라도 찾는다', () => {
  for (const q of ['닷사이', 'dassai', 'DASSAI ', '獺祭', '야마구치']) assert.ok(matchesName(DASSAI, q, '야마구치현'), q);
  assert.ok(matchesName({ n: '初孫', nk: '하쓰마고', ne: 'Hatsumago' }, 'hatsu mago'));
  assert.ok(matchesName({ n: '久保田 萬寿', nk: '쿠보타 만쥬', ne: 'Kubota Manju' }, '쿠보타만쥬'));
  assert.ok(!matchesName(DASSAI, '쿠보타', '야마구치현'));
  assert.ok(!matchesName(DASSAI, '닷사이 야마구치', '야마구치현')); // 이름과 지역에 걸친 검색어는 서버도 찾지 않는다
  assert.ok(!matchesName({ n: 'Dassai', nk: null, ne: null }, 'das sai')); // 이름을 옮기지 않은 상품은 적힌 그대로만
  assert.ok(!matchesName({ n: 'Ardbeg 10' }, '???')); // 문장부호만 넣은 검색어가 모든 바틀에 맞지 않는다
  assert.ok(!matchesName(DASSAI, '???'));
  for (const q of ['Dassai 🥃', '닷사이 !!']) assert.ok(matchesName(DASSAI, q), q); // 이모지·문장부호뿐인 조각은 빼고 찾는다
  assert.ok(matchesName({ n: '久保田', na: ['구보타'] }, '구보 타')); // 다른 표기만 있는 상품
});

test('검색 — 이름이 길면 중간 단어를 빼거나 소리가 같은 다른 표기로 적어도 찾는다', () => {
  for (const q of ['맥캘란 더블 캐스크', '맥켈란 더블캐스크', '더블 맥캘란', 'macallan double', '맥캘란 12', '맥캘란 double cask']) {
    assert.ok(matchesName(MACALLAN, q), q);
  }
  for (const q of ['맥캘란 셰리', '글렌피딕 12', '맥캘란 ???더블 쿼터']) assert.ok(!matchesName(MACALLAN, q), q);
  const same = [['글렌드로낙 셰리 피니시', '쉐리 피니쉬'], ['에드라두어 부티크 깔바도스', '부띠끄 칼바도스'], ['쿠도키죠즈', '쿠도키조즈'], ['Cù Bòcan', 'cu bocan']];
  for (const [nk, q] of same) assert.ok(matchesName({ n: 'x', nk }, q), q);
  assert.ok(!matchesName({ n: 'x', nk: '쿠보타' }, '구보타')); // 소리가 다른 표기는 다른 표기 목록으로 찾는다
  assert.ok(matchesName({ n: '久保田 萬寿', nk: '쿠보타 만쥬', na: ['구보타 만주'] }, '구보타 만쥬'));
  assert.ok(!matchesName({ n: 'x', nk: 'トラヂ' }, 'トラチ')); // 탁점은 지우지 않는다
});

// 서버 product_name_key() 의 namesAreTidiedTheSameWayAsInTheApp 과 같은 표 — 한쪽 규칙을 바꾸면 양쪽을 같이 고친다
test('비교용 이름 — 서버와 같은 규칙으로 정리한다', () => {
  const same = {
    '맥켈란 쉐리 피니쉬': '멕켈란세리피니시', 'Moët & Chandon': 'moetchandon', '１８年 ＡＢＣ　Ⅳ': '18年abciv', 'トラヂ・だっさい': 'トラヂだっさい',
    '佐々木 〆張鶴 〇': '佐々木〆張鶴〇', 'A≈B a〈b a©b 7×70 21▪12': 'ababab7702112', 'Anniversar\u200by\u00a0\u2003\ufeffStout': 'anniversarystout',
    '100% _\\ ‘Home’ – “Smoked”': '100homesmoked',
  };
  assert.deepEqual(Object.keys(same).map(squash), Object.values(same));
});

test('우주 화면 검색도 한국어·영어·원래 이름으로 찾는다(시드·시음 기록)', () => {
  BU.resetTasted([rec('sake_0209', { n: '八海山', nk: '핫카이산', ne: 'Hakkaisan' })]);
  for (const q of ['닷사이', 'Dassai', '獺祭']) assert.deepEqual(BU.search(q).map((b) => b.id), ['sake_0474'], q);
  for (const q of ['핫카이산', 'hakkaisan', '八海']) assert.deepEqual(BU.search(q).map((b) => b.id), ['sake_0209'], q);
});

test('서버 상품을 상세로 넘길 때 세 이름을 모두 넘긴다', () => {
  const p = { id: 'sake_0474', name: '獺祭', names: DASSAI, brand: '獺祭', category: '사케', country: 'Japan', region: '야마구치현', abv: null, image_url: null, is_active: true };
  const { n, nk, ne, iso } = serverToDogam(p);
  assert.deepEqual({ n, nk, ne, iso }, { ...DASSAI, iso: '392' });
});

test('시드 바틀의 기록은 저장된 이름 대신 시드의 이름을 쓴다', () => {
  BU.resetTasted([rec('sake_0474', { n: 'dassai' }), rec('sake_0209', { n: '八海山' })]); // 예전 데모 기록은 이름 자리에 로마자·상품 ID 가 들어 있다
  assert.deepEqual(BU.tastedList().map((r) => [r.n, r.nk, r.at]), [['獺祭', '닷사이', 1], ['八海山', undefined, 1]]);
});

test('이름만 바꾸기 — 그사이 취소한 기록은 되살리지 않고, 나머지 값은 그대로 둔다', () => {
  BU.resetTasted([rec('sake_0209', { n: '八海山', at: 7, na: ['팔해산'] })]);
  assert.equal(BU.renameTasted([{ id: 'sake_0001', ...DASSAI }]), false);
  assert.deepEqual(BU.tastedList().map((r) => r.id), ['sake_0209']);
  assert.equal(BU.renameTasted([{ id: 'sake_0209', n: '八海山', nk: '핫카이산', ne: 'Hakkaisan', at: 99 }]), true);
  assert.deepEqual(BU.getTasted('sake_0209'), rec('sake_0209', { n: '八海山', nk: '핫카이산', ne: 'Hakkaisan', at: 7, na: ['팔해산'] }));
});

test('이름 칸이 생기기 전에 저장한 기록의 이름을 앱 데이터에서 찾는다', async () => {
  loaded.length = 0;
  const named = rec('sake_1', { n: '久保田', nk: '쿠보타', ne: 'Kubota' });
  const out = await bundledNames([
    rec('sake_0474', { n: 'Dassai' }),
    rec('sake_9999', { n: '未訳' }), // 앱 데이터에도 이름이 없음
    named,
    { ...rec('whisky_1', { n: 'Ardbeg 10' }), iso: '826', cat: 'whisky' },
    { ...rec('beer_1', { n: 'アサヒ' }), cat: 'beer' },
    { ...rec('wine_1', { n: '山梨' }), cat: 'wine' },
    { ...rec('user:x', { n: '직접 등록' }), iso: null },
    { ...rec('sake_kr', { n: '청하' }), iso: '410' }, // 파일을 읽지 못한 나라
  ]);
  // 찾아 본 기록만 돌려준다. 이름이 없던 것은 null 로 채워 다음부터 찾지 않게 하고, 읽지 못한 것은 비워 둬 다음에 다시 찾는다
  assert.deepEqual(out, [
    { id: 'sake_0474', ...DASSAI }, { id: 'sake_9999', n: '未訳', nk: null, ne: null },
    { id: 'beer_1', n: 'アサヒ', nk: '아사히', ne: 'Asahi' }, { id: 'wine_1', n: '山梨', nk: null, ne: null },
  ]);
  assert.deepEqual(loaded, ['392', '410']); // 이름이 없는 나라의 큰 파일은 읽지 않는다
  loaded.length = 0;
  assert.deepEqual(await bundledNames([named, { ...rec('sake_9999'), ...out[1] }]), []);
  assert.deepEqual(loaded, []); // 찾을 것이 없으면 아무것도 읽지 않는다
});

test('서버에서 이름이 바뀌면 저장된 기록의 이름만 맞춘다', async () => {
  const local = [rec('a', { n: '獺祭' }), rec('b', { n: '久保田', nk: '구보타', ne: 'Kubota' }), rec('c', { n: 'Ardbeg 10' }), rec('d', DASSAI)];
  const product = (id, names) => ({ id, name: names.n, name_ko: names.nk, name_en: names.ne, category: '사케', is_active: true });
  const items = [product('a', DASSAI), product('b', { n: '久保田', nk: '쿠보타', ne: 'Kubota' }), product('c', { n: 'Ardbeg Ten' }), product('d', DASSAI)]
    .map((p) => ({ product: p, is_favorite: false, tasted_at: '2026-11-01T09:00:00Z' }));
  mockFetch(async () => reply(200, { items, next_cursor: null }));
  const out = await C.syncTasted(local, new Set(), async () => null);
  // c 는 옮긴 이름이 없는 상품(또는 이름 칸이 없는 예전 서버)이라 건드리지 않고, d 는 이미 같다
  assert.deepEqual(out.renamed, [{ id: 'a', ...DASSAI }, { id: 'b', n: '久保田', nk: '쿠보타', ne: 'Kubota' }]);
  assert.deepEqual([out.pulled, out.pushed], [[], 0]);
});

test('앱에 든 이름 데이터 — 개수가 맞고, 한국어·영어 이름에 못 읽는 글자가 없고, 시드와 표기가 같다', () => {
  const read = (p) => JSON.parse(readFileSync(new URL(`../../assets/dogam/${p}`, import.meta.url), 'utf8'));
  const countries = Object.entries(read('index.json').countries).filter(([, c]) => c.named);
  assert.ok(countries.length >= 9);
  const cjk = /[\u3040-\u30ff\u3400-\u9fff]/;
  const byId = new Map();
  const count = { sake: 0, whisky: 0, wine: 0, beer: 0 };
  for (const [iso, { named: expected }] of countries) {
    const named = read(`shards/${iso}.dogam`).filter((b) => b.nk || b.ne);
    assert.equal(named.length, expected, iso);
    assert.deepEqual(named.filter((b) => !b.nk || cjk.test(b.nk)).map((b) => b.nk), []);
    assert.deepEqual(named.filter((b) => !b.ne || cjk.test(b.ne) || /[가-힣]/.test(b.ne)).map((b) => b.ne), []);
    assert.deepEqual(named.filter((b) => b.na && !(b.na.length && b.na.every((x) => x && x === x.trim()))).map((b) => b.na), []);
    for (const b of named) { byId.set(b.id, b); count[b.cat]++; }
  }
  assert.ok(count.sake > 1400 && count.whisky > 2500 && count.wine > 29000 && count.beer > 800, JSON.stringify(count));
  assert.ok(matchesName(byId.get('sake_0232'), '구보타')); // 다른 표기(na)도 들어 있다
  const seeds = BU.list.filter((b) => !b.src);
  assert.equal(seeds.length, 55);
  const guided = FAMILIAR.filter((b) => b.cat === 'sake' || b.cat === 'whisky'); // 온보딩과 바틀 길잡이에 나오는 술
  for (const b of [...seeds, ...guided]) {
    const { n, nk, ne } = byId.get(b.id);
    assert.deepEqual(b.names, { n, nk, ne }, b.id);
  }
});

test('이름 CSV — 형식이 틀린 파일은 도감 데이터를 고치기 전에 멈춘다', () => {
  const { readNames } = createRequire(import.meta.url)('../../scripts/dogam-names.js');
  const dir = mkdtempSync(join(tmpdir(), 'names-'));
  const read = (text) => { writeFileSync(join(dir, 'n.csv'), text); return readNames(join(dir, 'n.csv')); };
  const head = 'product_id,name,name_ko,name_en,aliases\n';
  try {
    const names = read(`\ufeff${head}sake_1,"獺祭, ""23""",닷사이 23,Dassai 23,닷싸이 | 달제 ||\r\n\nsake_2,未訳 12", ,"",\n`);
    assert.deepEqual([...names], [
      ['sake_1', { name: '獺祭, "23"', nk: '닷사이 23', ne: 'Dassai 23', na: ['닷싸이', '달제'] }],
      ['sake_2', { name: '未訳 12"', nk: null, ne: null, na: [] }],
    ]);
    const bad = {
      '칸 없음': 'product_id,name,name_ko,name_en\na,b,c,d\n', '칸 겹침': 'product_id,name,name_ko,name_en,aliases,name_ko\na,b,c,d,e,f\n', '빈 파일': '',
      '칸 수 다름': `${head}a,b,c,d\n`, '빈 ID': `${head},b,c,d,e\n`, 'ID 앞 공백': `${head} a,b,c,d,e\n`, 'ID 겹침': `${head}a,b,c,d,e\na,b,c,d,e\n`,
      '닫히지 않은 따옴표': `${head}a,"b,c,d,e\nx,b,c,d,e\n`, '닫는 따옴표 뒤 글자': `${head}a,b,"c"x,d,e\n`, '한 칸에 따옴표 두 번': `${head}a,b,"c" "x",d,e\n`,
    };
    for (const [why, text] of Object.entries(bad)) assert.throws(() => read(text), Error, why);
  } finally { rmSync(dir, { recursive: true }); }
});
