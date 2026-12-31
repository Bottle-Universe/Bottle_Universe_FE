// 상품·향미·추천·도감 클라이언트(catalog/api.ts) + 리뷰 목록(reviews/api.ts listForProduct·listMine).
// 응답 픽스처는 실서버(api.bottleuniverse.app v0.2.0) 응답을 줄인 것. 실행: npm run test:collection
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { gate, mockFetch, reply, loginBody, sleep } from '../auth/helpers.mjs';
import { DATA, dogamIndex, shown } from '../auth/stubs/dogam-names.mjs';

const S = await import('../../src/auth/session.ts');
const K = await import('../../src/catalog/api.ts');
const A = await import('../../src/data/atlas.ts');
const { isCutout } = await import('../../src/catalog/cutout.ts');
const { setLang } = await import('../../src/i18n/index.ts');
const { reviewApi, ReviewError } = await import('../../src/reviews/api.ts');
const { reviewApi: reviewApiPubOff } = await import('../../src/reviews/api.ts?flags=pub0');
const { reviewApi: reviewApiPubOn, ReviewError: ReviewErrorPubOn } = await import('../../src/reviews/api.ts?flags=pub1');

const err = (code) => ({ error: { code, message: 'x' } });
const PID = 'whisky_wd_0695';

beforeEach(async () => {
  await S.setSession(loginBody());
  S.setForcedLogoutHandler(() => {});
});

test('공개 API 는 비로그인이면 토큰 없이, 로그인이면 토큰을 붙여 보낸다', async () => {
  const calls = mockFetch(async () => reply(200, { product_id: PID, axes: [], review_count: 0, user_review_count: 0, ai_evaluation_count: 0, min_user_reviews: 3, insufficient_reviews: true, includes_ai: false }));
  await K.getFlavor(PID);
  assert.equal(calls[0].headers.Authorization, 'Bearer ACCESS-1');
  await S.clearSession();
  await K.getFlavor(PID);
  assert.equal(calls[1].headers.Authorization, undefined);
  assert.equal(calls[1].path, `/v1/products/${PID}/flavor`);
});

test('getProduct: 원산지·스타일·추정 도수를 화면 형태로. 기기에 적어 두는 답이라 계정에 딸린 me 는 담지 않는다', async () => {
  mockFetch(async () => reply(200, {
    id: PID, name: 'Macallan 12 year old Sherry Oak', name_orig: null, brand: 'Macallan', category: '위스키', variety: '싱글몰트 스카치',
    style: 'Single Malt Scotch', vintage: null, abv: 43, abv_estimated: false,
    origin: { country: '스코틀랜드', iso: '826', name_ko: '영국', name_en: 'United Kingdom', region: '스페이사이드' },
    description: 'Classic sherry.', attributes: { age: 12 }, image_url: 'https://img/x.jpg', source: 'whiskey_data.csv', is_active: true,
    me: { is_favorite: true, tasted_at: '2026-11-27T10:00:00Z', has_review: false },
  }));
  const p = await K.getProduct(PID);
  assert.equal(p.origin.nameEn, 'United Kingdom');
  assert.equal(p.origin.iso, '826');
  assert.equal(p.style, 'Single Malt Scotch');
  assert.equal(p.imageUrl, 'https://img/x.jpg');
  assert.ok(!('me' in p));
  mockFetch(async () => reply(404, err('product_not_found')));
  await assert.rejects(K.getProduct('nope'), (e) => e instanceof K.CatalogError && e.kind === 'unavailable');
});

