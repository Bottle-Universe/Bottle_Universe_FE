import test from 'node:test';
import assert from 'node:assert/strict';
import { coast, sampleVelocity } from '../../src/three/globeMotion.ts';

test('같은 속도로 드래그하면 입력 주기와 관계없이 같은 관성으로 시작한다', () => {
  const drag = ms => {
    let velocity = 0;
    for (let t = 0; t < 240; t += ms) velocity = sampleVelocity(velocity, -0.002 * ms, ms);
    return velocity;
  };
  assert.ok(Math.abs(drag(8) - drag(24)) < 1e-8);
  assert.ok(drag(16) < 0);
  assert.ok(Math.abs(sampleVelocity(0, 50, 1)) <= 0.009);
});

test('관성 회전은 프레임 간격이 달라도 같은 각도에서 멈춘다', () => {
  const start = 0.004;
  const half = coast(start, 16);
  const end = coast(half.velocity, 16);
  assert.ok(Math.abs(coast(start, 32).delta - half.delta - end.delta) < 1e-8);
  assert.ok(start > half.velocity && half.velocity > end.velocity);
  assert.equal(coast(start, 1000).velocity, 0);
  assert.equal(coast(-start, 32).delta, -coast(start, 32).delta);
});
