// 바틀 길잡이 캐릭터 — 하늘과 탐색 탭에서 놓이는 자리, 오가는 길, 하는 말. 잡아 옮기기는 buddy-hold.test.mjs, 화면 흐름은 welcome.test.mjs. 실행: npm run test:state
import { test, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { EDGE, FOOT, SIDE, SKY_ROW, TOP, cornerSpot, glide, hop, inSky, join, nameTop, nearest, path, roomFor, seatOf, skySpot, tip, wayAway, wayHome, whereIs } from '../../src/components/buddy/spots.ts';
import { intro, liked, linesFor, says, shake } from '../../src/components/buddy/lines.ts';
import { WEEK_FAMILIES, weekPicks } from '../../src/data/quests.ts';
import { TASTES } from '../../src/data/tastes.ts';
import { setLang } from '../../src/i18n/index.ts';

beforeEach(() => setLang('ko'));
afterEach(() => { setLang('en'); shake(); });

const PHONES = [[320, 568, 48, 14], [360, 640, 48, 14], [375, 667, 48, 14], [360, 780, 48, 24], [402, 874, 69, 34], [430, 932, 69, 34], [440, 956, 72, 34]];
const near = (a, b, at) => assert.ok(Math.abs(a - b) < 1e-6, `${at} ${a} ≠ ${b}`);
// 하늘의 처음 자리와, 잡아 옮길 수 있는 범위의 끝에서 끝까지 고루 뽑은 자리
const skyOf = (w, h, top, bottom, empty) => {
  const base = empty ? skySpot(w, h, top, bottom) : cornerSpot(w, h, bottom), room = roomFor(base, w, h, top, bottom, empty), ks = [0, 0.2, 0.4, 0.6, 0.8, 1];
  return { base, room, spots: [base, ...ks.flatMap((i) => ks.map((j) => ({ ...nearest({ x: room.left + (room.right - room.left) * i, y: room.top + (room.bottom - room.top) * j }, room), u: base.u })))] };
};
// 전환 버튼이 차지하는 자리(SkySwitch)
const switchOf = (h, bottom) => ({ right: SKY_ROW.left + SKY_ROW.width, top: h - bottom - SKY_ROW.bottom - SKY_ROW.height, bottom: h - bottom - SKY_ROW.bottom });

test('빈 하늘에서는 제목과 전환 버튼 사이 한가운데에 말풍선·이름표와 함께 들어간다', () => {
  for (const [w, h, top, bottom] of PHONES) {
    const s = skySpot(w, h, top, bottom), at = `${w}×${h}`;
    assert.equal(s.x, w / 2);
    assert.ok(tip(s) - 86 >= top + 60, `${at} 말풍선 두 줄이 제목 아래에`);
    assert.ok(nameTop(s) >= s.y + FOOT * s.u && nameTop(s) + 34 <= h - bottom - 134, `${at} 이름표가 발밑에, 전환 버튼 위에`);
    assert.ok(s.u >= 50 && SIDE * s.u < w / 2 - 20, `${at} 크기`);
  }
});

test('별이 생기면 전환 버튼과 같은 줄의 오른쪽 끝에 작게 앉는다', () => {
  for (const [w, h, top, bottom] of PHONES) {
    const s = cornerSpot(w, h, bottom), row = switchOf(h, bottom), at = `${w}×${h}`;
    near(s.x + SIDE * s.u, w - EDGE, `${at} 오른쪽 끝`); near(s.y + FOOT * s.u, row.bottom, `${at} 전환 버튼과 발 높이`);
    assert.ok(s.x - SIDE * s.u - row.right > 100, `${at} 전환 버튼과 멀찍이`);
    assert.ok(tip(s) - 70 > top + 110, `${at} 말풍선 두 줄이 필터에 닿지 않는다`);
    assert.ok(s.u < skySpot(w, h, top, bottom).u, `${at} 빈 하늘에서보다 작다`);
  }
});

test('어디로 옮겨도 화면 안에서, 말풍선과 이름표까지 제목·필터·전환 버튼을 가리지 않는다', () => {
  for (const [w, h, top, bottom] of PHONES) for (const empty of [true, false]) {
    const { base, room, spots } = skyOf(w, h, top, bottom, empty), row = switchOf(h, bottom), at = `${w}×${h} ${empty}`;
    assert.deepEqual(nearest(base, room), { x: base.x, y: base.y }, `${at} 처음 자리도 범위 안`);
    assert.ok(room.right - room.left > w * 0.35 && room.bottom - room.top >= 0, `${at} 옮길 데가 있다`);
    for (const s of spots) {
      assert.ok(s.x - SIDE * s.u >= EDGE - 1e-6 && s.x + SIDE * s.u <= w - EDGE + 1e-6, `${at} 옆`);
      if (empty) assert.ok(tip(s) - 86 >= top + 60 && nameTop(s) + 34 <= h - bottom - 134, `${at} 위아래`);
      else {
        assert.ok(tip(s) - 70 > top + 110 && s.y + FOOT * s.u <= row.bottom + 1e-6, `${at} 위아래`);
        const above = s.y + FOOT * s.u <= row.top - 8 + 1e-6;
        assert.ok(above || s.x - SIDE * s.u >= row.right + 8 - 1e-6, `${at} 전환 버튼`);
      }
    }
  }
});

test('전환 버튼 자리에 놓으면 가까운 쪽으로 비켜난다 — 위로 올라앉거나 옆으로 물러난다', () => {
  const [w, h, top, bottom] = PHONES[4], base = cornerSpot(w, h, bottom), room = roomFor(base, w, h, top, bottom, false), { ledge } = room;
  assert.deepEqual(nearest({ x: ledge.x - 60, y: ledge.y + 5 }, room), { x: ledge.x - 60, y: ledge.y }, '위로');
  assert.deepEqual(nearest({ x: ledge.x - 5, y: room.bottom - 2 }, room), { x: ledge.x, y: room.bottom - 2 }, '옆으로');
  assert.deepEqual(nearest({ x: -300, y: h + 200 }, room), { x: room.left, y: ledge.y }, '화면 밖에서도');
  for (const p of [[w / 2, h / 2], [ledge.x, room.bottom], [room.left, ledge.y]]) assert.deepEqual(nearest({ x: p[0], y: p[1] }, room), { x: p[0], y: p[1] }, '범위 안에서는 그대로');
  for (let x = -50; x < w + 50; x += 17) for (let y = h - 300; y < h + 50; y += 13) { const q = nearest({ x, y }, room); assert.deepEqual(nearest(q, room), q, `${x},${y} 두 번 옮기지 않는다`); }
});

test('탐색 탭에서는 다른 탭의 제목이 있는 높이의 왼쪽에 앉고, 오른쪽에 말풍선 자리를 넉넉히 남긴다', () => {
  for (const [w, h, top] of PHONES) {
    const s = seatOf(top), at = `${w}×${h}`;
    assert.ok(s.x - SIDE * s.u >= EDGE && s.y - TOP * s.u >= top, `${at} 화면 위와 옆에 닿지 않는다`);
    assert.ok(w - (s.x + SIDE * s.u) > w * 0.68, `${at} 말풍선 자리`);
  }
});

test('하늘 → 탐색 탭 → 하늘의 길은 이어져 있고, 어디로 옮겨 두었든 떠난 자리로 정확히 돌아온다', () => {
  for (const [w, h, top, bottom] of PHONES) for (const empty of [true, false]) for (const sky of skyOf(w, h, top, bottom, empty).spots) {
    const seat = seatOf(top), p = join(wayAway(sky, seat), wayHome(sky, seat)), at = `${w}×${h} ${empty} ${Math.round(sky.x)},${Math.round(sky.y)}`, mid = p.at.indexOf(1), end = p.at.length - 1;
    assert.deepEqual([p.at[0], p.at[end]], [0, 2]);
    p.at.forEach((k, i) => assert.ok(!i || k > p.at[i - 1], `${at} 뒤로 가지 않는다`));
    for (const [i, spot] of [[0, sky], [mid, seat], [end, sky]]) { near(p.x[i], spot.x, at); near(p.y[i], spot.y, at); near(p.u[i], spot.u, at); near(p.turn[i], 0, at); }
    const far = Math.hypot(seat.x - sky.x, seat.y - sky.y);
    p.at.forEach((_, i) => {
      if (i) assert.ok(Math.hypot(p.x[i] - p.x[i - 1], p.y[i] - p.y[i - 1]) < far * 0.12, `${at} 한 번에 건너뛰지 않는다`);
      assert.ok(p.x[i] - SIDE * p.u[i] > -8 && p.x[i] + SIDE * p.u[i] < w + 8, `${at} 화면 밖으로 나가지 않는다`);
    });
  }
  const stay = path({ x: 5, y: 5, u: 10 }, { x: 5, y: 5, u: 10 }, { bow: 20 });
  assert.ok([...stay.x, ...stay.y].every((v) => Number.isFinite(v)), '제자리에서도 계산된다');
});

test('갈 때는 폴짝 뛰어올랐다 내려앉고, 돌아갈 때는 뛰어올라 둥실 떠 안긴다. 몸은 가는 쪽으로만 기운다', () => {
  for (const [w, h, top, bottom] of PHONES) for (const empty of [true, false]) for (const sky of skyOf(w, h, top, bottom, empty).spots) {
    const seat = seatOf(top), away = wayAway(sky, seat), home = wayHome(sky, seat), at = `${w}×${h} ${empty} ${Math.round(sky.x)},${Math.round(sky.y)}`, side = Math.sign(Math.round(seat.x - sky.x));
    const up = seat.y - Math.min(...away.y), jump = seat.y - Math.min(...home.y);
    assert.ok(up > 20 && up < 45, `${at} 앉을 자리보다 높이 떴다가 내려앉는다 ${up}`);
    assert.ok(jump > 6 && jump < 45, `${at} 자리에서 튀어 오른다 ${jump}`);
    const past = Math.max(...home.y) - sky.y;
    assert.ok(past > -1e-6 && past < Math.max(8, (sky.y - seat.y) * 0.08), `${at} 살짝만 지나친다 ${past}`);
    assert.ok(away.turn.every((t) => t * side >= -1e-9 && Math.abs(t) <= 11) && home.turn.every((t) => Math.abs(t) <= 11), `${at} 기우는 각도`);
    for (const p of [away, home]) assert.ok([...p.x, ...p.y, ...p.u, ...p.turn].every(Number.isFinite) && p.u.every((u) => u >= Math.min(sky.u, seat.u) - 1 && u <= Math.max(sky.u, seat.u) + 4), `${at} 크기`);
  }
  for (const p of [hop({ x: 5, y: 50, u: 10 }, { x: 5, y: 50, u: 10 }, 0), glide({ x: 5, y: 50, u: 10 }, { x: 5, y: 50, u: 10 })]) assert.ok([...p.x, ...p.y, ...p.turn].every(Number.isFinite), '제자리에서도 계산된다');
});

test('길잡이가 있는 곳 — 탐색 탭에서 하늘로 돌아올 때만 함께 날아온다', () => {
  const st = { tab: 'universe', page: null, sel: null, uniMode: 'space', searchOn: false, filterOn: false, homing: false }, back = { ...st, homing: true };
  assert.deepEqual([whereIs(st), inSky(st), whereIs(back), whereIs({ ...back, uniMode: null })], ['sky', true, 'home', 'home']);
  for (const page of [null, 'detail', 'settings', 'auth']) assert.equal(whereIs({ ...st, tab: 'find', page }), 'list', `탐색 탭 위에 ${page} 가 열려도 앉아 있다`);
  for (const gone of [{ sel: 'a' }, { uniMode: 'globe' }, { page: 'detail' }, { searchOn: true }, { filterOn: true }, { tab: 'atlas' }, { tab: 'acct' }]) {
    assert.deepEqual([whereIs({ ...back, ...gone }), inSky({ ...st, ...gone })], ['sky', false], JSON.stringify(gone));
  }
});

// ── 하는 말 ──
const TRIPLES = [[], ...TASTES.flatMap((a, i) => TASTES.slice(i + 1).flatMap((b, j) => TASTES.slice(i + j + 2).map((c) => [a, b, c])))];
const about = (over) => () => ({ empty: true, picks: [], fresh: false, met: true, hour: 20, guest: false, ...over });
const listen = ({ first, next }, n = 60) => [...first, ...(next ? Array.from({ length: n }, () => next()) : [])];
const seeded = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const TOPICS = ['greet', 'chat', 'offer', 'hic', 'oops', 'home', 'first', 'stars', 'grab', 'ride'];
const PARTS = ['meet', 'born', 'home', 'first', 'back', 'held', 'moved'];

test('모든 말은 두 줄 안에 들어간다. 때마다 여러 마디가 있다', () => {
  for (const lang of ['ko', 'en']) {
    setLang(lang);
    for (const topic of TOPICS) for (const picks of TRIPLES) for (const hour of [2, 9, 14, 20]) for (const guest of [false, true]) {
      const all = says(topic, about({ picks, hour, guest })());
      assert.equal(new Set(all).size, all.length, `${lang} ${topic} 같은 말이 두 번 들어 있지 않다`);
      assert.ok(all.length >= (topic === 'hic' ? 2 : 4), `${lang} ${topic} ${all.length}마디`);
      for (const text of all) {
        const lines = text.split('\n');
        assert.ok(lines.length <= 2 && lines.every((l) => l.length <= (lang === 'ko' ? 22 : 28)), `${lang} ${topic} ${picks} ${text}`);
      }
    }
  }
});

// 탐색 탭의 머리에서 할 수 있는 말 전부
const weeks = () => [...new Set(Array.from({ length: WEEK_FAMILIES.length * 3 }, (_, i) => weekPicks(new Date(2026, 11, 28 + i * 7)).map((q) => q.name)).flat())];
const intros = (picks) => [
  ['basic', intro('basic', { picks })], ['맛', intro('pick', { picks })], ['드신 술', intro('pick', { picks: [], drunk: true })], ['둘 다', intro('pick', { picks, drunk: true })],
];

test('이름이 들어가는 말도 두 줄 안에 들어간다 — 하늘의 첫인사와 탐색 탭의 머리', () => {
  for (const [lang, most, sky] of [['ko', 18, 22], ['en', 28, 28]]) { // 탐색 탭의 말풍선은 길잡이 옆이라 하늘에서보다 좁다
    setLang(lang);
    const fit = (name, said, max = most) => { const lines = said.split('\n'); assert.ok(lines.length === 2 && lines.every((l) => l.length <= max), `${lang} ${name} ${said}`); };
    for (const picks of TRIPLES) { if (picks.length) fit(`liked ${picks}`, liked({ picks }), sky); for (const [name, said] of intros(picks)) fit(`${name} ${picks}`, said); }
    assert.equal(weeks().length, WEEK_FAMILIES.length + 4);
    for (const week of weeks()) fit(week, intro('pick', { picks: [], week }));
  }
  setLang('ko');
  assert.deepEqual([liked({ picks: ['sweet', 'body', 'fruity'] }), liked({ picks: ['sweet', 'body', 'acidity'] })], ['단맛, 바디감, 과일향을\n좋아하는군요!', '단맛, 바디감, 산미를\n좋아하는군요!'], '받침에 맞춘 조사');
  // 이름 셋이 길면 이름을 빼고 말한다 — 좁은 탐색 탭에서 먼저
  const long = { picks: ['sweet', 'nutty_roasted', 'oak_vanilla'] }, longest = { picks: ['nutty_roasted', 'oak_vanilla', 'peat_smoky'] };
  assert.deepEqual([liked(long), intro('pick', long)], ['단맛, 견과·로스팅, 오크·바닐라를\n좋아하는군요!', '고르신 맛에\n어울리는 바틀이에요!']);
  assert.equal(liked(longest), '좋은 취향이네요!\n저도 좋아해요');
  assert.ok(says('chat', about(longest)()).includes('고르신 맛에\n어울리는 바틀을 골라 뒀어요'));
});

test('탐색 탭의 머리 — 하늘에서 권한 이번 주의 술이 먼저, 그다음은 드신 술과 고른 맛 가운데 무엇으로 골랐는지', () => {
  const picks = ['sweet', 'fruity', 'body'];
  assert.equal(intro('pick', { picks, drunk: true, week: '화이트 와인' }), '화이트 와인이라면\n이런 바틀이 있어요!');
  assert.equal(intro('pick', { picks, week: '사케' }), '사케라면\n이런 바틀이 있어요!');
  assert.equal(intro('pick', { picks, drunk: true }), '드신 술과 고르신 맛을 보고\n골라 봤어요!');
  assert.equal(intro('pick', { picks: [], drunk: true }), '드신 술과 비슷한 술을\n골라 봤어요!');
  assert.equal(intro('pick', { picks }), '단맛, 과일향, 바디감에\n어울리는 바틀이에요!');
  assert.equal(intro('pick', { picks: [] }), '좋아하는 맛을 알려 주면\n바틀을 골라 드릴게요');
  setLang('en');
  assert.equal(intro('pick', { picks: [], week: 'IPA' }), 'For IPA,\nI’d start with these!');
  assert.equal(intro('pick', { picks: [], week: 'White wine' }), 'For white wine,\nI’d start with these!');
  assert.equal(intro('pick', { picks, drunk: true }), 'Picked from your bottles\nand the flavors you like!');
  assert.equal(intro('pick', { picks: [], drunk: true }), 'Picked from the bottles\nyou’ve tasted!');
});

test('별이 있는 하늘에서 가끔 이번 주의 술을 권한다. 그 말을 할 때만 무엇을 권했는지 함께 넘긴다', () => {
  const week = { key: 'category', name: '화이트 와인', done: false, cat: 'wine' }, ask = '이번 주엔\n화이트 와인 어때요?';
  assert.ok(says('stars', about({ week })()).includes(ask) && !says('stars', about()()).includes(ask));
  for (const topic of TOPICS.filter((t) => t !== 'stars')) assert.ok(!says(topic, about({ week })()).includes(ask), `${topic} 빈 하늘에서는 권하지 않는다`);
  for (let seed = 1; seed <= 20; seed++) {
    shake(seeded(seed));
    const said = listen(linesFor('back', about({ empty: false, week })), 40);
    assert.ok(said.some((l) => l.text === ask), `${seed}`);
    for (const l of said) assert.equal(l.week, l.text === ask ? 'category' : undefined, `${seed} ${l.text}`);
  }
});

test('온보딩에서 맛을 고르고 들어온 하늘에서는, 골라 둔 바틀이 있다고 폴짝 뛰며 말하고 누를 때까지 권한다', () => {
  const fresh = (over) => about({ fresh: true, picks: ['sweet', 'fruity', 'body'], met: false, ...over }), PICKED = '어울리는 바틀을 골라 뒀어요\n저를 눌러 보세요!';
  const offers = says('offer', fresh()()), first = (part, over) => linesFor(part, fresh(over)).first;
  assert.deepEqual(first('born').map((l) => l.text), ['반가워요!\n저는 바틀 길잡이예요', '단맛, 과일향, 바디감을\n좋아하는군요!', PICKED]);
  for (const part of ['meet', 'born', 'back', 'moved']) for (const met of [true, false]) for (let seed = 1; seed <= 10; seed++) {
    shake(seeded(seed));
    const { first, next } = linesFor(part, fresh({ met })), at = `${part} ${met} ${seed}`, last = first.at(-1);
    assert.deepEqual([last.text, last.act], [PICKED, 'hop'], at);
    assert.ok(first.length <= 3 && first.every((l) => l.ms >= 700), at);
    const more = Array.from({ length: 12 }, () => next());
    assert.ok(more.every((l, i) => offers.includes(l.text) && l.ms >= 5000 && l.text !== more[i - 1]?.text), `${at} 딸꾹하거나 딴말하지 않는다`);
  }
  assert.ok(says('greet', about()()).includes(first('meet', { met: true })[0].text), '다시 켰으면 인사부터');
  assert.deepEqual(linesFor('meet', fresh(), true), { first: [{ text: PICKED, ms: 0, act: 'hop' }], next: null }, '동작 줄이기에서는 그 말만 띄워 둔다');
  assert.ok(!linesFor('meet', fresh({ empty: false })).first.some((l) => l.text === PICKED), '별이 있는 하늘에서는 여느 때처럼');
});

test('빈 하늘에서는 말을 이어 가며 가끔 딸꾹하고 쉰다. 별이 생기면 한참 쉬었다가 한마디씩만 한다', () => {
  for (let seed = 1; seed <= 40; seed++) for (const part of PARTS) for (const met of [true, false]) {
    shake(seeded(seed));
    const at = `${part} ${met} ${seed}`, words = listen(linesFor(part, about({ met })), 80);
    words.forEach(({ text, ms, act }, i) => {
      assert.ok(ms >= (act === 'hic' ? 1500 : act === 'yelp' ? 900 : text === null ? 1000 : part === 'held' ? 1800 : 2500), `${at} 읽을 시간 ${text}`); // 딸꾹 — 튀어 올랐다가 다시 눈을 뜰 때까지
      assert.equal(act === 'yelp', part === 'held' && i === 0, `${at} 잡힌 순간에만 외친다`);
      assert.ok(!i || text === null || text !== words[i - 1].text, `${at} 같은 말을 잇달아 하지 않는다 ${text}`);
      assert.ok(act !== 'hic' || words[i - 1]?.act !== 'hic', `${at} 딸꾹은 말 사이에 한 번씩`);
    });
    if (part === 'held') { assert.equal(words.length, 3, `${at} 들려 있는 동안은 외치고 한마디만`); continue; }
    const quiet = words.flatMap((l, i) => (l.text === null ? [i] : []));
    assert.ok(quiet.length > 8 && quiet.every((q, i) => !i || q - quiet[i - 1] <= 6), `${at} 몇 마디마다 쉰다`);
    assert.ok(words.some((l) => l.act === 'hic'), at);

    shake(seeded(seed));
    const some = linesFor(part, about({ met, empty: false })), later = Array.from({ length: 12 }, () => some.next());
    later.forEach((l, i) => assert.ok(i % 2 ? l.text && !l.act && l.ms < 6000 : l.text === null && l.ms >= 25000, `${at} 별이 있는 하늘 ${i}`));
  }
});

test('나타난 때에 맞는 말부터 한다 — 처음 만나면 자기소개, 다시 만나면 인사. 새 자리에 놓이면 잠깐 숨을 고른다', () => {
  for (const empty of [true, false]) {
    const first = (part, over) => linesFor(part, about({ empty, ...over })).first.map((l) => l.text), one = (part, topic) => { const [t, ...rest] = first(part); assert.ok(says(topic, about({ empty })()).includes(t) && !rest.length, `${part} ${t}`); };
    assert.deepEqual(first('meet', { met: false }), ['반가워요!\n저는 바틀 길잡이예요', '추천 바틀은 저를 누르면\n언제든 볼 수 있어요']);
    one('meet', 'greet'); one('home', 'home');
    assert.deepEqual(first('back'), []);
    assert.ok(first('moved').every((t) => t === null));
    const [yelp, rest, ride] = first('held');
    assert.ok(says('grab', about()()).includes(yelp) && rest === null && says('ride', about()()).includes(ride));
  }
  assert.ok(says('first', about()()).includes(linesFor('first', about({ empty: false })).first[0].text));
  assert.deepEqual([3, 9, 14, 20].map((hour) => says('greet', about({ hour })()).at(-1)), ['아직 안 잤어요?\n저도요', '좋은 아침이에요!', '좋은 오후예요!', '좋은 저녁이에요!']);
  assert.ok(says('chat', about({ picks: ['sweet', 'fruity', 'body'] })()).includes('단맛, 과일향, 바디감에\n어울리는 바틀을 골라 뒀어요'));
  assert.ok(says('chat', about()()).includes('좋아하는 맛을 알려 주면\n바틀을 골라 드릴게요'));
});

test('로그인하지 않은 사람에게는 할 수 없는 것을 권하지 않는다 — 기록은 로그인부터, 라벨 스캔은 말하지 않는다', () => {
  const chat = (guest) => says('chat', about({ guest })()), mine = chat(false).filter((t) => !chat(true).includes(t));
  assert.deepEqual(mine, ['마셔 본 바틀이 있으면\n별로 띄워 드릴게요', '라벨을 찍어 보여 주면\n무슨 술인지 알려 드려요']);
  assert.deepEqual(chat(true).filter((t) => !chat(false).includes(t)), ['로그인하면 마셔 본 바틀을\n별로 띄워 드려요']);
});

test('섞어서 꺼내되, 다 할 때까지 같은 말을 되풀이하지 않는다. 자리를 떴다 와도 이어진다', () => {
  const chat = says('chat', about()()), orders = new Set();
  for (let seed = 1; seed <= 30; seed++) {
    shake(seeded(seed));
    const said = Array.from({ length: 4 }, () => listen(linesFor('back', about()), 30)).flat().map((l) => l.text).filter((t) => chat.includes(t));
    for (let i = 0; i + chat.length <= said.length; i += chat.length) assert.equal(new Set(said.slice(i, i + chat.length)).size, chat.length, `${seed} ${i}`);
    said.forEach((t, i) => assert.notEqual(t, said[i + 1], `${seed} 새로 섞어도 방금 한 말은 바로 나오지 않는다`));
    orders.add(said.slice(0, 4).join());
  }
  assert.ok(orders.size > 25, `때마다 다른 순서 ${orders.size}`);
});

test('동작 줄이기에서는 말을 번갈아 바꾸지 않는다', () => {
  for (const part of ['meet', 'home', 'first', 'back', 'moved']) for (const met of [true, false]) {
    const empty = linesFor(part, about({ met }), true), some = linesFor(part, about({ met, empty: false }), true);
    assert.ok(empty.next === null && empty.first.length === 1 && empty.first[0].text && empty.first[0].ms === 0, `${part} 빈 하늘에서는 한마디를 띄워 둔다`);
    assert.equal(some.next, null, `${part} 별이 있는 하늘에서는 첫마디만`);
  }
});