test('getFlavor: 15축 key 만 받고(모르는 축 버림), 평균 null 유지', async () => {
  mockFetch(async () => reply(200, {
    product_id: PID, review_count: 0, user_review_count: 5, ai_evaluation_count: 1, min_user_reviews: 3, insufficient_reviews: false, includes_ai: true,
    axes: [{ axis: 'sweet', label: '단맛', average: 6.83, count: 6 }, { axis: 'carbonation', label: '탄산', average: null, count: 0 }, { axis: 'mystery', label: '?', average: 9, count: 1 }],
  }));
  const f = await K.getFlavor(PID);
  assert.deepEqual(f.axes, [{ axis: 'sweet', average: 6.83, count: 6 }, { axis: 'carbonation', average: null, count: 0 }]);
  assert.deepEqual([f.userReviewCount, f.aiCount, f.insufficient, f.includesAi], [5, 1, false, true]);
});

test('getRecommendations: 상품·유사도·다른 주종·이유(수준은 영어 키로)', async () => {
  const calls = mockFetch(async () => reply(200, {
    status: 'ok', base: { product_id: PID, known_axes: 14, user_review_count: 5, insufficient_reviews: false, includes_ai: true },
    items: [{
      product: { id: 'ws_156659797', name: 'Monte Real Reserva', brand: '', category: '와인' }, similarity: 0.888, common_axes: 11,
      user_review_count: 4, ai_evaluation_count: 0, insufficient_reviews: false, includes_ai: false, cross_category: true,
      reasons: [{ axis: 'sweet', label: '단맛', base: 6.8, candidate: 4, base_level: '높음', candidate_level: '보통' }],
      reason_text: '단맛 수준이 비슷해요',
    }],
    settings: { min_common_axes: 3, min_user_reviews: 3, min_similarity: 0.8 },
  }));
  const r = await K.getRecommendations(PID, 4);
  assert.equal(new URL(calls[0].url).searchParams.get('limit'), '4');
  assert.equal(r.items[0].product.id, 'ws_156659797');
  assert.equal(r.items[0].crossCategory, true);
  assert.deepEqual(r.items[0].reasons, [{ axis: 'sweet', base: 6.8, candidate: 4, baseLevel: 'high', candidateLevel: 'medium' }]);
});

test('도감: 국가 목록·국가별 상품(커서·필터)', async () => {
  const calls = mockFetch(async (c) => (c.path === '/v1/dogam/countries'
    ? reply(200, { country_count: 88, product_total: 168176, tasted_country_count: null, countries: [{ iso: '392', code: 'JP', name_ko: '일본', name_en: 'Japan', total: 1557, categories: { 사케: 1412 }, tasted: null, tasted_categories: null }] })
    : reply(200, { country: { iso: '392', code: 'JP', name_en: 'Japan', total: 1557, categories: {} }, items: [{ product: { id: 'sake_0474', name: '獺祭', name_ko: '닷사이', name_en: 'Dassai', brand: '獺祭', category: '사케', region: '야마구치현', abv: null, image_url: null }, is_favorite: null, tasted_at: null }], next_cursor: 'c2' })));
  const cs = await K.getDogamCountries();
  assert.deepEqual([cs.countryCount, cs.countries[0].nameEn, cs.countries[0].total, cs.countries[0].tasted], [88, 'Japan', 1557, null]);
  const p = await K.getCountryProducts('392', { category: '사케', cursor: 'c1', limit: 50, q: '  獺祭 ' });
  const q = new URL(calls[1].url).searchParams;
  assert.deepEqual([calls[1].path, q.get('category'), q.get('cursor'), q.get('limit'), q.get('q')], ['/v1/dogam/countries/392/products', '사케', 'c1', '50', '獺祭']);
  assert.equal(q.get('lang'), 'en'); // 앱 언어 이름순
  assert.deepEqual(p.items[0].product.names, { n: '獺祭', nk: '닷사이', ne: 'Dassai' });
  assert.deepEqual([p.items[0].product.id, p.items[0].product.region, p.nextCursor, p.country.total], ['sake_0474', '야마구치현', 'c2', 1557]);
});

const page = (ids, next_cursor) => reply(200, { country: { iso: '392', total: 9, categories: {} }, items: ids.map((id) => ({ product: { id, name: id, category: '사케' } })), next_cursor });
const listed = (l) => [l.rows.map((r) => r.id), l.cursor];

