// 내 우주 영상의 3D 장면 — 시각 t(초)를 넣으면 그 순간을 화면 밖 버퍼에 그린다. 실시간과 무관해 끊김이 없다.
import * as THREE from 'three';
import type { ExpoWebGLRenderingContext } from 'expo-gl';
import { createRenderer } from '../three/createRenderer';
import { dotTexture, MapTexture } from '../three/textures';
import { constellationSegments } from '../three/constellation';
import { birthFrame, moveDust } from '../three/starBirth';
import { GLOBE_R } from '../three/places';
import { makeSky } from '../three/sky';
import { dogamIndex } from '../data/dogam';
import type { Cat } from '../data/bottles';
import { C, CAT_INK } from '../theme/tokens';
import type { Card, Deck } from './cast';
import { orbsOf, weigh } from './palate';
import type { Orb } from './palate';
import { display, horizon, logoAt, lookAt, orbAt, Shapes } from './shapes';
import { broadside, catsOf, CHART, frameOf } from './stars';
import type { Star } from './stars';
import { birthTimes, FEW, FOCUS, H, mix, POLE, seg, smooth, VIEW, W } from './timeline';
import type { Timeline } from './timeline';
import { makeTour } from './tour';
import type { Home, Tour } from './tour';

const STEPS = 8; // 별자리 선 하나를 나누는 칸 수
const HOVER = 3.3; // 지구가 다가올 때 그 자리에 있던 별이 비켜나 머무는 거리
const TILT = 0.34, LAG = 0.06; // 지구로 내려가는 동안 뒤의 하늘이 위로 흐르는 각 · 카메라가 별을 뒤따르는 시간차(초)
const EDGE = 1 / 1.36; // 지구를 두르는 빛 그림에서 지구가 차지하는 비율
const FAR = FOCUS * GLOBE_R; // 화면에 보이는 지구의 반지름(px)은 FAR / √(거리² - 지구 반지름²)

// 별의 자리 — 별과 꼬리와 별자리 선이 함께 쓴다. 지구는 원점에 있고, 별자리는 그 위 uHigh 높이에 떠 있다가 카메라와 함께 내려온다.
// 별은 aFall 에 무리를 떠나 지구를 감아 돌며 aLand 에 고향(지구본 위)에 내려앉는다. aHome: 1 = 고향이 있는 별, 0 = 고향을 모르는 별(하늘에 남아 어두워진다)
const PLACE = `
  uniform float uT, uHover;
  vec3 part(vec3 p) { // 내려가는 길에 지구가 있으면 물이 흐르듯 옆으로 비켜 간다
    float side = length(p.xz), room = uHover * exp(-p.y * p.y / 5.8);
    return vec3(p.xz * (pow(pow(side, 4.0) + pow(room, 4.0), 0.25) / side), p.y).xzy;
  }`;
const PATH = `${PLACE}
  attribute vec3 aGlobe; attribute float aHome; attribute float aFall; attribute float aLand;
  uniform float uBack; uniform mat3 uEarth;
  vec3 toward(vec3 a, vec3 b, float k) { // 두 방향 사이를 고르게 돈다 — 지구를 뚫지 않고 돌아간다
    float w = acos(clamp(dot(a, b), -0.9995, 0.9999));
    return (sin((1.0 - k) * w) * a + sin(k * w) * b) / sin(w);
  }
  float fallen(float t) { // 0 = 하늘의 제자리, 1 = 고향. 갈수록 빨라져 부딪히듯 닿는다
    float k = aHome * (1.0 - uBack) * clamp((t - aFall) / (aLand - aFall), 0.0, 1.0);
    return k * k * (1.6 - 0.6 * k);
  }
  vec3 placed(float k, float high) {
    vec3 sky = part(position + vec3(0.001, high, 0.0)); float far = length(sky);
    return normalize(toward(sky / far, normalize(uEarth * aGlobe), k)) * mix(far, length(aGlobe), aHome * pow(k, 1.4));
  }
  float hush(vec2 at, float globe) { return 1.0 - 0.88 * globe * smoothstep(0.41, 0.46, at.y) * (1.0 - smoothstep(0.78, 0.83, at.y)) * (1.0 - smoothstep(0.55, 0.75, abs(at.x))); } // 지구 둘레에 떠 있는 별이 제목과 겹치면 어둡게 한다`;
