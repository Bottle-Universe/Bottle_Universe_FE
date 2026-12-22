// Prim 최소 신장 트리. 각 별의 가장 가까운 연결 후보만 갱신한다.
// 결과는 주종별 LineSegments 하나에 바로 넣을 수 있는 좌표 쌍이다.
export function constellationSegments(points: readonly number[][]): Float32Array {
  const n = points.length;
  if (n < 2) return new Float32Array(0);
  const vertices = new Float32Array((n - 1) * 6);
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
    vertices.set(points[parent[next]], edge * 6);
    vertices.set(points[next], edge * 6 + 3);
    current = next;
  }
  return vertices;
}
