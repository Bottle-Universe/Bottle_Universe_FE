// 언어 설정(영어/한국어) — 문구 전환, 저장·불러오기, 앱 데이터 이름(주종·향미 계열·축·노트)의 전환.
// 실행: npm run test:state
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { store } from '../auth/stubs/async-storage.mjs';

const { getLang, setLang, loadLang, subscribeLang, tr, locale, josa, keepUnits } = await import('../../src/i18n/index.ts');
const { BU } = await import('../../src/data/bottles.ts');
const { AXIS_INFO } = await import('../../src/reviews/axes.ts');
const { categoryLabel } = await import('../../src/scan/label.ts');
const { authErrorMessage, AuthError } = await import('../../src/auth/errors.ts');
const { tasteProfile } = await import('../../src/analytics/taste.ts');

afterEach(() => setLang('en'));

test('tr: 현재 언어의 문구, 날짜 로캘도 함께', () => {
  setLang('en');
  assert.equal(tr('Scan', '스캔'), 'Scan');
  assert.equal(locale(), 'en-US');
  setLang('ko');
  assert.equal(getLang(), 'ko');
  assert.equal(tr('Scan', '스캔'), '스캔');
  assert.equal(locale(), 'ko-KR');
});

test('조사는 앞말의 받침에 맞추고, 줄이 바뀌어도 숫자와 단위는 붙어 있다', () => {
  assert.deepEqual(['꿀', '커피', 'IPA'].map((w) => w + josa(w, '이', '가')), ['꿀이', '커피가', 'IPA가']);
  // 우리말로 읽는 소리로 — 숫자는 일·삼·육·칠·팔·영에 받침이 있고, 로마자는 어림한다. 끝의 괄호나 점은 건너뛴다
  const ends = { 과: ['오퍼스 원 2006', '글렌드로낙 12년', 'Octomore 13.1', 'Sauvignon Blanc', 'Pale Ale', 'Glenfiddich 10', 'Riesling', 'Malbec', '아주 긴 이름…'], 와: ['와일드 터키 95', 'Lot 42', 'KBS', 'Shiraz', '발베니 (더블우드)', 'Rioja'] };
  for (const [want, words] of Object.entries(ends)) for (const w of words) assert.equal(josa(w, '과', '와'), want, w);
  assert.equal(keepUnits('글렌모렌지 오리지널 10년'), '글렌모렌지 오리지널 10\u2060년');
  for (const s of ['19 크라임스 레드', '오퍼스 원 2006', 'Glenfiddich 12 Year Old']) assert.equal(keepUnits(s), s);
});

test('setLang: 구독자에게 알리고 기기에 저장, loadLang 으로 다시 불러온다', async () => {
  setLang('en');
  let calls = 0;
  const off = subscribeLang(() => { calls++; });
  setLang('ko');
  setLang('ko'); // 같은 값이면 알리지 않는다
  off();
  setLang('en'); // 구독 해제 후에는 알리지 않는다
  assert.equal(calls, 1);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(store.get('bu-lang'), 'en');
  store.set('bu-lang', 'ko');
  await loadLang();
  assert.equal(getLang(), 'ko');
  store.set('bu-lang', 'fr'); // 모르는 값은 무시
  await loadLang();
  assert.equal(getLang(), 'ko');
});

test('앱 데이터 이름: 주종·향미 계열·향미 축·시드 노트·부제가 언어를 따라 바뀐다', () => {
  const seed = BU.get('whisky_wp_0281');
  setLang('en');
  assert.equal(BU.cats.whisky.ko, 'Whisky');
  assert.equal(BU.clusters.sherry.ko, 'Sherry cask');
  assert.equal(AXIS_INFO.sweet.label, 'Sweetness');
  assert.deepEqual(seed.notes, ['Sherry', 'dried plum', 'dark chocolate']);
  assert.equal(seed.subKo, 'Whisky · Sherry cask');
  assert.equal(seed.ko, 'Kavalan Solist Vinho Barrique');
  setLang('ko');
  assert.equal(BU.cats.whisky.ko, '위스키');
  assert.equal(BU.clusters.sherry.ko, '셰리 캐스크');
  assert.equal(AXIS_INFO.sweet.label, '단맛');
  assert.equal(AXIS_INFO.sweet.lo, '드라이');
  assert.deepEqual(seed.notes, ['셰리', '말린 자두', '다크 초콜릿']);
  assert.equal(seed.subKo, '위스키 · 셰리 캐스크');
  assert.match(seed.hero.body, /캐스크 스트렝스/);
  assert.equal(seed.ko, '카발란 솔리스트 비노 바리끄');
  // 모든 향미 계열·축에 한국어 이름이 있다
  for (const k of Object.keys(BU.clusters)) assert.match(BU.clusters[k].ko, /[가-힣]/, k);
  for (const k of Object.keys(AXIS_INFO)) assert.match(AXIS_INFO[k].label, /[가-힣]/, k);
  // 시드 노트도 모두 한국어가 있다(빠지면 영어 그대로 섞여 나온다)
  for (const b of BU.list) for (const n of b.notes) assert.match(n, /[가-힣]/, `${b.id}: ${n}`);
});

test('스캔 결과 주종: 한국어 화면에서는 한국어, 모르는 값도 원문 그대로', () => {
  setLang('ko');
  assert.equal(categoryLabel('위스키'), '위스키');
  assert.equal(categoryLabel('증류주'), '위스키');
  assert.equal(categoryLabel('기타'), '기타');
  assert.equal(categoryLabel('<UNKNOWN>'), null);
});

test('오류·리포트 문구: 같은 상황을 두 언어로', () => {
  const e = new AuthError('network_error');
  setLang('en');
  assert.equal(authErrorMessage(e), 'Please check your network connection.');
  setLang('ko');
  assert.equal(authErrorMessage(e), '네트워크 연결을 확인해 주세요.');
  const recs = ['sherry', 'sherry', 'peat'].map((cl, i) => ({ id: 'r' + i, iso: '826', cat: 'whisky', cl, abv: 46, n: 'B' + i, at: i + 1 }));
  setLang('en');
  assert.equal(tasteProfile(recs).topCatKo, 'Whisky · 3 bottles');
  setLang('ko');
  assert.equal(tasteProfile(recs).topCatKo, '위스키 · 3병');
  assert.equal(tasteProfile(recs).topClKo, '셰리 캐스크');
});
