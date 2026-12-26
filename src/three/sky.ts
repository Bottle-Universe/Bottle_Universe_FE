// 밤하늘 — 잔별·은하수 띠·반짝이는 별·성운. 우주 화면(UniverseEngine)은 모두, 내 우주 영상(recap)은 잔별만 쓴다.
import * as THREE from 'three';

// 점 재질에 위치 기반 위상으로 크기·밝기 반짝임을 더한다. 계산은 GPU에서만 하고 CPU는 시간 값 하나만 넘긴다.
function twinkle(mat: THREE.PointsMaterial, time: { value: number }, sizeAmp: number, alphaAmp: number, speed: number) {
  mat.customProgramCacheKey = () => `tw${sizeAmp}_${alphaAmp}_${speed}`;
  mat.onBeforeCompile = shader => {
    shader.uniforms.uTime = time;
    shader.vertexShader = 'uniform float uTime;\nvarying float vTw;\n' + shader.vertexShader.replace(
      'gl_PointSize = size;',
      `float twPh = fract(sin(dot(position.xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453) * 6.2832;
      float twS = sin(uTime * ${speed.toFixed(3)} * (0.6 + 0.8 * fract(twPh * 1.37)) + twPh);
      vTw = 1.0 - ${alphaAmp.toFixed(3)} * (0.5 - 0.5 * twS);
      gl_PointSize = size * (1.0 + ${sizeAmp.toFixed(3)} * twS);`);
    shader.fragmentShader = 'varying float vTw;\n' + shader.fragmentShader.replace(
      '#include <alphatest_fragment>',
      'diffuseColor.a *= vTw;\n#include <alphatest_fragment>');
  };
}

// dot: 별 모양 텍스처, px: 1pt 에 해당하는 버퍼 픽셀 수, time: 반짝임이 읽는 시각(초) — 부르는 쪽이 프레임마다 바꾼다.
export function makeSky(dot: THREE.Texture, px: number, time: { value: number }) {
  const T = THREE;
  const layers: THREE.Points[] = [];
  let seed = 0x2f6b1d3;
  const rnd = () => { // mulberry32 — 매 실행 같은 하늘
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5; // -1..1 근사 정규분포
  // 은하수 띠 — 기울어진 대원(大圓). 띠 위의 점은 이 좌표계에서 만든 뒤 회전한다.
  const band = new T.Quaternion().setFromEuler(new T.Euler(0.42, 0.3, 0.62));
  const v = new T.Vector3();
  const onBand = (spread: number) => {
    const a = rnd() * Math.PI * 2, lat = gauss() * spread;
    v.set(Math.cos(a) * Math.cos(lat), Math.sin(lat), Math.sin(a) * Math.cos(lat)).applyQuaternion(band);
    return v;
  };
  const onSphere = () => {
    const z = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - z * z);
    return v.set(r * Math.cos(a), z, r * Math.sin(a));
  };
  const tints = [[1, 1, 1], [1, 0.94, 0.86], [1, 0.86, 0.72], [0.8, 0.88, 1], [0.86, 0.82, 1]];
  const layer = (count: number, dir: () => THREE.Vector3, sizePt: number, opacity: number, tw?: [number, number, number]) => {
    const pos = new Float32Array(count * 3), col = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const d = 18 + rnd() * 12;
      dir().multiplyScalar(d).toArray(pos, i * 3);
      const c = tints[Math.floor(rnd() * tints.length)], k = 0.45 + rnd() * 0.55;
      col.set([c[0] * k, c[1] * k, c[2] * k], i * 3);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    const m = new T.PointsMaterial({ map: dot, size: sizePt * px, sizeAttenuation: false, vertexColors: true,
      transparent: true, opacity, depthWrite: false, fog: false, blending: T.AdditiveBlending });
    if (tw) twinkle(m, time, tw[0], tw[1], tw[2]);
    const p = new T.Points(g, m); p.frustumCulled = false; p.renderOrder = -5;
    layers.push(p);
  };
  layer(1900, onSphere, 1.6, 0.85); // 잔별
  layer(2600, () => onBand(0.16), 1.3, 0.7); // 은하수 띠의 촘촘한 별 먼지
  layer(260, onSphere, 2.8, 1, [0.35, 0.55, 1.4]); // 반짝이는 밝은 별
  // 부르는 쪽이 장면에 넣고, 바라보는 중심을 따라 함께 옮긴다
  const objects: (THREE.Points | THREE.Mesh)[] = [...layers, makeNebula(time, rnd, gauss, onBand, onSphere)];
  return {
    objects,
    dispose() { for (const o of objects) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } },
  };
}

