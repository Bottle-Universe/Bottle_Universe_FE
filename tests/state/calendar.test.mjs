// 시음 달력 — 기록 탭의 '달력'. 어느 달에서 열려 어디까지 넘어가는지, 날을 고르면 아래의 목록이 어떻게 되는지. 날짜 계산은 my-log.test.mjs. 실행: npm run test:state
import { test, afterEach, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { act } from 'react';
import { mockFetch, reply } from '../auth/helpers.mjs';
import * as asyncStore from '../auth/stubs/async-storage.mjs';

process.env.EXPO_PUBLIC_API_URL = 'http://api.test';
process.env.EXPO_PUBLIC_AUTH_API_URL = 'http://api.test';

const { button, findProps, mount, press, settle, text, unmount } = await import('./mount.mjs');
const { default: AtlasScreen } = await import('../../src/screens/AtlasScreen.tsx');
const { BU } = await import('../../src/data/bottles.ts');
const { setLang } = await import('../../src/i18n/index.ts');

const day = (m, d, h = 20, y = 2026) => new Date(y, m - 1, d, h).getTime();
const rec = (id, at, over = {}) => ({ id, n: id, cat: 'whisky', cl: 'sherry', abv: 43, iso: '826', at, ...over });
const [ONE, TWO, THREE, OLD, SAKE] = [rec('Alpha', day(12, 5, 19)), rec('Beta', day(12, 5, 21)), rec('Gamma', day(12, 9)), rec('Barolo', day(10, 3), { cat: 'wine', cl: 'red', iso: '840' }), rec('Junmai', day(10, 3, 22), { cat: 'sake', cl: 'junmai', iso: '392' })];
const WINE = rec('Rioja', day(8, 31), { cat: 'wine', cl: 'red', iso: null });
const TASTED = [ONE, TWO, THREE, OLD, SAKE, WINE];
let get;
const left = (list) => act(async () => { BU.resetTasted(list); get().set((s) => ({ introOn: false, tab: 'atlas', dataVersion: s.dataVersion + 1 })); });
async function open(tasted = TASTED) {
  get = await mount(AtlasScreen);
  await left(tasted);
  await press(findProps((p) => p.accessibilityRole === 'tab' && ['달력', 'Calendar'].includes(p.accessibilityLabel)).accessibilityLabel);
}
beforeEach(() => { setLang('ko'); asyncStore.__reset(); mock.timers.enable({ apis: ['Date'], now: day(12, 20) }); mockFetch(async () => reply(404, { error: { code: 'not_found' } })); });
afterEach(async () => { await unmount(); mock.timers.reset(); BU.resetTasted([]); setLang('en'); });

const turns = (name) => !findProps((p) => p.accessibilityRole === 'button' && p.accessibilityLabel === name).disabled; // 그쪽으로 더 넘길 수 있는지
const list = () => findProps((p) => p.data && p.keyExtractor).data.map((x) => [x.date, x.of.map((r) => r.id).join(' ')]); // 달력 아래의 목록 — 날짜와 그날의 술
const DEC = [['12월 9일', 'Gamma'], ['12월 5일', 'Alpha Beta']], NONE = '이 달에는 기록이 없어요';

test('마지막으로 기록한 달에서 열리고, 그달에 마신 술이 최근 날부터 아래에 놓인다. 하루의 술은 마신 차례대로', async () => {
  await open();
  assert.ok(text().includes('2026년 8월부터') && text().includes('12월'), text());
  assert.deepEqual(list(), DEC);
  assert.ok(button('12월 9일, Gamma') && button('12월 5일, 2개') && button('Alpha, 위스키 · United Kingdom') && button('Alpha 좋아요'), text());
  assert.ok(!button('이름순으로 보기') && !button('기록 검색') && !button('전체'), '도감에서 쓰는 버튼은 없다');
});

test('첫 기록과 이번 달 사이에서만 넘어간다. 기록이 없는 달은 없다고 한다', async () => {
  await open();
  assert.deepEqual([turns('다음 달'), turns('이전 달')], [false, true]);
  const seen = [];
  for (let i = 0; i < 9 && turns('이전 달'); i++) { await press('이전 달'); seen.push([['11월', '10월', '9월', '8월'].find((m) => findProps((p) => p.accessibilityRole === 'header' && p.children === m)), list().length, text().includes(NONE)]); }
  assert.deepEqual(seen, [['11월', 0, true], ['10월', 1, false], ['9월', 0, true], ['8월', 1, false]]);
  assert.ok(button('8월 31일, Rioja') && button('Rioja, 와인') && turns('다음 달'), text());
  await press('다음 달');
  assert.ok(text().includes('9월') && !button('8월 31일, Rioja'));
  await unmount();
  await open([OLD]);
  assert.ok(button('10월 3일, Barolo') && turns('다음 달') && !turns('이전 달'), text());
});

test('날을 고르면 그날의 술만 남고, 다시 누르면 한 달이 모두 보인다. 달을 넘기면 풀린다', async () => {
  await open();
  const on = () => ['12월 5일, 2개', '12월 9일, Gamma'].map((d) => button(d).accessibilityState.selected);
  assert.deepEqual([on(), list()], [[false, false], DEC]);
  await press('12월 5일, 2개');
  assert.deepEqual([on(), list()], [[true, false], [DEC[1]]]);
  await press('12월 9일, Gamma');
  assert.deepEqual([on(), list()], [[false, true], [DEC[0]]]);
  await press('12월 9일, Gamma');
  assert.deepEqual([on(), list()], [[false, false], DEC]);
  await press('12월 5일, 2개');
  await press('이전 달'); await press('다음 달');
  assert.deepEqual([on(), list()], [[false, false], DEC]);
});

test('줄을 누르면 상세가 열리고, 닫거나 다른 갈래에 다녀와도 보던 달과 날이 그대로다', async () => {
  await open();
  await press('이전 달'); await press('이전 달');
  await press('10월 3일, 2개');
  await press('Junmai, 사케 · Japan');
  assert.deepEqual([get().st.page, get().st.detailId, get().st.backTo], ['detail', 'Junmai', null]);
  await act(async () => { get().set({ page: null }); });
  assert.deepEqual([list(), button('10월 3일, 2개').accessibilityState.selected], [[['10월 3일', 'Barolo Junmai']], true]);
  await press('도감'); await press('달력');
  assert.deepEqual([list(), button('10월 3일, 2개').accessibilityState.selected], [[['10월 3일', 'Barolo Junmai']], true]);
});

test('줄의 하트는 상세를 열지 않고 좋아요만 켜고 끈다', async () => {
  await open();
  const on = () => button('Beta 좋아요').accessibilityState.selected;
  await press('Beta 좋아요');
  assert.deepEqual([on(), get().st.likes, get().st.page], [true, { Beta: 'like' }, null]);
  await press('Beta 좋아요');
  assert.deepEqual([on(), get().st.likes], [false, {}]);
});

test('기록을 지워 보던 달이 없어지면 남은 달로, 고른 날이 없어지면 그달 전체로 돌아간다', async () => {
  await open();
  for (let i = 0; i < 4; i++) await press('이전 달');
  assert.ok(button('8월 31일, Rioja'));
  await left(TASTED.slice(0, 5));
  assert.ok(button('10월 3일, 2개') && !turns('이전 달') && text().includes('2026년 10월부터'), text());
  await press('다음 달'); await press('다음 달');
  await press('12월 9일, Gamma');
  await left([ONE, TWO, OLD]);
  assert.deepEqual(list(), [DEC[1]]);
});

test('날짜를 모르는 기록뿐이면 달력을 놓지 않고 그렇다고 한다. 기록이 없으면 스캔으로 잇는다', async () => {
  await open([rec('Alpha')]);
  assert.ok(text().includes('날짜가 적힌 기록이 아직 없어요') && text().includes('시음 1개') && !findProps((p) => p.accessibilityLabel === '이전 달'), text());
  await left([]);
  assert.ok(text().includes('아직 시음한 바틀이 없어요') && button('라벨 스캔하기'), text());
});

test('영어로도 같은 것을 읽는다', async () => {
  setLang('en');
  await open();
  assert.ok(text().includes('Since August 2026') && button('December 5, 2 drinks') && button('December 9, Gamma') && button('Gamma, Whisky · United Kingdom') && turns('Previous month') && !turns('Next month'), text());
});
