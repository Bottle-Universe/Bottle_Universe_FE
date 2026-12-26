// 바틀 길잡이의 두 목록 — 고른 맛에 어떤 술을 왜 보여 주는지, 입문 바틀에 무엇이 있는지. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { nameKey } from '../../src/data/localNames.ts';
import { displayName } from '../../src/data/names.ts';
import { BASIC_CATS, basicSections, tasteSections } from '../../src/data/bottleGuide.ts';
import { GLASSES, TASTES, plain, shared, tasteName } from '../../src/data/tastes.ts';
import { setLang } from '../../src/i18n/index.ts';

beforeEach(() => setLang('ko'));
afterEach(() => setLang('en'));

const TRIPLES = TASTES.flatMap((a, i) => TASTES.slice(i + 1).flatMap((b, j) => TASTES.slice(i + j + 2).map((c) => [a, b, c])));
const NEW = { hidden: new Set(), tasted: [] }; // 기록도 숨긴 술도 없는 사람
const glass = new Map(GLASSES.map((g) => [g.id, g]));
const idsOf = (sections) => sections.flatMap((s) => s.rows.map((r) => r.drink.id));
const record = (d, id = d.id) => ({ id, ...d.names, cat: d.cat, cl: d.cl, abv: d.abv, iso: d.iso, at: 1 });
const WEIGHT = { beer: 0, wine: 1, sake: 1, whisky: 2 };

test('어떤 셋을 골라도 고른 맛이 적힌 술만, 많이 만나는 술부터 열두 가지 넘게 보여 준다', () => {
  assert.equal(TRIPLES.length, 220);
  for (const picks of TRIPLES) {
    const list = tasteSections(picks, NEW), ids = idsOf(list), at = picks.join();
    assert.deepEqual(list.map((s) => s.key), ['all', 'two', ...picks].filter((k) => list.some((s) => s.key === k)), `${at} 묶음 순서`);
    assert.ok(ids.length >= 12 && ids.length <= 20, `${at} ${ids.length}종`);
    assert.equal(new Set(ids).size, ids.length, `${at} 같은 술은 한 번만`);
    assert.ok(new Set(ids.map((id) => glass.get(id).cat)).size >= 3, `${at} 한 주종으로 쏠리지 않는다`);
    let meet = 0;
    for (const s of list) {
      assert.ok(s.rows.length, `${at} 빈 묶음은 없다`);
      for (const { drink } of s.rows) {
        const mine = shared(glass.get(drink.id), picks);
        assert.equal(mine.length, s.key === 'all' ? 3 : s.key === 'two' ? 2 : 1, `${at} ${s.key} ${drink.id}`);
        if (s.key !== 'all' && s.key !== 'two') assert.deepEqual(mine, [s.key]);
      }
      if (s.key === 'all' || s.key === 'two') meet += s.rows.length; else assert.ok(s.rows.length <= 4, `${at} ${s.key}`);
      // 묶음 안에서는 가벼운 술부터
      s.rows.slice(1).forEach(({ drink: b }, i) => {
        const a = s.rows[i].drink;
        assert.ok(WEIGHT[a.cat] < WEIGHT[b.cat] || (WEIGHT[a.cat] === WEIGHT[b.cat] && (a.abv ?? 15) <= (b.abv ?? 15)), `${at} ${a.id} → ${b.id}`);
      });
    }
    assert.ok(meet <= 8, `${at} 둘 이상 만나는 술 ${meet}`);
    assert.deepEqual(new Set(idsOf(tasteSections([picks[2], picks[0], picks[1]], NEW))), new Set(ids), `${at} 고른 순서가 달라도 같은 술`);
  }
});

test('제목과 까닭 — 고른 맛을 앞에 두고 그 맛만 색을 입힌다. 조사까지 맞게, 영어도', () => {
  const [all, two, honey] = tasteSections(['honey', 'nuts', 'caramel'], NEW);
  assert.deepEqual([all, two, honey].map((s) => plain(s.title)), ['세 가지 맛이 모두 만나요', '두 가지 맛이 만나요', '꿀이 느껴지는 바틀']);
  const dow = all.rows.find((r) => r.drink.id === 'wine_037440');
  assert.equal(plain(dow.why), '꿀, 견과, 캐러멜, 건포도');
  assert.deepEqual(dow.why.filter((w) => typeof w !== 'string').map((w) => w.taste), ['honey', 'nuts', 'caramel']);
  const title = (t) => plain(tasteSections([t, ...TASTES.filter((x) => x !== t).slice(0, 2)], NEW).find((s) => s.key === t).title);
  const ends = { honey: '꿀이', citrus: '레몬·자몽이', coffee: '커피가', orchard: '사과·배가', vanilla: '바닐라가', chocolate: '초콜릿이', peach: '복숭아가', caramel: '캐러멜이', campfire: '모닥불이', berry: '베리가', nuts: '견과가', raisin: '건포도가' };
  for (const t of TASTES) assert.equal(title(t), `${ends[t]} 느껴지는 바틀`);
  setLang('en');
  const en = tasteSections(['honey', 'nuts', 'caramel'], NEW);
  assert.deepEqual(en.slice(0, 3).map((s) => plain(s.title)), ['All three of your flavors', 'Two of your flavors', 'Bottles with honey']);
  assert.equal(plain(en[0].rows.find((r) => r.drink.id === 'wine_037440').why), 'Honey, nuts, caramel, raisins');
  assert.equal(title('orchard'), 'Bottles with ' + tasteName('orchard').toLowerCase());
});

