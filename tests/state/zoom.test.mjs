// 우주 탭 확대·축소 범위와 안개·배경 거리(src/three/zoom.ts). 실행: npm run test:state
import test from 'node:test';
import assert from 'node:assert/strict';
import { backdropScale, clampZoom, fogRange, START_R } from '../../src/three/zoom.ts';

const EDGE = 4.4; // 별 좌표의 한계
const fade = (r, depth) => { const f = fogRange('space', r); return Math.max(0, Math.min(1, (depth - f.near) / (f.far - f.near))); };

test('별자리는 세로 화면에서 좌우 끝 별까지 들어올 만큼 축소되고, 지구본 범위는 그대로다', () => {
  const max = clampZoom('space', 999);
  const halfWidth = Math.tan((25 * Math.PI) / 180) * (390 / 844) * max; // 세로 시야각 50°
  assert.ok(halfWidth > EDGE, `${halfWidth}`);
  assert.equal(clampZoom('space', 0), 4.8);
  assert.deepEqual([clampZoom('globe', 0), clampZoom('globe', 999)], [3.2, 18]);
});

test('끝까지 축소해도 가장 먼 별이 처음 화면보다 더 흐려지지 않는다', () => {
  const max = clampZoom('space', 999);
  assert.ok(fade(max, max + EDGE) <= fade(START_R.space, START_R.space + EDGE) + 1e-9);
  // 처음 거리보다 가까울 때와 지구본은 기존 안개를 그대로 쓴다
  assert.deepEqual(fogRange('space', 6), { near: 11, far: 32 });
  assert.deepEqual(fogRange('globe', 18), { near: 11, far: 32 });
});

test('배경은 카메라보다 늘 바깥에 있다', () => {
  for (let r = 4.8; r <= clampZoom('space', 999); r += 0.4) assert.ok(18 * backdropScale(r) >= r - 1e-9);
  assert.equal(backdropScale(START_R.space), 1);
});
