// 바탕의 모양(GLSL) — 장면마다 하나씩. 한 점의 농담(0–1.2)을 돌려주고, 색은 engine.ts 가 칠한다.
// p: 화면 가운데가 0, 화면 폭의 절반이 1, 위가 + · uT: 시각(초) · uA: scenes.ts 가 넘기는 값
export const NOISE = `
float h1(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(h1(i), h1(i + vec2(1., 0.)), f.x), mix(h1(i + vec2(0., 1.)), h1(i + vec2(1., 1.)), f.x), f.y); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }`;

export type FieldName = 'comets' | 'sun' | 'arcs' | 'lobes' | 'globe' | 'taste' | 'marble';
export const FIELDS: Record<FieldName, string> = {
  // 혜성 — 가운데에서 바깥으로 뻗는 빛줄기 마흔 개(comets). A0: 세기 · A1: 가운데를 비우는 반지름 · A2: 가운데 높이 · A3: 1이면 비우는 자리를 세로로 길게
  comets: `uniform vec4 uC[40]; uniform vec2 uD[40]; // 뻗는 방향(x, y), 꼬리와 머리의 거리 · 굵기와 세기
  float field(vec2 p) {
    float sum = 0.; vec2 c = p - vec2(0., uA[2]);
    for (int i = 0; i < 40; i++) {
      vec2 d = uC[i].xy; float r0 = uC[i].z, r1 = uC[i].w, wide = uD[i].x, along = dot(c, d), perp = abs(c.x * d.y - c.y * d.x), s = clamp((along - r0) / max(r1 - r0, 1e-3), 0., 1.);
      float dist = along < r1 ? perp / (wide * (.1 + .9 * s)) : length(vec2(along - r1, perp)) / wide;
      sum = max(sum, pow(s, 1.5) * exp(-dist * dist * .8) * uD[i].y * step(0., along)); // 더하지 않고 큰 쪽만 — 겹쳐도 덩어리지지 않는다
    }
    return min(sum, 1.05) * uA[0] * smoothstep(uA[1], uA[1] + .35, length(c * vec2(1., mix(.8, .52, uA[3]))));
  }`,
  // 큰 빛 하나와 퍼지는 고리 하나. A0–3: 큰 빛의 x, y, 반지름, 세기 · A4–7: 고리의 x, y, 반지름, 세기
  sun: `float field(vec2 p) { vec2 c = (p - vec2(uA[0], uA[1])) / uA[2]; float d = length(p - vec2(uA[4], uA[5])) - uA[6]; return min(uA[3] * exp(-dot(c, c)) + uA[7] * exp(-d * d / (.0016 + .012 * uA[6])), 1.1); }`,
  // 물결 — 가운데 숫자에서 위아래로 번지는 초승달들. A0: 세기 · A1: 물결의 위치 · A2: 비우는 반지름 · A3: 물결 사이의 거리 · A4: 물결이 퍼져 나간 반지름 · A5–7: 화면 밖으로 퍼져 나가는 고리의 세기, 반지름, 굵기 — 앞 장면의 지구 테두리에서 이어지고, 숫자는 그 어두운 안쪽에서 나온다
  arcs: `float field(vec2 p) {
    vec2 q = vec2(p.x * 1.28, abs(p.y) + .04); float r = length(q), th = abs(atan(q.x, q.y)), gap = uA[3], u = r / gap - uA[1], base = floor(u + .5), sum = 0.;
    for (int k = -1; k <= 1; k++) { // 물결 하나하나의 세기와 벌어진 정도는 그 물결의 반지름으로 정한다
      float n = base + float(k), rc = (n + uA[1]) * gap, far = smoothstep(uA[2], uA[2] + 1.15, rc), d = (u - n) / mix(.2, .27, far), open = mix(.34, .86, far);
      sum += exp(-d * d * .5 * (1. + .8 * th / open)) * exp(-pow(th / open, 2.2)) * mix(.2, 1.04, pow(far, .8)) * smoothstep(uA[2] - .2, uA[2] + .1, rc);
    }
    float ring = (length(p) - uA[6]) / uA[7];
    return min(sum, 1.08) * uA[0] * (1. - smoothstep(uA[4] - .55, uA[4], r)) + uA[5] * exp(-ring * ring);
  }`,
  // 결 — 위아래 가장자리에 걸친 비스듬한 타원들. A0: 세기 · A1: 흐름 · A2: 가운데를 비우는 높이 · A3: 바깥으로 물러난 정도 · A4: 살아 움직이는 정도 — 결이 천천히 굽이치고, 빛이 결을 타고 지나가고, 둘레의 은은한 빛이 숨 쉬듯 번졌다 잦아든다
  lobes: `float el(vec2 p, vec2 c, float a, float b, float g) { vec2 q = rot(g) * (p - c); return exp(-(q.x * q.x) / (a * a) - (q.y * q.y) / (b * b)); }
  float field(vec2 p) {
    float t = uA[1], k = uA[3], live = uA[4]; vec2 q = p + .05 * vec2(sin(p.y * 2.6 + t), sin(p.x * 2.4 + t * 1.2)) + live * .4 * (vec2(vn(p * 1.15 + vec2(1.7, t * .6)), vn(p * 1.15 + vec2(-t * .52, 8.1))) - .5);
    float up = el(q, vec2(-.66 + .06 * sin(t), 1.5 + k), .78, .25, .68) * 1.12 + el(q, vec2(.3, 1.74 + k + .03 * cos(t * 1.2)), .8, .2, .5) * 1.02 + el(q, vec2(1.02, 1.72 + k), .42, .2, .3) * .8;
    float down = el(q, vec2(.4 + .06 * cos(t * .9), -1.66 - k), 1.05, .24, -.24) * 1.16 + el(q, vec2(-.95, -1.42 - k + .03 * sin(t * 1.1)), .68, .2, -.06) * .98 + el(q, vec2(-.98, -.96 - k + .04 * cos(t)), .34, .1, -.5) * .62 + el(q, vec2(-.52, -1.02 - k - .12 * live), .14, .05, -.4) * .4;
    float side = sign(p.y), edge = (1.7778 + k - abs(p.y)) / .8, f = max(up, down) * uA[0] * (1. + live * (.1 * sin(q.x * 2.4 * side - t * 1.7) + .05 * sin(t * 1.4 + 2. * side)));
    f += live * .2 * (.75 + .45 * sin(t * 1.5 + p.x * 1.3 * side)) * exp(-edge * edge) * max(1. - f, 0.);
    return f * smoothstep(uA[2], uA[2] + .3, abs(p.y));
  }`,
  // 지구 — 땅과, 내 술의 고향이 달아오른 정도. A0: 반지름 · A1, A2: 가운데의 경도, 위도 · A3: 높이 · A4: 고향의 수 · A5: 속이 비워지고 테두리만 남은 정도 · uP: 고향마다 경도, 위도, 뜨거움, 넓이 · uMap: 땅(빨강)과 나라의 뜨거움(초록)
  globe: `uniform vec4 uP[24]; uniform sampler2D uMap;
  float field(vec2 p) {
    vec2 q = (p - vec2(0., uA[3])) / uA[0]; float d = dot(q, q), edge = max(length(q) - 1., 0.); if (d >= 1.) return .24 * exp(-edge / .045) + .13 * exp(-edge / .22);
    float z = sqrt(1. - d), cb = cos(uA[2]), sb = sin(uA[2]); vec3 n = vec3(q.x, q.y * cb + z * sb, z * cb - q.y * sb); float lat = asin(clamp(n.y, -1., 1.)), lon = atan(n.x, n.z) + uA[1];
    vec2 map = textureLod(uMap, vec2(lon / 6.2832 + .5, .5 + lat / 3.1416), 0.).rg; float glow = 0.; vec3 e = vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon));
    for (int i = 0; i < int(uA[4]); i++) { vec4 c = uP[i]; vec3 h = vec3(cos(c.y) * sin(c.x), sin(c.y), cos(c.y) * cos(c.x)); float g = acos(clamp(dot(e, h), -1., 1.)) / c.w; glow = max(glow, c.z * exp(-g * g)); }
    return ((.05 + .2 * map.r + .38 * map.g + .4 * glow) * mix(.5, 1., smoothstep(0., .55, z)) * (1. - uA[5]) + .24 * pow(max(1. - z, 0.), 3.)) * mix(.3, 1., smoothstep(-1.76, -.94, p.y)); // 화면 아래로 갈수록 그늘져, 이름표 뒤만 따로 어둡지 않다
  }`,
  // 취향 — 여섯 갈래로 뻗은 내 모양과, 가운데에서 퍼져 나가는 고른 육각형들. 가장 긴 갈래를 1로 본다. A0: 세기 · A1: 흐름 · A2: 가운데 높이 · A3: 크기 · A4: 등고선의 일렁임 · A7: 옆으로 돌아서며 좁아진 폭(1이면 앞을 본다)
  // A8–13: 갈래의 길이(0–1, 위에서 시계 방향) · A14: 모양의 세기 · uR: 육각형마다 꼭짓점까지의 거리, 굵기, 세기
  taste: `uniform vec3 uR[12];
  float field(vec2 p) {
    vec2 c = (p - vec2(0., uA[2])) / uA[3] / vec2(uA[7], 1.); float r = length(c), a = atan(c.x, c.y) / 1.0472, k = floor(a), t = (a - k) * 1.0472; int i = int(mod(k + 6., 6.)), j = int(mod(k + 7., 6.));
    float A = uA[8 + i], B = uA[8 + j], x = r * (A * sin(t) + B * sin(1.0472 - t)) / (A * B * .8660), even = r * (sin(t) + sin(1.0472 - t)) / .8660, rings = 0.; // 이웃한 두 꼭짓점을 잇는 선까지의 거리 — 내 모양에서, 고른 육각형에서
    float hill = 1. - x * .78; hill += uA[4] * cos(x * 11. - uA[1] * 3.) * (1. - smoothstep(.3, 1.5, x));
    for (int n = 0; n < 12; n++) { float d = (even - uR[n].x) / uR[n].y; rings = max(rings, uR[n].z * exp(-d * d)); }
    return clamp(max(max(hill, 0.) * uA[14], rings), 0., 1.2) * uA[0];
  }`,
  // 대리석 — 크게 휘도는 결. A0: 세기 · A1: 흐름 · A2: 밝은 곳의 넓이 · A3, A4: 위와 아래를 비우는 높이
  marble: `float field(vec2 p) {
    float t = uA[1]; vec2 q = rot(-.42) * p * vec2(.46, .86); vec2 w = vec2(vn(q * 1.4 + vec2(t * .3, 1.7)), vn(q * 1.4 + vec2(5.2, -t * .26))) - .5;
    float n = vn(q * 1.25 + 1.9 * w + vec2(-t * .15, t * .1)) * .66 + vn(q * 2.3 + 2.4 * w + 4.) * .34; n += .1 * sin(q.y * 4.6 + 4.4 * w.x + t * .5); float f = smoothstep(.56 - uA[2], 1.1 - uA[2] * .5, n);
    return f * (1. - smoothstep(uA[3] - .4, uA[3] + .5, p.y + .25 * p.x)) * smoothstep(uA[4] - .25, uA[4] + .35, p.y) * uA[0];
  }`,
};