test('숨긴 술은 빼고, 마셔 본 술은 묶음 끝에 표시한다. 도감의 id 가 달라도 같은 술로 본다', () => {
  const picks = ['honey', 'nuts', 'caramel'], [first, ...rest] = idsOf(tasteSections(picks, NEW).slice(0, 1)), a = glass.get(first); // 세 맛이 모두 만나는 술
  const list = tasteSections(picks, { hidden: new Set(), tasted: [record(a, 'scan_1')] });
  assert.ok(rest.length);
  assert.deepEqual(list[0].rows.map((r) => [r.drink.id, r.had]), [...rest.map((id) => [id, false]), [a.id, true]]);
  assert.ok(!idsOf(tasteSections(picks, { hidden: new Set([a.id]), tasted: [] })).includes(a.id));
  // 마셔 본 술은 자리가 모자라면 새로운 술에 양보하고, 남더라도 끝에 놓인다
  for (const p of TRIPLES) {
    const seen = idsOf(tasteSections(p, NEW)).filter((_, i) => i % 3 === 0);
    for (const s of tasteSections(p, { hidden: new Set(), tasted: seen.map((id) => record(glass.get(id))) })) {
      assert.ok(s.rows.every((r, i) => !i || r.had || !s.rows[i - 1].had), `${p} ${s.key}`);
      for (const r of s.rows) assert.equal(r.had, seen.includes(r.drink.id), r.drink.id);
    }
  }
  const every = { hidden: new Set(GLASSES.map((g) => g.id)), tasted: [] };
  assert.deepEqual(tasteSections(picks, every), [], '모두 숨겨도 오류 없이 빈 목록');
});

test('입문 바틀 — 주종마다 다섯. 이름과 까닭이 두 언어로 있고, 고른 맛과 상관없다', () => {
  for (const lang of ['ko', 'en']) {
    setLang(lang);
    const list = basicSections(NEW), rows = list.flatMap((s) => s.rows);
    assert.deepEqual(list.map((s) => [s.key, s.rows.length]), BASIC_CATS.map((c) => [c, 5]));
    assert.equal(new Set(rows.map((r) => nameKey(r.drink.names))).size, 20, '같은 술은 한 번만');
    for (const s of list) {
      assert.ok(plain(s.title) && s.note.endsWith('.'));
      for (const r of s.rows) {
        assert.equal(r.drink.cat, s.key);
        assert.match(displayName(r.drink.names), lang === 'ko' ? /[가-힣]/ : /^[^가-힣]+$/, r.drink.id);
        assert.match(plain(r.why), lang === 'ko' ? /[가-힣]요\.$/ : /^[A-Z][^가-힣]+\.$/, r.drink.id);
      }
      // 도수를 아는 주종은 약한 술부터
      if (s.key !== 'sake') s.rows.slice(1).forEach((r, i) => assert.ok(s.rows[i].drink.abv <= r.drink.abv, r.drink.id));
    }
  }
});

test('입문 바틀 — 한 주종만 골라 보고, 숨긴 술은 빼고, 마셔 본 술은 끝으로', () => {
  assert.deepEqual(basicSections(NEW, 'whisky').map((s) => s.key), ['whisky']);
  const [jameson, fiddich] = basicSections(NEW, 'whisky')[0].rows.map((r) => r.drink);
  const [s] = basicSections({ hidden: new Set([jameson.id]), tasted: [record(fiddich, 'whisky_wp_0212')] }, 'whisky');
  assert.equal(s.rows.length, 4);
  assert.deepEqual([s.rows.at(-1).drink.id, s.rows.at(-1).had], [fiddich.id, true]);
  const beers = basicSections(NEW, 'beer')[0].rows.map((r) => r.drink.id);
  assert.deepEqual(basicSections({ hidden: new Set(beers), tasted: [] }).map((x) => x.key), ['wine', 'sake', 'whisky'], '남은 술이 없는 주종은 묶음째 뺀다');
});
