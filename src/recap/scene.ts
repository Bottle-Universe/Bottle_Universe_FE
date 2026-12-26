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
import { orbsOf } from './palate';
import type { Orb } from './palate';
import { horizon, logoAt, lookAt, orbAt, Shapes } from './shapes';
import { catsOf } from './stars';
import type { Star } from './stars';
import { birthTimes, FEW, H, mix, seg, smooth, VIEW, W } from './timeline';
import type { Timeline } from './timeline';
import { makeTour } from './tour';
import type { Home, Tour } from './tour';

const STEPS = 8; // 별자리 선 하나를 나누는 칸 수
const SKY_TURN = 4.19; // 하늘을 돌려 두는 각 — 성운이 제목 뒤가 아니라 은하의 아래쪽에 온다
const HOVER = 3.3; // 지구가 생길 때 그 안에 있던 별이 비켜나 머무는 거리
const EDGE = 1 / 1.36; // 지구를 두르는 빛 그림에서 지구가 차지하는 비율
const FAR = (H / 2 / Math.tan((25 * Math.PI) / 180)) * GLOBE_R; // 화면에 보이는 지구의 반지름(px)은 FAR / √(거리² - 지구 반지름²)
const MAP = { r: 33.4, th: 0.58, ph: 1.145, first: 0, shift: 204 }; // 별 지도를 보는 자리 — 아래에 이름을 적을 곳을 남기고 은하를 위쪽에 둔다

// 별은 하늘의 제자리에서 켜지고, aFall 에 자리를 떠나 지구를 감아 돌며 aLand 에 고향(지구본 위)에 내려앉는다.
// aHome: 1 = 고향이 있는 별, 0 = 고향을 모르는 별(하늘에 남아 어두워진다). uLag 는 꼬리 — 조금 전의 모습을 옅게 겹쳐 그린다.
// 마지막 장면에서는 내 취향의 행성에서 흩어져 하늘의 제자리로 돌아온다. aOrb: 떠나온 자리(화면 좌표) · 떠나는 차례(0–1) · 떠나온 행성이 있는지
const STAR_VERT = `
  attribute vec3 aGlobe; attribute vec3 aColor; attribute float aHome; attribute float aBorn; attribute float aFall; attribute float aLand; attribute float aTop; attribute vec4 aOrb;
  uniform float uT, uLag, uScale, uSize, uFocus, uFlash, uHome, uDim, uGlobe, uCrowd, uBack, uBloom, uNear, uSwell, uMost; uniform vec3 uGulp; uniform mat3 uEarth;
  varying vec3 vColor; varying float vA;
  vec3 toward(vec3 a, vec3 b, float k) { // 두 방향 사이를 고르게 돈다 — 지구를 뚫지 않고 돌아간다
    float w = acos(clamp(dot(a, b), -0.9995, 0.9999));
    return (sin((1.0 - k) * w) * a + sin(k * w) * b) / sin(w);
  }
  void main() {
    float t = uT - uLag, age = t - aBorn, down = t - aLand;
    float k = aHome * (1.0 - uBack) * clamp((t - aFall) / (aLand - aFall), 0.0, 1.0);
    k = k * k * (1.6 - 0.6 * k); // 0 = 하늘의 제자리, 1 = 고향. 갈수록 빨라져 부딪히듯 닿는다
    vec3 sky = position + vec3(0.001, 0.0, 0.0); float far = length(sky);
    vec3 p = normalize(toward(sky / far, normalize(uEarth * aGlobe), k));
    far = mix(far, max(far, ${HOVER.toFixed(1)}), uGlobe);
    p *= mix(far, length(aGlobe), aHome * pow(k, 1.4));
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float on = clamp(age / 0.35, 0.0, 1.0);
    float spark = exp(-max(age, 0.0) * 4.5) + (k >= 1.0 && down > 0.0 ? 0.9 * exp(-down * 4.0) : 0.0);
    float low = k * k * uGlobe; // 지구본에 붙어 있는 정도
    float dim = mix(1.0, mix(0.13, 1.18, aTop), uFocus);
    vColor = mix(aColor, vec3(1.0), 0.45 * min(1.0, spark));
    vA = on * dim * mix(1.0, uDim, low) * (1.0 - 0.85 * uGlobe * (1.0 - aHome));
    gl_Position = projectionMatrix * mv;
    vec4 front = projectionMatrix * (mv + vec4(0.0, 0.0, 0.45 * low, 0.0));
    gl_Position.z = front.z / front.w * gl_Position.w; // 표면에 붙은 별의 빛이 불룩한 지구에 잘리지 않게 깊이만 앞으로 당긴다
    gl_PointSize = uSize * mix(1.0, uSwell, uNear) * uCrowd * uScale / -mv.z * on * (1.0 + uFlash * spark) * mix(1.0, uHome, low) * mix(1.0, mix(0.8, 1.15, aTop), uFocus);
    gl_PointSize = min(gl_PointSize, mix(4096.0, uMost, uNear));
    vec2 at = gl_Position.xy / gl_Position.w; // 지구 둘레에 떠 있는 별이 제목과 겹치면 어둡게 한다
    vA *= 1.0 - 0.88 * uGlobe * smoothstep(0.41, 0.46, at.y) * (1.0 - smoothstep(0.78, 0.83, at.y)) * (1.0 - smoothstep(0.55, 0.75, abs(at.x)));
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
    if (uLag > 0.0) { vA *= 0.42 * sin(k * 3.14159) * (1.0 - uLag * 4.2); gl_PointSize *= 1.0 - uLag * 2.6; }
    if (on <= 0.0 || vA <= 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`;