test('더 보기: 서버가 바뀌어 이어 받을 위치를 못 쓰면 첫 페이지부터 다시 받는다', async () => {
  A.clearAtlasListCache();
  let served = [page(['a', 'b'], 'old'), page(['b', 'c'], 'old2')];
  const calls = mockFetch(async () => served.shift());
  await A.loadCountryList('392', null);
  assert.deepEqual(listed(await A.loadCountryList('392', null, true)), [['a', 'b', 'c'], 'old2']); // 겹친 바틀은 한 번만
  served = [reply(400, err('invalid_cursor')), page(['가', '나'], 'new'), page(['다'], null)];
  assert.deepEqual(listed(await A.loadCountryList('392', null, true)), [['가', '나'], 'new']);
  assert.deepEqual(listed(await A.loadCountryList('392', null, true)), [['가', '나', '다'], null]);
  assert.deepEqual(calls.map((c) => new URL(c.url).searchParams.get('cursor')), [null, 'old', 'old2', null, 'new']);
});

test('더 보기를 기다리는 동안 언어를 바꿔도, 다시 받는 첫 페이지는 처음 언어로 받는다', async (t) => {
  t.after(() => setLang('en'));
  A.clearAtlasListCache();
  let served = [page(['a'], 'old')];
  const calls = mockFetch(async () => served.shift());
  await A.loadCountryList('392', null);
  served = [reply(400, err('invalid_cursor')), page(['a', 'b'], 'new')];
  const more = A.loadCountryList('392', null, true);
  setLang('ko');
  assert.deepEqual(listed(await more), [['a', 'b'], 'new']);
  assert.deepEqual(calls.map((c) => new URL(c.url).searchParams.get('lang')), ['en', 'en', 'en']);
  assert.equal(A.cachedCountryList('392', null), null, '한국어 목록은 아직 받지 않았다');
});

test('더 보기: 다른 오류면 받아 둔 목록을 그대로 두고 오류를 알린다', async () => {
  A.clearAtlasListCache();
  let served = [page(['a'], 'c1'), reply(503, err('service_unavailable'))];
  const calls = mockFetch(async () => served.shift());
  await A.loadCountryList('392', null);
  await assert.rejects(A.loadCountryList('392', null, true), (e) => e.kind === 'server_error');
  assert.equal(calls.length, 2);
  assert.deepEqual(listed(A.cachedCountryList('392', null)), [['a'], 'c1']);
});

test('서버에 못 닿으면 앱에 든 목록에서 한국어·영어 이름·다른 표기·지역으로 찾는다', async () => {
  A.clearAtlasListCache();
  mockFetch(async () => new Error('offline'));
  const found = async (q) => { const p = await A.countryPage('392', { q }); assert.equal(p.source, 'local'); return p.rows.map((b) => b.id); };
  assert.deepEqual(await found('닷사이'), ['sake_0474']);
  assert.deepEqual(await found('구보타'), ['sake_0232']);
  assert.deepEqual(await found('KUBOTA'), ['sake_0232']);
  assert.deepEqual(await found('yamaguchi'), ['sake_0474', 'sake_9999']);
  assert.deepEqual(await found('닷사이 야마구치'), []);
});

