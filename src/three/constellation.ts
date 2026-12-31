// Prim 최소 신장 트리. 각 별의 가장 가까운 연결 후보만 갱신한다. 이어지는 두 점의 번호를 짝으로 돌려준다.
export function constellationPairs(points: readonly number[][]): [number, number][] {
  const n = points.length;
  const pairs: [number, number][] = [];
  if (n < 2) return pairs;
  const distance = new Float64Array(n).fill(Infinity);
  const parent = new Uint32Array(n);
  let current = 0;
  for (let edge = 0; edge < n - 1; edge++) {
    distance[current] = -1;
    const p = points[current];
    let next = -1;
    for (let j = 0; j < n; j++) {
      if (distance[j] < 0) continue;
      const q = points[j];
      const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
      if (d < distance[j]) {
        distance[j] = d;
        parent[j] = current;
      }
      if (next < 0 || distance[j] < distance[next]) next = j;
    }
    pairs.push([parent[next], next]);
    current = next;
  }
  return pairs;
}

// 주종별 LineSegments 하나에 바로 넣을 수 있는 좌표 쌍
export function constellationSegments(points: readonly number[][]): Float32Array {
  const pairs = constellationPairs(points), vertices = new Float32Array(pairs.length * 6);
  pairs.forEach(([a, b], edge) => { vertices.set(points[a], edge * 6); vertices.set(points[b], edge * 6 + 3); });
  return vertices;
}