// 마지막 장면에서는 내 취향의 행성에서 흩어져 하늘의 제자리로 돌아온다. aOrb: 떠나온 자리(화면 좌표) · 떠나는 차례(0–1) · 떠나온 행성이 있는지
const STAR_VERT = `${PATH}
  attribute vec3 aColor; attribute float aBorn; attribute vec4 aOrb;
  uniform float uHigh, uScale, uSize, uFlash, uHome, uDim, uGlobe, uCrowd, uBloom, uNear, uSwell, uMost, uWide, uRipe, uStill, uDot; uniform vec3 uGulp;
  varying vec3 vColor; varying float vA;
  void main() {
    float age = uT - aBorn, down = uT - aLand, k = fallen(uT);
    vec4 mv = modelViewMatrix * vec4(placed(k, uHigh), 1.0);
    float on = clamp(age / 0.35, 0.0, 1.0);
    float spark = exp(-max(age, 0.0) * 4.5) + (k >= 1.0 && down > 0.0 ? 0.9 * exp(-down * 4.0) : 0.0);
    float low = k * k * uGlobe; // 지구본에 붙어 있는 정도
    vColor = mix(aColor, vec3(1.0), 0.45 * min(1.0, spark));
    vA = on * mix(1.0, uDim, low) * (1.0 - 0.85 * uGlobe * (1.0 - aHome));
    gl_Position = projectionMatrix * mv;
    vec4 front = projectionMatrix * (mv + vec4(0.0, 0.0, 0.45 * low, 0.0));
    gl_Position.z = front.z / front.w * gl_Position.w; // 표면에 붙은 별의 빛이 불룩한 지구에 잘리지 않게 깊이만 앞으로 당긴다
    gl_PointSize = uSize * mix(1.0, uSwell, uNear) * mix(1.0, uRipe, uWide) * uCrowd * uScale / -mv.z * on * (1.0 + uFlash * spark) * mix(1.0, uHome, low);
    gl_PointSize = mix(min(gl_PointSize, mix(4096.0, uMost, uNear)), uDot * uCrowd, uStill); // 이미지에서는 멀고 가까운 별이 모두 같은 크기로 빛난다
    vec2 at = gl_Position.xy / gl_Position.w;
    vA *= hush(at, uGlobe);
    float bloom = clamp(uBloom * 1.5 - aOrb.z * 0.5, 0.0, 1.0);
    if (bloom < 1.0) {
      float e = 1.0 - pow(1.0 - bloom, 3.0); vec2 d = at - aOrb.xy;
      at = mix(at, aOrb.xy + d * e + vec2(-d.y * ${(H / W).toFixed(4)}, d.x * ${(W / H).toFixed(4)}) * 0.18 * sin(3.14159 * e), aOrb.w); // 살짝 휘어 날아간다
      gl_Position.xy = at * gl_Position.w; vA *= smoothstep(0.0, 0.12, bloom); gl_PointSize *= smoothstep(-0.1, 0.6, bloom);
    }
    if (uGulp.z > 0.0) { // 끝에서는 떠오르는 로고의 병 입구로, 가까운 별부터 감겨 들어간다. uGulp: 병 입구의 자리(화면 좌표)와 진행도
      vec2 d = (at - uGulp.xy) * vec2(${(W / H).toFixed(4)}, 1.0);
      float q = clamp((uGulp.z - 0.42 * min(1.0, length(d))) / 0.58, 0.0, 1.0); q *= q * (1.6 - 0.6 * q);
      float w = 1.9 * q; d = mat2(cos(w), sin(w), -sin(w), cos(w)) * d * (1.0 - q);
      gl_Position.xy = (uGulp.xy + d * vec2(${(H / W).toFixed(4)}, 1.0)) * gl_Position.w; vA *= 1.0 - smoothstep(0.93, 1.0, q); gl_PointSize *= 1.0 - 0.72 * q;
    }
    if (on <= 0.0 || vA <= 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`;
// 꼬리 — 조금 전까지 지나온 길을 따라 가늘어지는 빛줄기. aCorner: 꼬리를 따라간 정도(0–1)와 옆. uWake: 그동안 별 무리가 내려온 높이(이차식)
const TAIL = 0.2; // 꼬리에 남는 시간(초)
const TAIL_VERT = `${PATH}
  attribute vec3 aColor; attribute vec2 aCorner;
  uniform float uHigh, uGlobe, uScale, uCrowd; uniform vec2 uRes, uWake;
  varying vec3 vColor; varying vec2 vAt; varying float vA;
  vec4 past(float s, out float k) { k = fallen(uT - s * ${TAIL.toFixed(2)}); return modelViewMatrix * vec4(placed(k, uHigh + s * (uWake.x + s * uWake.y)), 1.0); }
  vec2 spot(vec4 mv) { vec4 p = projectionMatrix * mv; return p.xy / p.w; }
  void main() {
    float s = aCorner.x, k, q; vec4 mv = past(s, k), next = past(s + 0.03, q), head = past(0.0, q), end = past(1.0, q);
    if (mv.z > -0.3 || next.z > -0.3 || head.z > -0.3 || end.z > -0.3) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec2 at = spot(mv), d = (at - spot(next)) * uRes; float run = length((spot(head) - spot(end)) * uRes);
    d = length(d) > 0.0001 ? normalize(d) : vec2(0.0, 1.0);
    float low = k * k * uGlobe, wide = 0.34 * uCrowd * uScale / -mv.z * pow(1.0 - s, 0.8) * mix(1.0, 0.45, low);
    vColor = mix(aColor, vec3(1.0), 0.35 * (1.0 - s)); vAt = vec2(s, aCorner.y);
    vA = 0.5 * smoothstep(20.0, 160.0, run) * pow(1.0 - s, 1.7) * (1.0 - 0.85 * uGlobe * (1.0 - aHome)) * hush(at, uGlobe);
    vec4 front = projectionMatrix * (mv + vec4(0.0, 0.0, 0.45 * low, 0.0));
    gl_Position = vec4(at + vec2(-d.y, d.x) * aCorner.y * wide / uRes, front.z / front.w, 1.0);
    if (vA <= 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`;
const LINE_VERT = `${PLACE}
  attribute vec3 aA; attribute vec3 aB; attribute vec2 aCorner; attribute vec3 aColor; attribute float aStart; attribute float aShort; attribute float aLate;
  uniform float uHigh, uStill, uWidth, uLines, uLoose; uniform vec2 uRes;
  varying vec3 vColor; varying float vSide; varying float vA;
  void main() {
    vec4 a = projectionMatrix * modelViewMatrix * vec4(part(aA + vec3(0.001, uHigh, 0.0)), 1.0);
    vec4 b = projectionMatrix * modelViewMatrix * vec4(part(aB + vec3(0.001, uHigh, 0.0)), 1.0), from = a;
    float g = clamp((uT - aStart) / 0.45, 0.0, 1.0); g = 1.0 - pow(1.0 - g, 3.0);
    float off = clamp(uLoose * 1.6 - 0.6 * aLate, 0.0, 1.0); off *= off * (3.0 - 2.0 * off); // 풀릴 때는 뻗어 온 쪽부터 다음 별로 말려 들어간다
    a = mix(from, b, off * g); b = mix(from, b, g);
    vSide = aCorner.y; vColor = aColor;
    vA = step(0.001, g) * (1.0 - step(0.999, off)) * mix(1.0, 0.6 * aShort, uStill) * uLines;
    if (a.w < 0.2 || b.w < 0.2 || vA <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec2 d = (b.xy / b.w - a.xy / a.w) * uRes;
    d = length(d) > 0.001 ? normalize(d) : vec2(1.0, 0.0);
    vec4 c = mix(a, b, aCorner.x);
    c.xy += vec2(-d.y, d.x) * aCorner.y * uWidth * mix(1.0, 0.62, uStill) / uRes * 2.0 * c.w;
    gl_Position = c;
  }`;