// 성운 안개 — 뷰 공간 빌보드 사각형을 한 번에 그린다. 큰 점 스프라이트와 달리 화면 가장자리에서 뚝 끊기지 않고,
// 셰이더는 가우시안 하나뿐이라 가볍다. 겹침 면적을 줄이려 띠 위에 적당한 크기로만 둔다.
// iOS EXGL은 화면 가장자리에 걸친 큰 삼각형을 통째로 빠뜨려, 회전 중 구름이 대각선으로 갈라지며 번쩍였다.
// 그래서 사각형은 화면 축에 맞춰 두고 정점 셰이더에서 화면 안으로 잘라, 어떤 삼각형도 가장자리에 걸치지 않게 한다.
// 구름의 기울기·늘림은 사각형 대신 uv(타원 좌표) 쪽에서 표현한다.
function makeNebula(time: { value: number }, rnd: () => number, gauss: () => number, onBand: (s: number) => THREE.Vector3, onSphere: () => THREE.Vector3) {
  const T = THREE;
  const palette = [[0.42, 0.3, 0.95], [0.2, 0.36, 0.95], [0.75, 0.28, 0.66], [0.16, 0.62, 0.74], [0.85, 0.5, 0.3]];
  const N = 24;
  const center = new Float32Array(N * 4 * 3), extent = new Float32Array(N * 4 * 2), toEllipse = new Float32Array(N * 4 * 4);
  const tint = new Float32Array(N * 4 * 4), uv = new Float32Array(N * 4 * 2);
  const index: number[] = [];
  for (let i = 0; i < N; i++) {
    const banded = i < 20;
    const c = (banded ? onBand(0.11) : onSphere()).multiplyScalar(26 + rnd() * 5);
    const rad = banded ? 3.2 + rnd() * 2.8 : 2.4 + rnd() * 1.8;
    // 띠를 따라 색이 천천히 바뀌도록 이웃끼리 비슷한 색을 고른다.
    const pick = Math.floor(banded ? (i / 20) * 3 + gauss() * 0.6 + 1 : rnd() * 5);
    const pc = palette[((pick % 5) + 5) % 5];
    const alpha = (banded ? 0.34 : 0.15) * (0.6 + rnd() * 0.6);
    // 타원을 회전·늘려 둥근 얼룩 대신 길쭉한 구름 결을 만든다(장축 rad·stretch, 단축 rad).
    const ang = rnd() * Math.PI, stretch = 1 + rnd() * 0.9;
    const ca = Math.cos(ang), sa = Math.sin(ang), a = rad * stretch;
    // 회전한 타원을 감싸는 화면 축 정렬 사각형의 반폭·반높이
    const ex = Math.hypot(a * ca, rad * sa), ey = Math.hypot(a * sa, rad * ca);
    // 뷰 공간 오프셋 → 타원 좌표(단위원) 변환의 두 행
    const inv = [ca / a, sa / a, -sa / rad, ca / rad];
    for (let k = 0; k < 4; k++) {
      const o = i * 4 + k;
      c.toArray(center, o * 3);
      extent.set([ex, ey], o * 2);
      toEllipse.set(inv, o * 4);
      tint.set([pc[0], pc[1], pc[2], alpha], o * 4);
    }
    uv.set([-1, -1, 1, -1, 1, 1, -1, 1], i * 8);
    const b = i * 4;
    index.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(center, 3));
  g.setAttribute('uv', new T.BufferAttribute(uv, 2)); // 모서리 방향(±1, ±1)
  g.setAttribute('extent', new T.BufferAttribute(extent, 2));
  g.setAttribute('toEllipse', new T.BufferAttribute(toEllipse, 4));
  g.setAttribute('tint', new T.BufferAttribute(tint, 4));
  g.setIndex(index);
  const m = new T.ShaderMaterial({
    uniforms: { uTime: time },
    vertexShader: `
      attribute vec2 extent; attribute vec4 toEllipse; attribute vec4 tint;
      varying vec2 vUv; varying vec4 vTint;
      uniform float uTime;
      void main() {
        vec4 c = projectionMatrix * (modelViewMatrix * vec4(position, 1.0));
        // 카메라 뒤(또는 근평면 앞)의 구름은 넓이 0으로 접어 그리지 않는다. 네 정점이 같은 깊이라 전부 아니면 전무다.
        if (c.w < 0.2) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vUv = vec2(1.0); vTint = vec4(0.0); return; }
        vec2 k = vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
        // 모서리를 화면 경계(±w)로 당긴다. 네 정점의 w가 같아 잘린 사각형도 정확히 화면 안의 부분과 같다.
        vec2 clip = clamp(c.xy + uv * extent * k, -c.ww, c.ww);
        vec2 off = (clip - c.xy) / k;
        vUv = vec2(dot(toEllipse.xy, off), dot(toEllipse.zw, off));
        float breathe = 0.85 + 0.15 * sin(uTime * 0.25 + position.x * 0.3 + position.y * 0.2);
        vTint = vec4(tint.rgb, tint.a * breathe);
        gl_Position = vec4(clip, c.z, c.w);
      }`,
    fragmentShader: `
      varying vec2 vUv; varying vec4 vTint;
      void main() {
        float d = min(dot(vUv, vUv), 1.0);
        float k = 1.0 - d;
        float a = k * k * k;
        gl_FragColor = vec4(vTint.rgb, vTint.a * a);
      }`,
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
  });
  const mesh = new T.Mesh(g, m);
  mesh.frustumCulled = false; mesh.renderOrder = -6;
  return mesh;
}