test('앱에 든 목록은 앞의 300개만 보여 준다. 개수는 요약에서 알고, 검색하면 끝까지 센다. 필요한 만큼만 읽는다', async (t) => {
  DATA[840] = Array.from({ length: 900 }, (_, i) => ({ id: `d${i}`, n: `${i % 2 ? 'Red' : 'White'} ${i}`, cat: i < 500 ? 'wine' : i < 880 ? 'beer' : 'sake', rg: null }));
  dogamIndex.countries[840] = { ko: '미국', total: 900, cats: { wine: 500, beer: 380, sake: 20 } };
  t.after(() => { delete DATA[840]; delete dogamIndex.countries[840]; });
  A.clearAtlasListCache();
  mockFetch(async () => new Error('offline'));
  const ask = async (list) => { shown.n = 0; const { rows, total } = await list(); return [rows.length, rows[0]?.id, total, shown.n]; };
  assert.deepEqual(await ask(() => A.loadCountryList('840', null)), [300, 'd0', 900, 300]);
  assert.deepEqual(await ask(() => A.loadCountryList('840', 'beer')), [300, 'd500', 380, 800]);
  assert.deepEqual(await ask(() => A.loadCountryList('840', 'sake')), [20, 'd880', 20, 900]);
  assert.deepEqual(await ask(() => A.loadCountryList('840', null, false, ' red ')), [300, 'd1', 450, 900]);
  assert.deepEqual(await ask(() => A.loadCountryList('840', 'sake', false, 'red')), [10, 'd881', 10, 900]);
  assert.deepEqual(await ask(() => A.loadCountryList('410', null)), [0, undefined, 0, 0], '파일을 읽지 못하는 나라');
  // 서버를 기다리는 동안 보여 줄 목록은 채워지면 그치고, 필요 없어져도 그친다
  assert.deepEqual(await ask(() => A.previewCountryList('840', null, 'red')), [300, 'd1', 300, 600]);
  let asked = 0;
  assert.equal((await ask(() => A.previewCountryList('840', null, 'nothing', () => ++asked < 10)))[3], 10);
  // 지구본의 핀은 앞에서부터 정한 만큼
  shown.n = 0;
  assert.deepEqual([(await A.countryPins('840', 600, 50)).map((b) => b.id), shown.n], [DATA[840].slice(0, 600).map((b) => b.id), 600]);
});

test('네트워크 오류·5xx 는 CatalogError 로', async () => {
  mockFetch(async () => new Error('offline'));
  await assert.rejects(K.getRecommendations(PID), (e) => e.kind === 'network_error');
  mockFetch(async () => reply(503, err('service_unavailable')));
  await assert.rejects(K.getDogamCountries(), (e) => e.kind === 'server_error');
});

// ── 리뷰 목록 ──
const rawReview = (over = {}) => ({
  id: 'r1', product_id: PID, type: 'short', body: null, scores: { sweet: 7, peat_smoky: null },
  analysis: { status: 'not_required', attempts: 0, error_code: null, analyzed_at: null },
  author: { nickname: 'Taster' }, product: { id: PID, name: 'Macallan 12', name_ko: '맥캘란 12', name_en: null, category: '위스키', is_active: true },
  created_at: '2026-11-20T00:00:00Z', updated_at: '2026-11-21T00:00:00Z', ...over,
});

test('listForProduct: 플래그 false 에서는 요청 없이 빈 목록, 플래그 true 에서는 비로그인·작성자·작성일 포함', async () => {
  await S.clearSession();
  const blockedCalls = mockFetch(async () => reply(200, { items: [rawReview()], next_cursor: 'n2' }));
  const blocked = await reviewApiPubOff.listForProduct(PID, null, 5);
  assert.deepEqual(blocked, { items: [], nextCursor: null });
  assert.equal(blockedCalls.length, 0);

  const calls = mockFetch(async () => reply(200, { items: [rawReview()], next_cursor: 'n2' }));
  const p = await reviewApiPubOn.listForProduct(PID, null, 5);
  assert.equal(calls[0].headers.Authorization, undefined);
  assert.equal(calls[0].path, `/v1/products/${PID}/reviews`);
  assert.equal(new URL(calls[0].url).searchParams.get('limit'), '5');
  assert.deepEqual([p.items[0].author, p.items[0].createdAt, p.items[0].scores.sweet, p.nextCursor], ['Taster', Date.parse('2026-11-20T00:00:00Z'), 7, 'n2']);
  mockFetch(async () => reply(404, err('product_not_found')));
  await assert.rejects(
    reviewApiPubOn.listForProduct('missing_prod_id', null, 10),
    (e) => e instanceof ReviewErrorPubOn && e.code === 'product_unavailable',
  );
  const localCalls = mockFetch(async () => reply(200, { items: [rawReview()], next_cursor: null }));
  await assert.rejects(
    reviewApiPubOn.listForProduct('user:web_abcdef1234', null, 10),
    (e) => e instanceof ReviewErrorPubOn && e.code === 'product_unavailable',
  );
  assert.equal(localCalls.length, 0, 'user:web_* 는 공개 리뷰 요청도 보내지 않음');
});

