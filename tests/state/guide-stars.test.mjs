// 길잡이 별을 별 둘레에 놓는 자리. 실행: npm run test:state
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GuideLayer, layoutGuides } from '../../src/three/guideStars.ts';

const VIEWS = [{ w: 360, h: 640 }, { w: 375, h: 667 }, { w: 402, h: 874 }, { w: 440, h: 956 }];
const mid = (v) => [v.w / 2, v.h / 2];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test('추천은 별 위쪽에 서로 떨어져 놓이고, 화면과 제목 자리를 벗어나지 않는다', () => {
  for (const v of VIEWS) for (const near of [[0.9], [0.9, 0.4], [0.9, 0.6, 0.1], [0, 0, 0], [1, 1, 1]]) {
    const at = mid(v), out = layoutGuides(near, v, at, []);
    assert.equal(out.length, near.length);
    out.forEach((p, i) => {
      const [x, y] = [at[0] + p[0], at[1] + p[1]];
      assert.ok(x >= 26 && x <= v.w - 26 && y >= Math.min(216, at[1]), `${v.w}×${v.h} 화면 안`);
      assert.ok(p[1] < 0, '아래쪽은 별 이름과 카드가 쓴다');
      out.slice(i + 1).forEach((q) => assert.ok(dist(p, q) >= 44, `${v.w}×${v.h} 서로 겹치지 않게`));
    });
  }
});

test('위쪽이 좁은 화면에서도 고른 별에 붙지 않는다', () => {
  for (const [v, y] of [[{ w: 320, h: 568 }, 210], [{ w: 360, h: 640 }, 279], [{ w: 375, h: 667 }, 230]]) for (const near of [[0.9], [0.9, 0.4], [0.9, 0.6, 0.1]]) {
    const at = [v.w / 2, y], out = layoutGuides(near, v, at, []);
    out.forEach((p, i) => {
      assert.ok(p[1] <= 0 && at[0] + p[0] >= 26 && at[0] + p[0] <= v.w - 26, `${v.w}×${v.h} 화면 안`);
      assert.ok(dist(p, [0, 0]) >= (i === 1 && near.length === 3 ? 44 : 70), `${v.w}×${v.h} ${near.length}개 중 ${i + 1}번째: ${Math.round(dist(p, [0, 0]))}`);
      out.slice(i + 1).forEach((q) => assert.ok(dist(p, q) >= 44, `${v.w}×${v.h} 서로 겹치지 않게`));
    });
  }
});

test('맛이 가까울수록 별 곁에', () => {
  const v = VIEWS[2], [close] = layoutGuides([1], v, mid(v), []), [away] = layoutGuides([0], v, mid(v), []);
  assert.ok(Math.hypot(...close) < Math.hypot(...away));
});

test('그 자리에 이미 다른 별이 있으면 옆으로 비켜 놓는다', () => {
  const v = VIEWS[2], at = mid(v), [first] = layoutGuides([0.5], v, at, []);
  const star = [at[0] + first[0], at[1] + first[1]], [moved] = layoutGuides([0.5], v, at, [star]);
  assert.ok(dist([at[0] + moved[0], at[1] + moved[1]], star) > 20);
});

test('셋보다 많이 주어도 셋까지만 띄운다', () => {
  const v = VIEWS[2];
  assert.equal(layoutGuides([0.5, 0.4, 0.3, 0.2], v, mid(v), []).length, 3);
});

// ── 실제 장면에 그리기 ──
function layer() {
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(50, 402 / 874, 0.1, 100), tex = () => new THREE.Texture();
  cam.position.set(0, 0, 6);
  const g = new GuideLayer(scene, { dot: tex(), glow: tex(), ring: tex() }, 1);
  return { g, scene, cam, at: (now) => { g.update(now, cam, 874, false); return g.labels(cam, 402, 874); } };
}
const ask = (anchor, texts, selected = null) => ({ anchor, selected, items: texts.map((t, i) => ({ id: anchor + i, text: t, color: '#ffb35c', near: 0.5 })) });

test('떠 있는 동안 앱 언어가 바뀌면 자리는 그대로 두고 이름만 바꾼다', () => {
  const { g, at } = layer(), en = ask('a', ['Ardbeg', 'Lagavulin'], 'a1');
  g.show(ask('a', ['아드벡', '라가불린']), new THREE.Vector3(), [[-90, -60], [90, -60]], 0);
  const before = at(5000);
  assert.deepEqual(before.map((l) => [l.text, l.on]), [['아드벡', false], ['라가불린', false]]);
  assert.ok(g.same(en));
  g.refresh(en);
  const after = at(5000);
  assert.deepEqual(after.map((l) => [l.text, l.on]), [['Ardbeg', false], ['Lagavulin', true]]);
  assert.deepEqual(after.map((l) => [l.x, l.y]), before.map((l) => [l.x, l.y]));
});

test('다른 별을 고르거나 하늘을 비우면 그렸던 것을 장면에서 치우고 재질까지 버린다', () => {
  const { g, scene, at } = layer();
  let made = 0, freed = 0;
  const watch = () => scene.children.forEach((o) => { if (!o.seen) { o.seen = true; made += 1; o.material.addEventListener('dispose', () => { freed += 1; }); } });
  g.show(ask('a', ['가', '나', '다']), new THREE.Vector3(), [[-90, -60], [0, -90], [90, -60]], 0);
  watch();
  const first = made;
  g.show(ask('b', ['라']), new THREE.Vector3(1, 0, 0), [[0, -90]], 2000);
  watch();
  assert.ok(g.isAnchor('a') && g.isAnchor('b'), '앞의 추천은 접히는 동안 남아 있다');
  assert.deepEqual(at(2600).map((l) => l.text), ['라']);
  assert.ok(!g.isAnchor('a') && freed === first && scene.children.length === made - first);
  g.clear();
  assert.deepEqual([scene.children.length, freed, g.busy], [0, made, false]);
});
