import test from 'node:test';
import assert from 'node:assert/strict';
import { constellationSegments } from '../../src/three/constellation.ts';

test('별이 두 개 미만이면 연결선이 없다', () => {
  assert.equal(constellationSegments([]).length, 0);
  assert.equal(constellationSegments([[1, 2, 3]]).length, 0);
});

test('앞서 방문한 별도 후보로 유지해 최소 거리로 모든 별을 잇는다', () => {
  const a = [0, 0, 0], b = [0, 0, 1], c = [0, 2, 0], d = [3, 0, 1];
  const vertices = constellationSegments([a, d, c, b]);
  assert.deepEqual([...vertices], [a, b, a, c, b, d].flat());
});

test('같은 위치의 별도 한 번씩 방문한다', () => {
  const a = [1, 1, 1], b = [2, 1, 1];
  assert.deepEqual([...constellationSegments([a, a, b])], [a, a, a, b].flat());
});