test('카탈로그 상세·향미·추천 API 는 user:web_* 등 로컬 전용 id 로 네트워크 요청을 보내지 않는다', async () => {
  const calls = mockFetch(async () => reply(200, {}));
  for (const id of ['user:web_9f86d081884c7d659a2feaa0c55ad015', 'user:manual']) {
    await assert.rejects(K.getProduct(id), (e) => e instanceof K.CatalogError && e.kind === 'unavailable');
    await assert.rejects(K.getFlavor(id), (e) => e instanceof K.CatalogError && e.kind === 'unavailable');
    await assert.rejects(K.getRecommendations(id, 5), (e) => e instanceof K.CatalogError && e.kind === 'unavailable');
  }
  assert.equal(calls.length, 0);
});

test('listMine: GET /v1/users/me/reviews, 상품 정보 포함, 비로그인은 login_required', async () => {
  const calls = mockFetch(async () => reply(200, { items: [rawReview({ type: 'long', body: 'Rich sherry and spice.', scores: {} })], next_cursor: null }));
  const p = await reviewApi.listMine(null, 20);
  assert.equal(calls[0].path, '/v1/users/me/reviews');
  assert.equal(calls[0].headers.Authorization, 'Bearer ACCESS-1');
  assert.deepEqual(p.items[0].product, { id: PID, name: 'Macallan 12', names: { n: 'Macallan 12', nk: '맥캘란 12', ne: null }, category: '위스키', isActive: true });
  assert.equal(p.items[0].productId, PID);
  await S.clearSession();
  await assert.rejects(reviewApi.listMine(), (e) => e.code === 'login_required');
});

test('배경을 없앤 병 사진은 주소의 폴더로 가린다', () => {
  const base = 'https://images.example.com/products';
  for (const uri of [`${base}/cutout/${PID}-0123456789ab.webp`, `${base}/cutout/${PID}-0123456789ab.webp?v=2`]) assert.equal(isCutout(uri), true, uri);
  // 흰 바탕 사진, 파일 이름이 없는 주소, 주소 뒤에 붙은 말에만 폴더 이름이 있는 주소
  for (const uri of [`${base}/${PID}-0123456789ab.webp`, `${base}/cutout-${PID}.webp`, `${base}/cutout/`, `${base}/${PID}.webp?next=/products/cutout/a.webp`, '']) assert.equal(isCutout(uri), false, uri);
});

test('공개 정보는 받는 사이에 로그인이 끊겨도 토큰 없이 다시 받는다. 내 기록은 다시 받지 않는다', async () => {
  const late = gate(), calls = mockFetch(async (req) => { if (req.headers.Authorization) { await late.promise; return reply(200, { id: PID, name: '앞 계정의 답' }); } return reply(200, { id: PID, name: 'Macallan' }); });
  const product = K.getProduct(PID), mine = K.getCountryProducts('826', { tastedOnly: true }).catch((e) => e);
  await sleep(5);
  await S.clearSession();
  late.open();
  assert.equal((await product).name, 'Macallan');
  assert.equal((await mine).code, 'session_changed');
  assert.deepEqual(calls.map((c) => !!c.headers.Authorization), [true, true, false]);
});