// 혜성마다의 방향과 자리 — 화면의 점마다 다시 셈하지 않게 여기서 한 번만 정한다. go: 나아간 거리 · tail: 꼬리 길이 · thick: 굵기
const fract = (x: number) => x - Math.floor(x);
const h1 = (x: number, y: number) => { const q = [x, y, x].map((v) => fract(v * 0.1031)), d = q[0] * (q[1] + 33.33) + q[1] * (q[2] + 33.33) + q[2] * (q[0] + 33.33); return fract((q[0] + d + q[1] + d) * (q[2] + d)); }; // NOISE 의 h1 과 같다
export function comets(go: number, tail: number, thick: number): { at: Float32Array; body: Float32Array } {
  const at = new Float32Array(160), body = new Float32Array(80);
  for (let i = 0; i < 40; i++) {
    const a = 2 * Math.PI * fract(i * 0.61803 + 0.012 * h1(i, 3)), lane = 0.26 + 0.6 * h1(i, 7), depth = 0.12 + 1.58 * fract(h1(i, 11) - go * (0.8 + 0.4 * h1(i, 5))), [x, y] = [Math.cos(a), Math.sin(a) * 1.5], size = Math.hypot(x, y), near = Math.max(0, Math.min(1, (1.6 - depth) / 0.4));
    at.set([x / size, y / size, lane / (depth + tail * (0.55 + 0.9 * h1(i, 13))), lane / depth], i * 4);
    body.set([((0.55 + h1(i, 17)) * thick) / (depth + 0.12), near * near * (3 - 2 * near) * (0.6 + 0.62 * h1(i, 19))], i * 2);
  }
  return { at, body };
}
