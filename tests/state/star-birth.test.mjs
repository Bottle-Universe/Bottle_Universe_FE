import { test } from 'node:test';
import assert from 'node:assert/strict';
import { birthFrame, birthDuration, flight, flightPoint, moveDust, moveTail } from '../../src/three/starBirth.ts';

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

test('추천을 기록하면: 빛이 추천 자리에서 떠나 별에 닿은 뒤에 퍼진다', () => {
  const a = [1, 0, 0], b = [-2, 1, 3];
  assert.deepEqual(flightPoint(a, b, 0), a);
  for (const [i, v] of flightPoint(a, b, 1).entries()) assert.ok(Math.abs(v - b[i]) < 1e-9);
  let along = 0;
  for (let p = 0; p <= 1.001; p += 0.05) {
    const f = flight(p);
    assert.ok(f.along >= along, '되돌아가지 않는다');
    along = f.along;
    if (f.release > 0) assert.equal(f.along, 1, '닿기 전에는 퍼지지 않는다');
  }
  assert.equal(flight(0).glow, 0);
  assert.equal(flight(1).glow, 0);
  assert.equal(flight(1).release, 1);
});

test('꼬리는 추천 자리에서 시작해 모두 별에 모인다', () => {
  const a = [1, 0, 0], b = [-2, 1, 3], buf = new Float32Array(96 * 3);
  const far = (to) => Math.max(...Array.from({ length: 96 }, (_, i) => Math.hypot(...to.map((v, k) => buf[i * 3 + k] - v))));
  moveTail(buf, a, b, 0);
  assert.ok(far(a) < 1e-5);
  moveTail(buf, a, b, 0.5);
  assert.ok(buf.every(Number.isFinite) && far(b) > 0.5);
  moveTail(buf, a, b, 1);
  assert.ok(far(b) < 1e-5);
});