const LINE_VERT = `
  attribute vec3 aA; attribute vec3 aB; attribute vec2 aCorner; attribute vec3 aColor; attribute float aStart; attribute float aTop;
  uniform float uT, uFocus, uWidth, uLines; uniform vec2 uRes;
  varying vec3 vColor; varying float vSide; varying float vA;
  void main() {
    vec4 a = projectionMatrix * modelViewMatrix * vec4(aA, 1.0);
    vec4 b = projectionMatrix * modelViewMatrix * vec4(aB, 1.0);
    float g = clamp((uT - aStart) / 0.45, 0.0, 1.0); g = 1.0 - pow(1.0 - g, 3.0);
    b = mix(a, b, g);
    vSide = aCorner.y; vColor = aColor;
    vA = step(0.001, g) * mix(1.0, mix(0.08, 1.35, aTop), uFocus) * uLines;
    if (a.w < 0.2 || b.w < 0.2 || vA <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec2 d = (b.xy / b.w - a.xy / a.w) * uRes;
    d = length(d) > 0.001 ? normalize(d) : vec2(1.0, 0.0);
    vec4 c = mix(a, b, aCorner.x);
    c.xy += vec2(-d.y, d.x) * aCorner.y * uWidth / uRes * 2.0 * c.w;
    gl_Position = c;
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
  private u = { uT: { value: 0 }, uFocus: { value: 0 }, uGlobe: { value: 0 }, uEarth: { value: new THREE.Matrix3() }, uCrowd: { value: 1 }, uBack: { value: 0 }, uLines: { value: 1 }, uBloom: { value: 1 }, uNear: { value: 0 }, uGulp: { value: new THREE.Vector3() } };
  private gu = { uAlpha: { value: 0 }, uReach: { value: 0 }, uMorph: { value: 1 } };
  private tour: Tour;
  private tilt: number; // 고향들이 화면 가운데로 오게 지구본을 기울이는 각
  private skyTime = { value: 0 }; private sheer: number[] = [];
  private sky: ReturnType<typeof makeSky>;
  private starTop!: THREE.BufferAttribute; private lineTop!: THREE.BufferAttribute; // 1 = 밝힐 별·선
  private globe = new THREE.Group();
  private earth: THREE.ShaderMaterial; private air: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private map: MapTexture;
  private lit = 0;
  private dust: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private halo: THREE.Sprite; private ring: THREE.Sprite;
  private galaxy: THREE.Group;
  private trails: THREE.Points[] = []; // 내려앉는 별의 꼬리
  private falls: number[]; // 별마다 하늘을 떠나는 시각. 고향을 모르면 NaN
  private shapes: Shapes;
  readonly cast: Card[]; // 크게 보여 줄 술, 보여 줄 차례대로
  readonly orbs: Orb[]; // 내 취향을 이루는 향과 맛, 센 것부터
  private size: number; // 지평선으로 내려가기 직전에 보이는 지구의 반지름(px)
  private spot: Set<number> | null = null; // 지금 밝혀 둔 별
  private heart: number[]; private span: [number, number]; // 마지막 장면에서 카메라가 도는 곳 — 내 별들의 한가운데와, 거기서 물러나기 시작하는 거리·다 물러난 거리
  private seen = new Map<number, Float32Array>();
  private pose = new THREE.Matrix4(); private turn = new THREE.Matrix4();

  // radar: 맛의 여섯 축. 기록이 적어 알 수 없으면 null · deck: 술 카드
  constructor(gl: ExpoWebGLRenderingContext, stars: Star[], time: Timeline, radar: number[] | null, deck: Deck) {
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
    this.sky = makeSky(dot, W / 402, this.skyTime); // 402pt 화면에서 보는 별 크기
    this.sky.objects.forEach((o) => {
      o.rotation.y = SKY_TURN;
      const tint = o.geometry.attributes.tint as THREE.BufferAttribute | undefined; // 성운 — 글자와 별이 먼저 보이게 앱보다 옅게
      for (let i = 0; tint && i < tint.count; i++) tint.setW(i, tint.getW(i) * 0.42);
    });
    this.scene.add(...this.sky.objects);

    this.births = birthTimes(stars.length, time);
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
    this.orbs = time.taste < time.end ? orbsOf(radar) : [];

    this.addStars(dot, glow);
    this.addLines();
    this.cast = deck.cards.slice(0, deck.main);
    this.shapes = new Shapes(deck, time);
    this.front.add(this.shapes.group);
    this.size = FAR / Math.sqrt(time.camera(time.dive).r ** 2 - GLOBE_R ** 2);

    // 지구본
    this.map = new MapTexture(this.mapStats(0));
    this.earth = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: this.map.tex }, uFade: { value: 0 }, uReveal: { value: 0 }, uFrom: { value: new THREE.Vector3().fromArray(begin).normalize() },
      },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vP; void main() { vUv = uv; vP = normalize(position); vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform sampler2D map; uniform float uFade, uReveal; uniform vec3 uFrom; varying vec2 vUv; varying vec3 vN; varying vec3 vV; varying vec3 vP;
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
          gl_FragColor = vec4(c, uFade * smoothstep(0.0, 0.13, f));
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

    this.galaxy = this.makeGalaxy(dot, glow);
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
    const set = (name: string, size: number, pick: (s: Star, i: number) => number[]) => {
      const a = new THREE.BufferAttribute(new Float32Array(this.stars.flatMap(pick)), size);
      g.setAttribute(name, a);
      return a;
    };
    set('position', 3, (s) => s.sky);
    set('aGlobe', 3, (s) => s.globe ?? s.sky);
    set('aColor', 3, (s) => new THREE.Color(CAT_INK[s.cat]).toArray());
    set('aHome', 1, (s) => [s.globe ? 1 : 0]);
    set('aBorn', 1, (_, i) => [this.births[i]]);
    set('aFall', 1, (s, i) => [s.globe ? this.falls[i] : 0]);
    set('aLand', 1, (s, i) => [s.globe ? this.tour.lands[i] : 1]);
    set('aOrb', 4, (s, i) => { // 그 별에서 가장 두드러지는 향의 행성에서 떠난다
      const k = this.orbs.findIndex((o) => s.taste && s.taste[o.axis] >= Math.max(...s.taste)), turn = i * 2.4, late = (i * 0.618) % 1;
      if (k < 0) return [0, 0, late, 0];
      const [x, y] = orbAt(this.orbs[k], k, this.time.finale, this.time), r = this.orbs[k].r * 0.75 * Math.sqrt((i * 0.377) % 1);
      return [((x + r * Math.cos(turn)) / W) * 2 - 1, 1 - ((y + r * Math.sin(turn)) / H) * 2, late, 1];
    });
    this.starTop = set('aTop', 1, () => [0]);
    const make = (map: THREE.Texture, size: number, flash: number, core: boolean, home: number, dim: number, lag = 0, swell = 1, most = 1) => { // swell·most: 마지막 장면에서 앱의 별처럼 키우는 정도와, 가까워도 넘지 않는 크기(px)
      const m = new THREE.ShaderMaterial({
        uniforms: {
          ...this.u, map: { value: map }, uSize: { value: size }, uScale: { value: H / 2 }, uFlash: { value: flash }, uHome: { value: home }, uDim: { value: dim }, uLag: { value: lag }, uSwell: { value: swell }, uMost: { value: most },
        },
        vertexShader: STAR_VERT,
        fragmentShader: core
          ? 'uniform sampler2D map; uniform float uNear; varying vec3 vColor; varying float vA; void main() { float a = texture2D(map, gl_PointCoord).a; if (a < 0.02) discard; gl_FragColor = vec4(mix(vColor, vec3(1.0), 0.25 + 0.3 * uNear), a * min(vA, 1.0)); \n#include <colorspace_fragment>\n }'
          : 'uniform sampler2D map; varying vec3 vColor; varying float vA; void main() { float a = texture2D(map, gl_PointCoord).a; gl_FragColor = vec4(vColor, a * 0.85 * vA); \n#include <colorspace_fragment>\n }',
        transparent: true, depthWrite: false, blending: core ? THREE.NormalBlending : THREE.AdditiveBlending,
      });
      const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = core ? 5 : 4;
      this.scene.add(p);
      return p;
    };
    if (this.time.plan.globe) for (let k = 1; k <= 16; k++) this.trails.push(make(glow, 0.55, 0.4, false, 0.34, 0.4, k * 0.014));
    const few = this.stars.length <= FEW ? 1.5 : 1; // 별이 몇 개뿐이면 더 크게
    make(glow, 1.7, 1.2, false, 0.3, 0.4, 0, 2.3 * few, 230 * few); make(dot, 0.3, 0.5, true, 0.42, 1, 0, 1.5 * few, 28 * few);
  }

  private addLines() {
    const a: number[] = [], b: number[] = [], corner: number[] = [], color: number[] = [], start: number[] = [], index: number[] = [];
    for (const cat of new Set(this.stars.map((s) => s.cat))) {
      const group = this.stars.map((s, i) => ({ s, i })).filter((x) => x.s.cat === cat);
      const id = new Map(group.map(({ s, i }) => [new Float32Array(s.sky).join(), i]));
      const segs = constellationSegments(group.map((x) => x.s.sky)); // 앱 별자리와 같은 연결
      const ink = new THREE.Color(CAT_INK[cat]).toArray();
      for (let e = 0; e < segs.length; e += 6) {
        const p = Array.from(segs.slice(e, e + 3)), q = Array.from(segs.slice(e + 3, e + 6));
        const ip = id.get(p.join())!, iq = id.get(q.join())!, tp = this.births[ip], tq = this.births[iq];
        const [from, to] = tp <= tq ? [p, q] : [q, p]; // 먼저 태어난 별에서 뻗어 나간다
        const t0 = Math.max(tp, tq) + 0.12;
        this.edges.push({ a: ip, b: iq, t: t0 });
        // 선 하나를 여러 칸으로 나눈다 — 화면 가장자리에 걸친 큰 삼각형을 iOS EXGL 이 빠뜨리는 문제를 피한다
        const base = a.length / 3;
        for (let k = 0; k <= STEPS; k++) for (const side of [-1, 1]) {
          a.push(...from); b.push(...to); corner.push(k / STEPS, side); color.push(...ink); start.push(t0);
        }
        for (let k = 0; k < STEPS; k++) { const o = base + k * 2; index.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
      }
    }
    const g = new THREE.BufferGeometry();
    const set = (name: string, v: number[], size: number) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(v), size));
    set('position', a, 3); set('aA', a, 3); set('aB', b, 3); set('aCorner', corner, 2); set('aColor', color, 3); set('aStart', start, 1);
    this.lineTop = new THREE.BufferAttribute(new Float32Array(start.length), 1);
    g.setAttribute('aTop', this.lineTop);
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

  // 밝힐 별을 정한다(uFocus 가 0보다 클 때 나머지는 어두워진다)
  private spotlight(on: (i: number) => boolean) {
    const s = this.starTop, l = this.lineTop, per = (STEPS + 1) * 2;
    for (let i = 0; i < s.count; i++) s.setX(i, on(i) ? 1 : 0);
    this.edges.forEach((e, k) => { const v = on(e.a) && on(e.b) ? 1 : 0; for (let j = 0; j < per; j++) l.setX(k * per + j, v); });
    s.needsUpdate = l.needsUpdate = true;
  }

  // 별자리를 감싸는 나선 은하 — 별 먼지와 옅은 구름. 색 비율은 내 주종 비율과 같다.
  private makeGalaxy(dot: THREE.Texture, glow: THREE.Texture) {
    let seed = 91; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const g3 = () => (rnd() + rnd() + rnd() + rnd() - 2) / 2;
    const pickCat = (u: number) => { let acc = 0; for (const { cat, count } of this.cats) { acc += count / this.stars.length; if (u <= acc) return cat; } return this.cats[0].cat; };
    const white = new THREE.Color(0xdfe6ff), c = new THREE.Color(), R = 11.5;
    const group = new THREE.Group();
    const layer = (N: number, map: THREE.Texture, cloud: boolean) => {
      const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N), from = new Float32Array(N * 4);
      for (let i = 0; i < N; i++) {
        const r = 0.6 + R * rnd() ** (cloud ? 0.9 : 0.72), arm = Math.floor(rnd() * 2);
        const a = arm * Math.PI + Math.log(r / 0.9 + 1) * 2.3 + g3() * (cloud ? 0.55 : 0.85) * (1.25 - 0.6 * r / R);
        pos.set([Math.cos(a) * r, g3() * (0.3 + 1.2 * Math.exp(-r / 2.4)), Math.sin(a) * r], i * 3);
        c.set(CAT_INK[pickCat(rnd())]).lerp(white, cloud ? 0.05 : 0.3 + rnd() * 0.45);
        const k = (cloud ? 0.5 : 0.35 + rnd() * 0.65) * (1 - 0.55 * r / R);
        col.set([c.r * k, c.g * k, c.b * k], i * 3);
        size[i] = cloud ? 2.4 + rnd() * 2.2 : (rnd() < 0.05 ? 5.2 : 2.2 + rnd() * 1.8);
        const y = rnd() * 2 - 1, q = Math.sqrt(1 - y * y) * GLOBE_R; // 나선 팔의 모양을 지킨 채 감겨 들어가도록 같은 방향의 지구 표면으로 보낸다
        from.set([Math.cos(a) * q, y * GLOBE_R, Math.sin(a) * q, Math.min(1, Math.max(0, 1 - r / R + (rnd() - 0.5) * 0.25))], i * 4);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
      g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
      g.setAttribute('aFrom', new THREE.BufferAttribute(from, 4)); // 지구 표면의 한 점과 움직이는 차례(안쪽부터)
      const m = new THREE.ShaderMaterial({
        uniforms: { map: { value: map }, uAlpha: this.gu.uAlpha, uReach: this.gu.uReach, uMorph: this.gu.uMorph, uGain: { value: cloud ? 0.12 : 1 }, uH: { value: H / 2 } },
        vertexShader: `attribute vec3 aColor; attribute float aSize; attribute vec4 aFrom; uniform float uReach, uMorph, uH; varying vec3 vColor; varying float vA;
          void main() { vColor = aColor; float r = length(position.xz); vA = 1.0 - smoothstep(uReach - 3.0, uReach, r);
            float k = clamp(uMorph * 1.6 - (1.0 - aFrom.w) * 0.6, 0.0, 1.0);
            vec3 p = mix(aFrom.xyz, position, k * k * (3.0 - 2.0 * k)); float w = (1.0 - k) * (1.0 - k) * 3.4; // 가까워질수록 빨리 돌며 감겨 든다
            p.xz = mat2(cos(w), sin(w), -sin(w), cos(w)) * p.xz;
            vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
            gl_PointSize = ${cloud ? 'aSize * uH / -mv.z' : 'aSize'}; if (vA <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); }`,
        fragmentShader: 'uniform sampler2D map; uniform float uAlpha, uGain; varying vec3 vColor; varying float vA; void main() { gl_FragColor = vec4(vColor, texture2D(map, gl_PointCoord).a * uAlpha * uGain * vA); \n#include <colorspace_fragment>\n }',
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = -3;
      group.add(p);
    };
    layer(130, glow, true);
    layer(20000, dot, false);
    const tilt = new THREE.Group(); tilt.add(group); tilt.rotation.set(0.75, 0, -0.5);
    this.scene.add(tilt);
    return group;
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
  private aim(t: number, map = false) {
    const T = this.time, last = !map && t >= T.count, c = map ? MAP : last ? this.orbit(t) : T.camera(t);
    if (!map && T.plan.globe && t > T.dive && t < T.count) { // 지평선이 될 때까지 지구로 내려간다 — 겹쳐 그리는 도형과 같은 자리, 같은 크기로
      const h = horizon(t, T, this.size);
      c.r = Math.hypot(FAR / h.r, GLOBE_R); c.shift = H / 2 - h.top - h.r;
    }
    const sp = Math.sin(c.ph), at = last ? this.heart : this.stars[0].sky.map((v) => v * c.first);
    const birth = birthFrame(this.spark(t)), dist = c.r * (1 - 0.1 * birth.zoom);
    this.cam.position.set(at[0] + dist * sp * Math.sin(c.th), at[1] + dist * Math.cos(c.ph), at[2] + dist * sp * Math.cos(c.th));
    this.cam.lookAt(at[0], at[1], at[2]);
    this.cam.setViewOffset(W, H, 0, c.shift, W, H);
    this.cam.updateMatrixWorld();
    return { at, r: c.r, birth, th: c.th };
  }

  // 첫 별 탄생 연출의 진행도 — 제목이 떠 있는 동안 먼지가 모여들고 born 에 불이 붙는다
  private spark(t: number) { return seg(t, this.time.born - 1.55, this.time.born + 1.15); }

  // 별들의 화면 좌표(px). [x0, y0, x1, y1, …] — 이름표를 다는 동안에는 별이 하늘의 제자리에 있다. 카메라 뒤에 있는 별은 화면 밖 값을 준다.
  screens(t: number): Float32Array {
    const had = this.seen.get(t);
    if (had) return had;
    this.aim(t);
    const v = new THREE.Vector3(), xy = new Float32Array(this.stars.length * 2);
    this.stars.forEach((s, i) => {
      v.fromArray(s.sky).applyMatrix4(this.cam.matrixWorldInverse);
      if (v.z > -0.1) { xy.set([-1e4, -1e4], i * 2); return; }
      v.applyMatrix4(this.cam.projectionMatrix);
      xy.set([(v.x * 0.5 + 0.5) * W, (0.5 - v.y * 0.5) * H], i * 2);
    });
    if (this.seen.size > 240) this.seen.clear();
    this.seen.set(t, xy);
    return xy;
  }

  // 마지막 장면의 하늘 — 내 별과 글자만 또렷하게 남도록 은하수 띠(1)와 성운(3)을 끈다. shine: 잔별의 밝기, 0이면 원래 하늘
  private calm(shine: number) {
    this.sky.objects.forEach((o, i) => { const m = o.material as THREE.PointsMaterial; if (i === 1 || i === 3) o.visible = !shine; else { this.sheer[i] ??= m.opacity; m.opacity = this.sheer[i] * (shine || 1); } });
  }

  // 시각 t 에 화면을 덮는 도형
  look(t: number) { return lookAt(t, this.time, this.cats, this.cast.map((c) => c.cat), this.orbs, this.size); }

  // map: 별 지도 — 별자리와 은하만 그린다. only: 이 별들만 밝힌다(별 지도를 여러 장으로 나눌 때)
  render(t: number, map: { only: Set<number> | null } | null = null) {
    const T = this.time, u = this.u, land = T.plan.globe, back = !!map || t >= T.count, only = map?.only ?? null; // back: 지평선에 닿은 뒤 — 별은 모두 하늘의 제자리에 있다
    const look = map ? null : this.look(t), card = this.cast.length && T.bands > T.end && t > T.finale - 0.1 ? this.cast[this.cast.length - 1].star * 2 : -1;
    const home = card < 0 || map ? null : [...this.screens(t).subarray(card, card + 2)], { at, r, birth, th } = this.aim(t, !!map);
    if (only && only !== this.spot) { this.spot = only; this.spotlight((i) => only.has(i)); }
    u.uT.value = t;
    u.uFocus.value = only ? 1 : 0;
    const globe = !land || back ? 0 : smooth(seg(t, T.fall + 0.6, T.globe - 0.05));
    u.uGlobe.value = !land || back ? 0 : smooth(seg(t, T.fall, T.globe - 0.2));
    u.uBack.value = back ? 1 : 0;
    u.uBloom.value = back && !map ? seg(t, T.finale + 0.05, T.finale + 1.15) : 1;
    u.uNear.value = back && !map ? 1 : 0;
    const [x, y] = logoAt(t, T).mouth;
    u.uGulp.value.set((x / W) * 2 - 1, 1 - (y / H) * 2, map ? 0 : seg(t, T.outro + 0.15, T.outro + 0.92));
    const fade = Math.min(T.fall, T.dive);
    u.uLines.value = map ? 1 : back ? smooth(seg(t, T.finale + 0.85, T.finale + 1.5)) * (1 - seg(t, T.outro, T.outro + 0.4)) : 1 - smooth(seg(t, fade, fade + 0.5));

    this.skyTime.value = t;
    for (const o of this.sky.objects) { o.position.set(at[0], at[1], at[2]); o.scale.setScalar(Math.max(1, r / 18)); }
    this.calm(back && !map ? 1 - 0.5 * seg(t, T.outro + 0.3, T.outro + 0.9) : 0);

    // 첫 별
    const b = this.spark(t);
    for (const o of [this.dust, this.halo, this.ring]) { o.position.fromArray(this.stars[0].sky); o.visible = b > 0 && b < 1; }
    if (this.dust.visible) {
      const pos = this.dust.geometry.attributes.position;
      moveDust(pos.array as Float32Array, birth.radius, b); pos.needsUpdate = true;
      this.dust.material.opacity = birth.opacity;
      this.halo.scale.setScalar(0.6 + 2.6 * birth.glow); this.halo.material.opacity = birth.glow;
      this.ring.scale.setScalar(0.2 + 4.4 * (1 - (1 - birth.ring) ** 2)); this.ring.material.opacity = birth.ring > 0 ? 0.8 * birth.opacity : 0;
    }

    // 은하 먼지는 기록이 늘어나는 만큼 바깥으로 번진다. 기록이 아주 많으면 별을 줄여 빛이 하얗게 뭉치지 않게 한다.
    const grown = smooth(seg(t, T.grow, T.grown + 0.2));
    u.uCrowd.value = 1 - grown * (1 - Math.min(1, (45 / this.stars.length) ** 0.45));
    this.gu.uMorph.value = !land || back ? 1 : 1 - seg(t, T.fall, T.globe + 0.1); // 지구로 모인다
    this.gu.uReach.value = back ? 99 : 1 + 14 * grown + (land && t > T.fall ? 60 : 0);
    this.gu.uAlpha.value = 0.95 * (back ? Number(!!map) : grown * (land ? 1 - smooth(seg(t, T.globe - 0.5, T.globe + 0.6)) : 1));
    this.galaxy.rotation.y = map ? 1.17 : t * 0.06;
    this.galaxy.visible = this.gu.uAlpha.value > 0.001; // 투명한 구름도 화면 가득 칠하면 느리다
    for (const p of this.trails) p.visible = t > T.fall && t < T.dive;

    // 지구본
    this.globe.visible = this.air.visible = globe > 0.001;
    const pose = this.aimEarth(t, th);
    u.uEarth.value.setFromMatrix4(pose); // 지구가 보이기 전에 떠나는 별도 고향 쪽으로 간다
    if (this.globe.visible) {
      this.globe.quaternion.setFromRotationMatrix(pose);
      const e = this.earth.uniforms, lift = smooth(seg(t, T.globe, T.globe + 1.4));
      e.uFade.value = globe;
      e.uReveal.value = 6 * seg(t, T.globe, T.globe + 2.6) ** 1.15;
      this.earth.depthWrite = globe > 0.5; // 모여드는 동안에는 뒤에 있는 별을 가리지 않는다
      this.air.material.opacity = globe * (0.22 + 0.78 * lift) * (1 - seg(t, T.dive, T.dive + 0.5));
      this.air.quaternion.copy(this.cam.quaternion); // 늘 카메라를 마주 본다
      const known = this.homes.filter((c) => c.t <= t).length;
      if (known !== this.lit) { this.lit = known; this.map.paint(this.mapStats(known)); }
    }
    this.shapes.show(look, t, T, home);
    this.ren.setRenderTarget(this.target);
    this.ren.autoClear = true;
    if (look && look.veil >= 1) this.ren.clear(); else this.ren.render(this.scene, this.cam); // 다 덮였으면 뒤는 그리지 않는다
    this.ren.autoClear = false;
    if (!map && this.shapes.group.visible) this.ren.render(this.front, this.cam);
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
