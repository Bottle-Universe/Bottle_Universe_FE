import { test } from 'node:test';
import assert from 'node:assert/strict';
import { birthFrame, birthDuration, moveDust } from '../../src/three/starBirth.ts';

test('첫 등록 뒤에는 짧게 재생하고, 시작과 종료 시 카메라 배율과 광량을 복원한다', () => {
  assert.ok(birthDuration(true) > birthDuration(false));
  for (const p of [-1, 0, 1, 1.5]) {
    const frame = birthFrame(p);
    assert.ok(frame.zoom < 1e-10);
    assert.equal(frame.opacity, 0);
    assert.equal(frame.glow, 0);
  }
});

test('입자가 별의 중심에 모인 뒤 빛과 고리가 퍼진다', () => {
  const points = new Float32Array(96 * 3);
  for (const t of [0.2, 0.54, 0.85]) {
    const frame = birthFrame(t);
    moveDust(points, frame.radius, t);
    assert.ok(points.every(Number.isFinite));
    assert.equal(points.every(n => n === 0), t === 0.54);
    assert.equal(frame.ring > 0, t > 0.54);
    assert.equal(frame.glow === 1, t === 0.54);
  }
});