// 공유 이미지의 바다. 그림은 어두운 쪽을 제곱근으로 펴서 저장했으므로(scripts/render-login-cosmos.mjs) 되돌리고, 어두운 하늘에 층이 지지 않게 고운 입자를 섞는다
const SEA_VERT = 'varying vec2 vUv; void main() { vUv = vec2(uv.x, 1.0 - uv.y); gl_Position = vec4(position.xy, 0.0, 1.0); }';
const SEA_FRAG = `uniform sampler2D map; uniform vec3 uNight; varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  void main() {
    vec3 e = texture2D(map, vUv).rgb;
    gl_FragColor = vec4(uNight + e * e * (1.0 - uNight) + (hash(gl_FragCoord.xy) - hash(gl_FragCoord.xy + 17.0)) / 255.0, 1.0);
  }`;

// 가운데에서 멀어진 정도(0–1)로 진하기를 정하는 흰 그림
function mask(size: number, alpha: (r: number) => number) {
  const d = new Uint8Array(size * size * 4).fill(255), c = (size - 1) / 2;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const r = Math.hypot(x - c, y - c) / (size / 2);
    d[(y * size + x) * 4 + 3] = r >= 1 ? 0 : Math.round(255 * Math.min(1, alpha(r)));
  }
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

export class RecapScene {
  readonly stars: Star[]; readonly time: Timeline;
  readonly births: number[]; // 별마다 하늘에서 켜지는 시각
  readonly cats: { cat: Cat; count: number }[]; // 주종마다 별의 수, 많은 순서대로
  readonly homes: Home[]; // 지구본에서 켜지는 나라, 켜지는 순서대로
  readonly edges: { a: number; b: number; t: number }[] = []; // 별자리 선 — 이름표가 피해 갈 수 있게 남겨 둔다
  private gl: ExpoWebGLRenderingContext; private ren: THREE.WebGLRenderer;
  private target: THREE.WebGLRenderTarget;
  private scene = new THREE.Scene(); private front = new THREE.Scene(); // front: 장면 위에 겹치는 도형
  private cam = new THREE.PerspectiveCamera(50, W / H, 0.1, 2000);
  private u = { uT: { value: 0 }, uStill: { value: 0 }, uGlobe: { value: 0 }, uHigh: { value: 0 }, uHover: { value: 0 }, uLoose: { value: 0 }, uWake: { value: new THREE.Vector2() }, uEarth: { value: new THREE.Matrix3() }, uCrowd: { value: 1 }, uBack: { value: 0 }, uLines: { value: 1 }, uBloom: { value: 1 }, uNear: { value: 0 }, uWide: { value: 0 }, uGulp: { value: new THREE.Vector3() } };
  private tour: Tour;
  private tilt: number; // 고향들이 화면 가운데로 오게 지구본을 기울이는 각
  private sky: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>; // 배경의 잔별
  private sea: THREE.Mesh | null = null; // 공유 이미지에서 별자리 아래에 깔리는 바다
  private globe = new THREE.Group();
  private earth: THREE.ShaderMaterial; private air: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private map: MapTexture;
  private lit = 0;
  private dust: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private halo: THREE.Sprite; private ring: THREE.Sprite;
  private tails: THREE.Mesh | null = null; // 내려가는 별의 꼬리
  private falls: number[]; // 별마다 하늘을 떠나는 시각. 고향을 모르면 NaN
  private shapes: Shapes;
  readonly cast: Card[]; // 크게 보여 줄 술, 보여 줄 차례대로
  readonly orbs: Orb[]; // 내 취향을 이루는 향과 맛, 센 것부터
  private size: number; // 지평선으로 내려가기 직전에 보이는 지구의 반지름(px)
  private center: number[]; private aloft: number; private chart: { center: number[]; far: number; th: number }; // 1막에서 카메라가 바라보는 별자리의 가운데 · 그 별자리가 떠 있는 지구 위의 높이 · 이미지에서 별자리를 보는 자리
  private heart: number[]; private span: [number, number]; // 마지막 장면에서 카메라가 도는 곳 — 내 별들의 한가운데와, 거기서 물러나기 시작하는 거리·다 물러난 거리
  private seen = new Map<number, Float32Array>();
  private pose = new THREE.Matrix4(); private turn = new THREE.Matrix4();

