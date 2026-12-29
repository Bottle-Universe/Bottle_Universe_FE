// 하늘을 바라볼 때 이름이 뜨는 별 — 가운데에 가깝고 앞에 있는 다섯. 실행: npm run test:state
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NEAR_NAMES, nameBox, nameWidth, nameX, pickNames } from '../../src/three/nearNames.ts';

const VIEW = { w: 402, h: 874 }, AREA = { top: 190, bottom: 690 }, NONE = new Set();
const star = (id, x, y, far = 13, text = '맥캘란 12년') => ({ id, x, y, far, text });
const ids = (list) => list.map((n) => n.id);
// 화면에 흩어진 별 n 개(늘 같은 자리)
const sky = (n, seed = 7) => { let s = seed; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; return Array.from({ length: n }, (_, i) => star(`s${i}`, r() * VIEW.w, r() * VIEW.h, 8 + r() * 10, ['산토리 하이볼', 'Lagavulin 16', '화요 41', 'Marchesi di Barolo Riserva'][i % 4])); };
const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

test('별이 많아도 다섯까지, 적으면 있는 만큼 띄운다', () => {
  for (const n of [0, 1, 3, 40, 300, 3000]) {
    const got = pickNames(sky(n), VIEW, AREA, NEAR_NAMES, NONE);
    assert.ok(got.length <= 5 && got.length <= n, `${n}개 → ${got.length}`);
    if (n >= 40) assert.ok(got.length >= 4, `${n}개 → ${got.length}`);
  }
});

test('화면 한가운데에 가까운 별과 앞에 있는 별이 먼저고, 멀수록 이름이 옅다', () => {
  const mid = star('mid', 201, 437), side = star('side', 340, 600), behind = star('behind', 201, 520, 19), front = star('front', 230, 330, 9);
  assert.deepEqual(ids(pickNames([side, behind, mid], VIEW, AREA, 1, NONE)), ['mid']);
  assert.equal(ids(pickNames([side, behind, mid, front], VIEW, AREA, 2, NONE)).includes('front'), true);
  const got = pickNames([side, behind, mid], VIEW, AREA, 5, NONE);
  assert.deepEqual(ids(got), ['mid', 'side', 'behind'], '가운데 뒤쪽의 별보다 옆이라도 가까운 별이 먼저');
  got.forEach((n, i) => assert.ok(n.o >= 0.55 && n.o <= 1 && (!i || n.o < got[i - 1].o), `${n.id} ${n.o}`));
});

test('이름끼리 겹치지 않고, 제목·전환 버튼·길잡이의 자리를 비켜 간다', () => {
  const hole = { left: 300, right: 402, top: 560, bottom: 690 };
  for (let seed = 1; seed < 40; seed++) {
    const stars = sky(120, seed * 97), got = pickNames(stars, VIEW, { ...AREA, hole }, 30, NONE);
    const boxes = got.map((n) => { const s = stars.find((x) => x.id === n.id); return nameBox(s, nameWidth(s.text), VIEW.w); });
    boxes.forEach((b, i) => {
      assert.ok(b.left >= 10 && b.right <= VIEW.w - 10 && b.top >= AREA.top && b.bottom <= AREA.bottom, '화면과 빈자리 안');
      assert.ok(!overlap(b, hole), '길잡이를 가리지 않는다');
      boxes.slice(i + 1).forEach((c) => assert.ok(!overlap(b, c), '서로 겹치지 않는다'));
    });
  }
});

test('떠 있던 이름은 조금 멀어져도 남아, 하늘이 천천히 도는 동안 깜빡이지 않는다', () => {
  const a = star('a', 160, 437), b = star('b', 260, 380);
  assert.deepEqual(ids(pickNames([a, b], VIEW, AREA, 1, NONE)), ['a']);
  assert.deepEqual(ids(pickNames([a, b], VIEW, AREA, 1, new Set(['b']))), ['b']);
  assert.deepEqual(ids(pickNames([a, star('b', 390, 200)], VIEW, AREA, 1, new Set(['b']))), ['a'], '많이 멀어지면 넘겨준다');
  // 별들이 제자리에서 조금씩 흔들리는 동안 처음 다섯 말고 몇 번이나 새 이름이 뜨는지 센다
  const swaps = (keep) => { let n = 0; for (let seed = 1; seed <= 20; seed++) { const stars = sky(60, seed * 131); let on = new Set(); for (let f = 0; f < 240; f++) { const now = new Set(ids(pickNames(stars.map((s) => ({ ...s, x: s.x + Math.sin(f / 9 + s.far) * 8 })), VIEW, AREA, 5, keep ? on : new Set()))); if (f) for (const id of now) if (!on.has(id)) n++; on = now; } } return n; };
  const calm = swaps(true), jumpy = swaps(false);
  assert.ok(calm < jumpy / 4, `${calm} < ${jumpy}`);
});

test('다른 별이 이름 위에 겹치면 뒤로 미루고, 띄울 이름이 모자랄 때만 쓴다', () => {
  const a = star('a', 201, 437), over = star('over', 215, 414), far = star('far', 120, 600);
  assert.deepEqual(ids(pickNames([a, over, far], VIEW, AREA, 2, NONE)), ['over', 'far']);
  assert.equal(pickNames([a, star('b', 215, 414, 13, '화요')], VIEW, { top: 400, bottom: 690 }, 5, NONE)[0].id, 'a', '하나뿐이면 그대로 띄운다');
  assert.equal(ids(pickNames([a, over, far], VIEW, AREA, 1, new Set(['a'])))[0], 'a', '떠 있던 이름은 별이 지나가도 그대로');
});

test('화면 가장자리의 별은 이름만 안쪽으로 당기고, 긴 이름은 정해진 너비까지만 셈한다', () => {
  assert.equal(nameX(20, 100, 402), 60);
  assert.equal(nameX(395, 100, 402), 342);
  assert.equal(nameX(200, 100, 402), 200);
  assert.equal(nameWidth('아'.repeat(40)), 152);
  assert.ok(nameWidth('화요 41') < nameWidth('발렌타인 17년'));
});