  // sides: 내 취향의 여섯 갈래. 기록이 적어 알 수 없으면 null · deck: 술 카드
  constructor(gl: ExpoWebGLRenderingContext, stars: Star[], time: Timeline, sides: number[] | null, deck: Deck) {
    this.gl = gl; this.stars = stars; this.time = time;
    this.ren = createRenderer(gl);
    this.ren.setSize(W, H, false);
    this.ren.setClearColor(new THREE.Color(C.night), 1);
    this.target = new THREE.WebGLRenderTarget(W, H, { depthBuffer: true, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    // 화면과 같은 색이 나오도록 셰이더가 sRGB 로 내보내고, 버퍼는 변환 없이 저장한다.
    (this.target as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    this.target.texture.colorSpace = THREE.SRGBColorSpace;
    this.target.texture.internalFormat = 'RGBA8';

    // 앱보다 훨씬 가까이서 크게 보므로, 빛이 원판처럼 보이지 않게 가장자리로 갈수록 스러지는 그림을 따로 쓴다
    const dot = dotTexture(), glow = mask(128, (r) => 0.75 * Math.exp(-((r / 0.2) ** 2)) + 0.3 * (1 - r) ** 2.4), ring = mask(256, (r) => Math.exp(-(((r - 0.9) / 0.012) ** 2)) + 0.14 * (r < 0.9 ? (r / 0.9) ** 7 : 0));
    // 앱의 하늘에서 가장 작은 별만 쓴다(402pt 화면에서 보는 크기) — 은하수 띠와 성운, 반짝이는 큰 별은 내 별자리 옆에서 지저분해 보인다
    this.sky = makeSky(dot, W / 402, { value: 0 }).objects[0] as typeof this.sky;
    this.scene.add(this.sky);

    this.births = birthTimes(stars.length, time);
    const [x, y, z] = this.center = frameOf(stars).center;
    const th = broadside(stars);
    this.chart = { ...frameOf(stars, CHART, th), th };
    // 떨어지기 전에는 지구가 화면 아래에 숨어 있게 띄운다 — 별이 넓게 흩어져 카메라가 멀리 물러나면 그만큼 더 높이
    this.aloft = Math.max(19, 0.56 * time.plan.far + 1.9 * GLOBE_R + 1.05 * (x * Math.sin(VIEW) + z * Math.cos(VIEW)) - y);
    this.cats = catsOf(stars);

    const here = stars.filter((s) => s.globe), begin = here[0]?.globe ?? [0, 0, GLOBE_R]; // 지구를 밝히는 빛이 시작되는 곳
    this.tour = makeTour(stars, time);
    this.homes = this.tour.homes;
    this.falls = this.tour.lands.map((t, i) => Math.max(time.fall + 0.1, t - 1.15 - 0.25 * Math.abs(Math.sin(i * 12.9))));
    this.tilt = Math.max(-0.75, Math.min(0.6, 0.85 * this.tour.lat - 0.37));

    // 별이 몇 개뿐이면 하나하나 눈에 띄므로, 카메라가 물러나 그 별이 화면에 들어온 뒤에 켠다. 마지막 별의 이름까지 읽을 틈은 남긴다
    for (let i = 1; i < stars.length && stars.length <= FEW; i++) {
      const latest = time.grown - 0.6 - 0.2 * (stars.length - 1 - i);
      let t = Math.max(this.births[i], this.births[i - 1] + 0.3);
      while (t < time.grown - 0.8 && Math.abs(this.screens(t)[i * 2] - W / 2) > W / 2 - 60) t += 0.05;
      this.births[i] = Math.min(t, latest);
    }

    const span = [0, 1, 2].map((k) => stars.map((s) => s.sky[k])).map((v) => [Math.min(...v), Math.max(...v)]);
    this.heart = span.map(([a, b]) => (a + b) / 2);
    const wide = 4.65 * Math.max(...stars.map((s) => Math.hypot(s.sky[0] - this.heart[0], s.sky[2] - this.heart[2]))), tall = 2.35 * (span[1][1] - span[1][0]); // 가로·세로로 꼭 들어차는 거리
    const many = stars.length > FEW; // 많으면 앱에서처럼 별 사이에서 시작해 물러나고, 몇 개뿐이면 처음부터 모두 보인다. 제목과 라벨에는 닿지 않는다
    this.span = [Math.max(7, tall * 0.95, wide * (many ? 0.58 : 1)), Math.max(8, tall, wide * (many ? 0.92 : 1.06))];
    this.orbs = time.taste < time.end ? orbsOf(weigh(sides)) : [];

    this.addStars(dot, glow);
    this.addLines();
    if (time.plan.globe) this.addTails();
    this.cast = deck.cards.slice(0, deck.main);
    this.shapes = new Shapes(deck, time);
    this.front.add(this.shapes.group);
    this.size = FAR / Math.sqrt(time.camera(time.dive).r ** 2 - GLOBE_R ** 2);

    // 지구본
    this.map = new MapTexture(this.mapStats(0));
    this.earth = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: this.map.tex }, uReveal: { value: 0 }, uFrom: { value: new THREE.Vector3().fromArray(begin).normalize() },
      },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vP; void main() { vUv = uv; vP = normalize(position); vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform sampler2D map; uniform float uReveal; uniform vec3 uFrom; varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vP;
        void main() {
          vec3 here = normalize(vP);
          float past = uReveal - acos(clamp(dot(here, uFrom), -1.0, 1.0)); // 첫 별에서 퍼진 빛이 지나간 뒤 — 음수면 아직 어둡다
          float seen = smoothstep(0.0, 0.7, past);
          float d = (past - 0.34) / 0.2;
          float wave = exp(-d * d) + 0.2 * smoothstep(0.0, 0.4, past) * exp(-max(past, 0.0) * 2.6); // 앞장서는 빛과 옅은 여운
          float f = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
          float rim = pow(1.0 - f, 3.0);
          vec3 c = texture2D(map, vUv).rgb, night = c * 0.3 * (0.35 + 0.65 * f) + vec3(0.03, 0.055, 0.11) * rim; // 빛이 닿기 전의 지구
          c = c * (0.72 + 0.38 * f) * (1.0 + 1.5 * wave) + vec3(0.12, 0.22, 0.43) * rim + vec3(0.2, 0.27, 0.42) * wave;
          c = mix(night, c, seen);
          gl_FragColor = vec4(c, smoothstep(0.0, 0.13, f));
          #include <colorspace_fragment>
        }`,
      transparent: true,
    });
    this.globe.add(new THREE.Mesh(new THREE.SphereGeometry(GLOBE_R, 128, 96), this.earth));
    // 지구를 두르는 빛 — 잘게 나눈다. 화면보다 큰 삼각형은 iOS EXGL 이 빠뜨려 빛이 반쪽만 남는다
    const size = (GLOBE_R * 2) / EDGE;
    this.air = new THREE.Mesh(new THREE.PlaneGeometry(size, size, 16, 16),
      new THREE.MeshBasicMaterial({ map: mask(256, (r) => (r < EDGE ? 0.5 * (r / EDGE) ** 8 : 0.5 * (1 - (r - EDGE) / (1 - EDGE)) ** 2.6)), color: 0x6f96e6, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.air.renderOrder = -2;
    this.scene.add(this.globe, this.air);

    // 첫 별 탄생 — 앱의 별 탄생 연출과 같은 계산
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(96 * 3), 3));
    const opts = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending };
    this.dust = new THREE.Points(geo, new THREE.PointsMaterial({ ...opts, map: dot, color: C.gold, size: 0.034 }));
    this.dust.frustumCulled = false;
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ ...opts, map: glow, color: C.gold }));
    this.ring = new THREE.Sprite(new THREE.SpriteMaterial({ ...opts, map: ring, color: C.accent800 }));
    this.scene.add(this.dust, this.halo, this.ring);
  }

  // 지도에서 불이 켜진 나라만 금빛으로 칠한다
  private mapStats(lit: number) {
    const stats: Record<string, { total: number; drunk: number }> = {};
    for (const iso in dogamIndex.countries) stats[iso] = { total: dogamIndex.countries[iso].total, drunk: 0 };
    this.homes.slice(0, lit).forEach((c) => { stats[c.iso] = { total: 1, drunk: 1 }; });
    return stats;
  }

  private addStars(dot: THREE.Texture, glow: THREE.Texture) {
    const g = new THREE.BufferGeometry();
    const set = (name: string, size: number, pick: (s: Star, i: number) => number[]) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(this.stars.flatMap(pick)), size));
    set('position', 3, (s) => s.sky);
    set('aGlobe', 3, (s) => s.globe ?? s.sky);
    set('aColor', 3, (s) => new THREE.Color(CAT_INK[s.cat]).toArray());
    set('aHome', 1, (s) => [s.globe ? 1 : 0]);
    set('aBorn', 1, (_, i) => [this.births[i]]);
    set('aFall', 1, (s, i) => [s.globe ? this.falls[i] : 0]);
    set('aLand', 1, (s, i) => [s.globe ? this.tour.lands[i] : 1]);
    set('aOrb', 4, (s, i) => { // 그 별에서 가장 두드러지는 맛의 행성에서 떠난다
      const k = this.orbs.findIndex((o) => s.taste && s.taste[o.axis] >= Math.max(...s.taste)), turn = i * 2.4, late = (i * 0.618) % 1;
      if (k < 0) return [0, 0, late, 0];
      const [x, y] = orbAt(this.orbs[k], k, this.time.finale, this.time), r = this.orbs[k].r * 0.75 * Math.sqrt((i * 0.377) % 1);
      return [((x + r * Math.cos(turn)) / W) * 2 - 1, 1 - ((y + r * Math.sin(turn)) / H) * 2, late, 1];
    });
    const few = this.stars.length <= FEW ? 1.5 : 1; // 별이 몇 개뿐이면 더 크게
    const make = (map: THREE.Texture, size: number, flash: number, core: boolean, home: number, dim: number, swell: number, most: number, ripe: number, still: number) => { // swell·most: 마지막 장면에서 앱의 별처럼 키우는 정도와, 가까워도 넘지 않는 크기(px) · still: 이미지에서의 크기(px)
      const m = new THREE.ShaderMaterial({
        uniforms: {
          ...this.u, map: { value: map }, uSize: { value: size }, uScale: { value: H / 2 }, uFlash: { value: flash }, uHome: { value: home }, uDim: { value: dim }, uSwell: { value: swell }, uMost: { value: most }, uRipe: { value: ripe }, uDot: { value: still * few },
        },
        vertexShader: STAR_VERT,
        fragmentShader: core
          ? 'uniform sampler2D map; uniform float uNear, uStill; varying vec3 vColor; varying float vA; void main() { float a = mix(texture2D(map, gl_PointCoord).a, 1.0 - smoothstep(0.58, 1.0, 2.0 * length(gl_PointCoord - 0.5)), uStill); if (a < 0.02) discard; gl_FragColor = vec4(mix(vColor, vec3(1.0), 0.25 + 0.3 * uNear + 0.5 * uStill), a * min(vA, 1.0)); \n#include <colorspace_fragment>\n }'
          : 'uniform sampler2D map; uniform float uStill; varying vec3 vColor; varying float vA; void main() { float a = texture2D(map, gl_PointCoord).a; gl_FragColor = vec4(vColor, a * mix(0.85, 0.5, uStill) * vA); \n#include <colorspace_fragment>\n }',
        transparent: true, depthWrite: false, blending: core ? THREE.NormalBlending : THREE.AdditiveBlending,
      });
      const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = core ? 5 : 4;
      this.scene.add(p);
      return p;
    };
    make(glow, 1.7, 1.2, false, 0.3, 0.4, 2.3 * few, 230 * few, few > 1 ? 1.9 : 1.25, 122); make(dot, 0.3, 0.5, true, 0.42, 1, 1.5 * few, 28 * few, few > 1 ? 1.6 : 1.2, 14);
  }

  // 꼬리 — 별마다 지나온 길을 여러 칸으로 나눈 띠 하나
  private addTails() {
    const N = 40, rows = this.stars.flatMap((s, i) => Array.from({ length: (N + 1) * 2 }, (_, v) => ({ s, i, at: [Math.floor(v / 2) / N, v % 2 ? 1 : -1] }))), g = new THREE.BufferGeometry();
    const set = (name: string, size: number, pick: (v: (typeof rows)[number]) => number[]) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(rows.flatMap(pick)), size));
    set('position', 3, ({ s }) => s.sky); set('aGlobe', 3, ({ s }) => s.globe ?? s.sky); set('aHome', 1, ({ s }) => [s.globe ? 1 : 0]);
    set('aFall', 1, ({ s, i }) => [s.globe ? this.falls[i] : 0]); set('aLand', 1, ({ s, i }) => [s.globe ? this.tour.lands[i] : 1]);
    set('aColor', 3, ({ s }) => new THREE.Color(CAT_INK[s.cat]).toArray()); set('aCorner', 2, ({ at }) => at);
    g.setIndex(this.stars.flatMap((_, i) => Array.from({ length: N }, (_, k) => { const o = (i * (N + 1) + k) * 2; return [o, o + 1, o + 2, o + 1, o + 3, o + 2]; }).flat()));
    const m = new THREE.ShaderMaterial({
      uniforms: { ...this.u, uScale: { value: H / 2 }, uRes: { value: new THREE.Vector2(W, H) } },
      vertexShader: TAIL_VERT,
      fragmentShader: `varying vec3 vColor; varying vec2 vAt; varying float vA;
        void main() { float s = 1.0 - vAt.y * vAt.y; gl_FragColor = vec4(vColor, s * s * vA);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    this.tails = new THREE.Mesh(g, m); this.tails.frustumCulled = false; this.tails.renderOrder = 3;
    this.scene.add(this.tails);
  }

  private addLines() {
    const a: number[] = [], b: number[] = [], corner: number[] = [], color: number[] = [], start: number[] = [], late: number[] = [], short: number[] = [], index: number[] = [];
    this.aim(this.time.end, true);
    const at = this.spots(0); // 이미지에서 보이는 별의 자리
    for (const cat of new Set(this.stars.map((s) => s.cat))) {
      const group = this.stars.map((s, i) => ({ s, i })).filter((x) => x.s.cat === cat);
      const id = new Map(group.map(({ s, i }) => [new Float32Array(s.sky).join(), i]));
      const segs = constellationSegments(group.map((x) => x.s.sky)); // 앱 별자리와 같은 연결
      const ends = (k: number) => { const p = Array.from(segs.slice(k, k + 3)); return { p, i: id.get(p.join())! }; };
      const joins = Array.from({ length: segs.length / 6 }, (_, k) => [ends(k * 6), ends(k * 6 + 3)]);
      // 이미지에서는 유난히 긴 선을 뺀다 — 멀리 떨어진 무리를 잇는 선이 하늘을 가로지르면 별자리가 낙서처럼 보인다
      const long = joins.map(([p, q]) => Math.hypot(at[p.i * 2] - at[q.i * 2], at[p.i * 2 + 1] - at[q.i * 2 + 1])), most = Math.max(150, 2.6 * (long.slice().sort((x, y) => x - y)[long.length >> 1] ?? 0));
      const ink = new THREE.Color(CAT_INK[cat]).toArray();
      joins.forEach(([p, q], j) => {
        const [from, to] = this.births[p.i] <= this.births[q.i] ? [p, q] : [q, p]; // 먼저 태어난 별에서 뻗어 나간다
        const t0 = this.births[to.i] + 0.12;
        this.edges.push({ a: p.i, b: q.i, t: t0 });
        // 선 하나를 여러 칸으로 나눈다 — 화면 가장자리에 걸친 큰 삼각형을 iOS EXGL 이 빠뜨리는 문제를 피한다
        const base = a.length / 3;
        for (let k = 0; k <= STEPS; k++) for (const side of [-1, 1]) {
          a.push(...from.p); b.push(...to.p); corner.push(k / STEPS, side); color.push(...ink); start.push(t0); late.push(seg(t0, this.time.grow, this.time.grown)); short.push(long[j] > most ? 0 : 1);
        }
        for (let k = 0; k < STEPS; k++) { const o = base + k * 2; index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
      });
    }
    const g = new THREE.BufferGeometry();
    const set = (name: string, v: number[], size: number) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(v), size));
    set('position', a, 3); set('aA', a, 3); set('aB', b, 3); set('aCorner', corner, 2); set('aColor', color, 3); set('aStart', start, 1); set('aLate', late, 1); set('aShort', short, 1);
    g.setIndex(index);
    const m = new THREE.ShaderMaterial({
      uniforms: { ...this.u, uWidth: { value: 7 }, uRes: { value: new THREE.Vector2(W, H) } },
      vertexShader: LINE_VERT,
      fragmentShader: `varying vec3 vColor; varying float vSide; varying float vA;
        void main() { float s = abs(vSide); float core = 1.0 - smoothstep(0.12, 0.3, s); float glow = exp(-s * s * 7.0) * 0.3;
          gl_FragColor = vec4(vColor, (core * 0.62 + glow) * vA);
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 2;
    this.scene.add(mesh);
  }

  // 지구본의 자세 — tour 가 정한 경도가 카메라를 마주 보게 돌리고, 고향들이 가운데로 오게 기울인다
  private aimEarth(t: number, th: number) {
    this.pose.makeRotationAxis(new THREE.Vector3(Math.cos(th), 0, -Math.sin(th)), this.tilt);
    return this.pose.multiply(this.turn.makeRotationY(th - Math.PI / 2 - this.tour.view(t)));
  }

  // 마지막 장면의 카메라 — 앱의 우주 화면처럼 내 별들 둘레를 돈다
  private orbit(t: number) {
    const s = t - this.time.finale;
    return { r: mix(...this.span, smooth(seg(s, 0, 4.4))), th: VIEW - 0.7 + 0.36 * s, ph: 1.22 - 0.02 * s, first: 0, shift: -100 };
  }

  // 시각 t 의 카메라. 이름표 자리를 미리 계산할 때도 같은 함수를 쓴다.
  private aim(t: number, still = false) {
    const T = this.time, last = !still && t >= T.count, c = still ? { r: this.chart.far, th: this.chart.th, ph: POLE, first: 0, shift: 212 } : last ? this.orbit(t) : T.camera(t); // 이미지에서는 아래에 바다를 남기고 별자리를 위쪽에 둔다
    if (!still && T.plan.globe && t > T.dive && t < T.count) { // 지평선이 될 때까지 지구로 내려간다 — 겹쳐 그리는 도형과 같은 자리, 같은 크기로
      const h = horizon(t, T, this.size);
      c.r = Math.hypot(FAR / h.r, GLOBE_R); c.shift = H / 2 - h.top - h.r;
    }
    const sp = Math.sin(c.ph), high = this.high(t - LAG), rest = (1 - c.first) * (T.plan.globe ? 1 - this.sink(t - LAG) : 1); // 지구에 닿으면 지구의 가운데를 본다
    const at = still ? this.chart.center : last ? this.heart : this.stars[0].sky.map((v, i) => v * c.first + this.center[i] * rest + (i === 1 ? high : 0));
    const birth = birthFrame(this.spark(t)), dist = c.r * (1 - 0.1 * birth.zoom);
    this.cam.position.set(at[0] + dist * sp * Math.sin(c.th), at[1] + dist * Math.cos(c.ph), at[2] + dist * sp * Math.cos(c.th));
    this.cam.lookAt(at[0], at[1], at[2]);
    this.cam.setViewOffset(W, H, 0, c.shift, W, H);
    this.cam.updateMatrixWorld();
    return { birth, th: c.th };
  }

  // 별자리와 카메라가 지구 위로 떠 있는 높이 — 1막에서는 화면 아래 멀리에 지구가 있고, 2막으로 넘어가며 함께 내려간다
  private high(t: number) { const T = this.time; return T.plan.globe && t < T.globe ? this.aloft * (1 - this.sink(t)) : 0; }
  private sink(t: number) { return smooth(1 - (1 - seg(t, this.time.fall + 0.05, this.time.globe - LAG)) ** 1.25); }

  // 첫 별 탄생 연출의 진행도 — 제목이 떠 있는 동안 먼지가 모여들고 born 에 불이 붙는다
  private spark(t: number) { return seg(t, this.time.born - 1.55, this.time.born + 1.15); }

  // 별들의 화면 좌표(px). [x0, y0, x1, y1, …] — 이름표를 다는 동안에는 별이 하늘의 제자리에 있다. 카메라 뒤에 있는 별은 화면 밖 값을 준다.
  screens(t: number): Float32Array {
    const had = this.seen.get(t);
    if (had) return had;
    this.aim(t);
    const xy = this.spots(this.high(t));
    if (this.seen.size > 240) this.seen.clear();
    this.seen.set(t, xy);
    return xy;
  }

  // 지금 카메라에서 본 별들의 화면 좌표. high: 별자리가 떠 있는 높이
  private spots(high: number): Float32Array {
    const v = new THREE.Vector3(), xy = new Float32Array(this.stars.length * 2);
    this.stars.forEach((s, i) => {
      v.fromArray(s.sky); v.y += high; v.applyMatrix4(this.cam.matrixWorldInverse);
      if (v.z > -0.1) { xy.set([-1e4, -1e4], i * 2); return; }
      v.applyMatrix4(this.cam.projectionMatrix);
      xy.set([(v.x * 0.5 + 0.5) * W, (0.5 - v.y * 0.5) * H], i * 2);
    });
    return xy;
  }

  // 공유 이미지에 깔 바다. px: 위쪽 행부터의 RGBA
  backdrop(px: Uint8Array, w: number, h: number) {
    const map = new THREE.DataTexture(px as Uint8Array<ArrayBuffer>, w, h, THREE.RGBAFormat); map.minFilter = map.magFilter = THREE.LinearFilter; map.needsUpdate = true;
    this.sea = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 9, 16), new THREE.ShaderMaterial({ uniforms: { map: { value: map }, uNight: { value: display(C.night) } }, vertexShader: SEA_VERT, fragmentShader: SEA_FRAG, depthTest: false, depthWrite: false }));
    this.sea.frustumCulled = false; this.sea.renderOrder = -10;
    this.scene.add(this.sea);
  }

  // 시각 t 에 화면을 덮는 도형
  look(t: number) { return lookAt(t, this.time, this.cats, this.cast.map((c) => c.cat), this.orbs, this.size); }

  // still: 공유 이미지 — 바다 위에 별자리만 그린다
  render(t: number, still = false) {
    const T = this.time, u = this.u, land = T.plan.globe > 0, back = still || t >= T.count; // back: 지평선에 닿은 뒤 — 별은 모두 하늘의 제자리에 있다
    const look = still ? null : this.look(t), card = this.cast.length && T.bands > T.end && t > T.finale - 0.1 ? this.cast[this.cast.length - 1].star * 2 : -1;
    const home = card < 0 || still ? null : [...this.screens(t).subarray(card, card + 2)], { birth, th } = this.aim(t, still);
    this.sky.visible = !still;
    if (this.sea) this.sea.visible = still;
    u.uT.value = t;
    u.uStill.value = still ? 1 : 0;
    const high = still ? 0 : this.high(t), down = land ? smooth(seg(t, T.fall, T.globe - 0.2)) : 0; // down: 지구로 내려온 정도
    u.uGlobe.value = back ? 0 : down;
    u.uHigh.value = high; u.uHover.value = land && !back ? HOVER : 0;
    if (this.tails) { // 꼬리가 남는 동안의 높이를 이차식으로 잇는다
      const half = this.high(t - TAIL / 2) - high, full = this.high(t - TAIL) - high;
      u.uWake.value.set(4 * half - full, 2 * full - 4 * half); this.tails.visible = !back && t > T.fall;
    }
    u.uBack.value = back ? 1 : 0;
    u.uBloom.value = back && !still ? seg(t, T.finale + 0.05, T.finale + 1.15) : 1;
    u.uNear.value = back && !still ? 1 : 0;
    u.uWide.value = still ? 1 : back ? 0 : smooth(seg(t, T.born + 0.6, T.grown)) * (1 - down); // 카메라가 물러난 만큼 별을 키운다
    const [x, y] = logoAt(t, T).mouth;
    u.uGulp.value.set((x / W) * 2 - 1, 1 - (y / H) * 2, still ? 0 : seg(t, T.outro + 0.15, T.outro + 0.92));
    const fade = Math.min(T.fall, T.dive);
    u.uLines.value = back && !still ? smooth(seg(t, T.finale + 0.85, T.finale + 1.5)) * (1 - seg(t, T.outro, T.outro + 0.4)) : 1;
    u.uLoose.value = back ? 0 : seg(t, fade - 0.12, fade + 0.42);

    // 배경의 잔별은 카메라를 따라다니고, 지구로 내려가는 동안에는 위로 흐른다. 로고가 커질 때 한 번 더 옅어진다
    this.sky.position.copy(this.cam.position);
    this.sky.quaternion.setFromAxisAngle(new THREE.Vector3().setFromMatrixColumn(this.cam.matrixWorld, 0), land && !back ? TILT * this.sink(t - LAG) : 0);
    this.sky.material.opacity = 0.55 - 0.2 * seg(t, T.outro + 0.3, T.outro + 0.9);

    // 첫 별
    const b = this.spark(t);
    for (const o of [this.dust, this.halo, this.ring]) { o.position.fromArray(this.stars[0].sky); o.position.y += high; o.visible = b > 0 && b < 1; }
    if (this.halo.visible) {
      this.dust.visible = !birth.ring; // 먼지는 별이 되면서 사라진다 — 다시 흩어지지 않는다
      const pos = this.dust.geometry.attributes.position;
      moveDust(pos.array as Float32Array, birth.radius, b); pos.needsUpdate = true;
      this.dust.material.opacity = birth.opacity;
      this.halo.scale.setScalar(0.6 + 2.6 * birth.glow); this.halo.material.opacity = birth.glow;
      const wave = seg(birth.ring, 0, 0.6); // 빛의 고리는 카메라가 멀어지기 전에 다 퍼지고 스러진다
      this.ring.scale.setScalar(0.2 + 5 * (1 - (1 - wave) ** 2)); this.ring.material.opacity = wave > 0 ? 0.7 * (1 - wave) ** 2.6 : 0;
    }

    // 기록이 아주 많으면 별을 줄여 빛이 하얗게 뭉치지 않게 한다
    u.uCrowd.value = 1 - smooth(seg(t, T.grow, T.grown + 0.2)) * (1 - Math.min(1, (45 / this.stars.length) ** 0.45));

    // 지구본
    this.globe.visible = this.air.visible = land && !back && t > T.fall;
    const pose = this.aimEarth(t, th);
    u.uEarth.value.setFromMatrix4(pose); // 지구가 보이기 전에 떠나는 별도 고향 쪽으로 간다
    if (this.globe.visible) {
      this.globe.quaternion.setFromRotationMatrix(pose);
      const e = this.earth.uniforms, lift = smooth(seg(t, T.globe, T.globe + 1.4));
      e.uReveal.value = 6 * seg(t, T.globe, T.globe + 2.6) ** 1.15;
      this.air.material.opacity = (0.45 + 0.55 * lift) * (1 - seg(t, T.dive, T.dive + 0.5));
      this.air.lookAt(this.cam.position); // 늘 카메라를 마주 본다
      const known = this.homes.filter((c) => c.t <= t).length;
      if (known !== this.lit) { this.lit = known; this.map.paint(this.mapStats(known)); }
    }
    this.shapes.show(look, t, T, home);
    this.ren.setRenderTarget(this.target);
    this.ren.autoClear = true;
    if (look && look.veil >= 1) this.ren.clear(); else this.ren.render(this.scene, this.cam); // 다 덮였으면 뒤는 그리지 않는다
    this.ren.autoClear = false;
    if (!still && this.shapes.group.visible) this.ren.render(this.front, this.cam);
  }

  // 마지막으로 그린 장면을 RGBA 로 읽는다(아래쪽 행부터)
  read(pixels: Uint8Array) {
    this.gl.readPixels(0, 0, W, H, this.gl.RGBA, this.gl.UNSIGNED_BYTE, pixels as never);
  }

  // GPU 메모리는 GL 컨텍스트를 없앨 때 함께 풀린다. three 가 공유 스프라이트 도형에 걸어 둔 참조만 여기서 끊는다.
  dispose() {
    this.scene.traverse((o) => { (o as THREE.Mesh).geometry?.dispose(); });
    this.ren.dispose();
  }
}
