// UniverseEngine — universe-3d.js(three.js 웹컴포넌트)를 expo-gl/expo-three로 이식한 코어.
// 향미 우주(밤하늘 큐브) ↔ 국가 원산지 지구본, UI와 같은 시점에 장면 전환.
import { constellationSegments } from './constellation';
import { birthDuration, birthFrame, moveDust } from './starBirth';
import * as THREE from 'three';
import { createRenderer } from './createRenderer';
import { Platform } from 'react-native';
import { coast, sampleVelocity } from './globeMotion';
import { ExpoWebGLRenderingContext } from 'expo-gl';
import { feature as topoFeature } from 'topojson-client';
import { C, CAT_INK } from '../theme/tokens';
import { BU } from '../data/bottles';
import { bus, CountryInfo } from '../lib/events';
import { countryEn, DogamBottle } from '../data/dogam';
import { atlasIndex, atlasTotal, countryPins } from '../data/atlas';
import { dotTexture, glowTexture, ringTexture, MapTexture, Feature, Ring } from './textures';
// world-atlas countries-50m (오프라인 번들)
// eslint-disable-next-line @typescript-eslint/no-var-requires
const WORLD = require('../../assets/countries-50m.json');
// 원산지 지역 → 좌표 가제티어 (scripts/geocode-regions.js 생성). "<iso>|<region>" → [lat, lon].
// eslint-disable-next-line @typescript-eslint/no-var-requires
const _REG = require('../../assets/dogam/regions.json');
const REGIONS = ((_REG && _REG.default) || _REG) as Record<string, [number, number]>;

const NEON: Record<string, string> = CAT_INK;
const GINK: Record<string, string> = CAT_INK;
const UNK_INK = C.unkInk;
const Z_AXIS = new THREE.Vector3(0, 0, 1);

export interface LabelOut { id: string; text: string; x: number; y: number }
export interface EngineCallbacks {
  onPresented: (mode: 'space' | 'globe' | null) => void;
  onBirthEnd: () => void;
  onLabels: (labels: LabelOut[], darkInk: boolean) => void;
}

// 렌더 포인트 — 별자리(시음 레코드) / 지구본(데이터셋 국가 바틀) 공통 경량 표현
interface PointB { id: string; cat: string; cl: string; pos: number[]; lbl: boolean; ko: string }

interface PointGroup {
  core: THREE.Points; glow: THREE.Points; geo: THREE.BufferGeometry;
  bs: PointB[]; on: boolean; unk: boolean;
  base: THREE.Color; neon: THREE.Color; sz: number;
}

type Bottle = (typeof BU.list)[number];

export class UniverseEngine {
  private cb: EngineCallbacks;
  private gl!: ExpoWebGLRenderingContext;
  private ren!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private cam!: THREE.PerspectiveCamera;
  private ptW = 1; private ptH = 1;
  private ready = false;
  private raf: number | null = null;

  // 카메라 구면 좌표 + 트윈 목표
  private _sph = { r: 13.2, th: 0.7, ph: 1.15 };
  private _goal = { r: 13.2, th: 0.7, ph: 1.15 };
  private _tgt: [number, number, number] = [0, 0, 0];
  private _tgtGoal: [number, number, number] = [0, 0, 0];
  private _idleAt = 0;
  private mode: 'space' | 'globe';
  private pendingPresentation = true;
  private presentationTicks = 0;
  private lastFrame = 0;
  private _auto = true;
  private _focusId = '';
  private _catsAttr = '';
  private _hiddenSet = new Set<string>();
  private _onlySet: Set<string> | null = null;
  private _neon = NEON;
  private _visible = false; // 우주 화면 표시 여부 (렌더 게이팅)
  private _showCatLines = false;

  // 씬 객체
  // 모드 전환마다 셰이더를 폐기하고 다시 컴파일하지 않도록 주종별 재질을 재사용한다.
  private pointMaterials = new Map<string, { core: THREE.PointsMaterial; glow: THREE.PointsMaterial }>();
  // 지구본 배경(잔별·은하수·성운)의 반짝임 셰이더가 공유하는 시간 — 프레임마다 값 하나만 바꾼다.
  private _time = { value: 0 };
  private _nebula?: THREE.Mesh;
  private _starfield: THREE.Points[] = [];
  private _points: Record<string, PointGroup> = {};

  private _byId: Record<string, Bottle> = {};
  private _globe!: THREE.Group;
  private _globeMesh!: THREE.Mesh;
  private _outline!: THREE.Mesh;
  private _backing!: THREE.Mesh;
  private _GR = 2.2;
  private _map?: MapTexture;
  private warmup?: number;
  private _spark!: THREE.Points;
  private _sparkMat!: THREE.PointsMaterial;
  private _marker!: THREE.Sprite;
  private _dotTex!: THREE.Texture;
  private _glowTex!: THREE.Texture;
  private _ringTex!: THREE.Texture;
  private _lines: THREE.Line[] = [];
  private _catLines: THREE.LineSegments[] = [];
  private _ctryLines: THREE.Line[] = [];
  private birth: {
    lastFrame: number | null; elapsed: number; duration: number; dust: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
    halo: THREE.Sprite; ring: THREE.Sprite;
  } | null = null;
  private _fx: { s: THREE.Sprite; t0: number; dur: number }[] = [];
  private _ray!: THREE.Raycaster;

  // 국가
  private _features: Feature[] | null = null;
  private _featById: Record<string, Feature> = {};
  private _country: Feature | null = null;
  private _countryBottles: DogamBottle[] = []; // 선택 국가의 데이터셋 바틀(핀용, 상한 적용)
  private static PIN_CAP = 600; // 앱 데이터(오프라인 대비)로 그릴 때 국가당 핀 상한
  private static PIN_SERVER = 50; // 앱 데이터에 없는 나라만 서버 첫 페이지(이름순 50개)

  // 라벨
  private _labels: { b: PointB; v: THREE.Vector3 }[] = [];
  private _labelKey = '';
  private _labelTick = 0;

  // 입력
  private _pts = new Map<number, [number, number]>();
  private _moved = 0;
  private dragTime = 0;
  private spin = 0;
  private frameQueued = false;
  private _pinch: number | null = null;
  private _cent: [number, number] | null = null;

  // 버스 해제
  private _off: (() => void)[] = [];
  private _renderErrLogged = false;

  constructor(cb: EngineCallbacks, initial: { mode: 'space' | 'globe'; focusId: string; cats: string; hiddenIds: string; onlyIds: string; autoRotate: boolean; showCatLines?: boolean }) {
    this.cb = cb;
    this.mode = initial.mode;
    this._focusId = initial.focusId;
    this._catsAttr = initial.cats;
    this._hiddenSet = this.parseCsv(initial.hiddenIds);
    this._onlySet = this.parseOnly(initial.onlyIds);
    this._auto = initial.autoRotate;
    this._showCatLines = initial.showCatLines ?? false;
  }

  // ── 초기화 ──────────────────────────────────────────
  init(gl: ExpoWebGLRenderingContext, ptW: number, ptH: number) {
    console.log('[BU] init start, ptW=', ptW, 'ptH=', ptH, 'bufW=', gl.drawingBufferWidth, 'bufH=', gl.drawingBufferHeight);
    this.gl = gl; this.ptW = ptW; this.ptH = ptH;

    const T = THREE;
    const scene = (this.scene = new T.Scene());
    scene.fog = new T.Fog(C.space, 11, 32);
    this.cam = new T.PerspectiveCamera(50, Math.max(ptW, 1) / Math.max(ptH, 1), 0.1, 100);

    const ren = this.ren = createRenderer(gl);
    ren.setClearColor(0, 0);

    this._dotTex = dotTexture();
    this._glowTex = glowTexture();
    this._ringTex = ringTexture();

    this._sph.r = this._goal.r = this.mode === 'space' ? 13.2 : 11.7;

    // 중앙 코어 구 — 국가 단위 지구본
    const globe = new T.Group();
    const GR = this._GR;
    // 대기의 푸른 가장자리는 구의 정점에서 계산해 별도 렌더 패스를 피한다.
    const earth = new T.MeshBasicMaterial();
    earth.onBeforeCompile = shader => {
      shader.vertexShader = 'varying float rimLight;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float edge = 1.0 - clamp(normalize(normalMatrix * normal).z, 0.0, 1.0);
        rimLight = edge * edge * edge;`);
      shader.fragmentShader = 'varying float rimLight;\n' + shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `outgoingLight += vec3(0.12, 0.22, 0.43) * rimLight;
        #include <opaque_fragment>`);
    };
    this._globeMesh = new T.Mesh(new T.SphereGeometry(GR, 80, 56), earth);
    globe.add(this._globeMesh);
    // iOS EXGL은 확대 시 화면 가장자리에 걸친 큰 삼각형을 통째로 빠뜨리곤 한다(뒤의 대기 구가 조각처럼 비침).
    // 같은 지도를 입힌 구를 살짝 안쪽에, 삼각형 경계가 겹치지 않게 다른 분할로 한 겹 더 두어 빈틈을 메운다.
    // 지구본 전체가 화면에 들어올 때는 필요 없어서, 확대했을 때만 켠다(updateOutline).
    this._backing = new T.Mesh(new T.SphereGeometry(GR * 0.996, 101, 75), earth);
    this._backing.renderOrder = 1;
    this._backing.visible = false;
    globe.add(this._backing);
    // 지구 뒤를 바다색으로 막아, 그래도 빠진 삼각형이 있으면 밝은 조각 대신 어두운 바다처럼 보이게 한다.
    globe.add(new T.Mesh(new T.SphereGeometry(GR * 1.009, 48, 32), new T.MeshBasicMaterial({ color: C.sea, side: T.BackSide })));
    // 지구본의 하늘색 외곽선 — 카메라를 향한 얇은 고리를 매 프레임 실루엣 위치에 맞춘다(updateOutline).
    this._outline = new T.Mesh(new T.RingGeometry(1, 1.009, 160), new T.MeshBasicMaterial({ color: 0x8197bc, side: T.DoubleSide }));
    globe.add(this._outline);
    const gratMat = new T.LineBasicMaterial({ color: 0xb6c7ec, transparent: true, opacity: 0.18 });
    const eqMat = new T.LineBasicMaterial({ color: 0xabbddf, transparent: true, opacity: 0.36 });
    // 위경선을 한 버퍼에 모으고 적도만 별도 색으로 그린다.
    const grid: THREE.Vector3[] = [];
    const equator: THREE.Vector3[] = [];
    const circle = (points: THREE.Vector3[], fn: (a: number) => THREE.Vector3) => {
      let prev = fn(0);
      for (let i = 1; i <= 96; i++) {
        const next = fn(i * Math.PI / 48);
        points.push(prev, next);
        prev = next;
      }
    };
    const radius = GR * 1.001;
    for (let la = -60; la <= 60; la += 30) {
      const ph = la * Math.PI / 180, y = radius * Math.sin(ph), rc = radius * Math.cos(ph);
      circle(la === 0 ? equator : grid, a => new T.Vector3(rc * Math.cos(a), y, rc * Math.sin(a)));
    }
    for (let lo = 0; lo < 180; lo += 30) {
      const lr = lo * Math.PI / 180;
      circle(grid, a => new T.Vector3(radius * Math.sin(a) * Math.cos(lr), radius * Math.cos(a), radius * Math.sin(a) * Math.sin(lr)));
    }
    globe.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(grid), gratMat));
    globe.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(equator), eqMat));
    scene.add(globe); this._globe = globe;

    // 우주 먼지 300개
    const SN = 300;
    const sPos = new Float32Array(SN * 3), sBase = new Float32Array(SN * 3), sPh = new Float32Array(SN);
    for (let si = 0; si < SN; si++) {
      for (let ax = 0; ax < 3; ax++) sBase[si * 3 + ax] = sPos[si * 3 + ax] = (this.rand(si, ax) - 0.5) * 9.2;
      sPh[si] = this.rand(si, 3) * Math.PI * 2;
    }
    const sGeo = new T.BufferGeometry(); sGeo.setAttribute('position', new T.BufferAttribute(sPos, 3));
    this._sparkMat = new T.PointsMaterial({ map: this._glowTex, color: 0x8ecae6, size: 0.3, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, sizeAttenuation: true });
    this._spark = new T.Points(sGeo, this._sparkMat);
    this._spark.userData = { base: sBase, ph: sPh, n: SN };
    scene.add(this._spark);

    // 지구본 모드 배경 — 잔별·은하수 띠·성운. 별자리 모드에서는 숨기고 예전처럼 우주 먼지만 보인다.
    this.addStarfield(scene);

    // 선택 마커 (링 스프라이트)
    this._marker = new T.Sprite(new T.SpriteMaterial({ map: this._ringTex, color: C.text, transparent: true, opacity: 0.95, depthTest: false }));
    this._marker.visible = false; this._marker.renderOrder = 9;
    scene.add(this._marker);

    this._ray = new T.Raycaster();
    (this._ray.params.Points as { threshold: number }).threshold = 0.3;

    this.loadCountries();
    this.syncById();
    this.buildPoints();

    this.ready = true;
    // 첫 화면의 터치 처리와 경쟁하지 않도록 유휴 시간에 지도와 셰이더를 준비한다.
    if (typeof requestIdleCallback === 'function') {
      this.warmup = requestIdleCallback(() => {
        this.warmup = undefined;
        if (!this.ready || this._map) return;
        this.prepareMap();
        this.ren.compile(this._globe, this.cam, this.scene);
      });
    }
    this._env();
    this.applyFocus(false);

    // 버스 구독
    this._off.push(bus.on('bu-data-updated', () => {
      this.syncById();
      this.buildPoints();
      if (this._map) this._map.paint(this.mapStats());
      if (this._country) this.emitCountry(this._country);
    }));
    // 도감 국가 요약이 서버 값으로 바뀌면 색이 달라진 국가만 칠하고 선택 국가 정보를 갱신
    this._off.push(bus.on('bu-atlas-updated', () => {
      this._map?.paint(this.mapStats());
      if (this._country) this.emitCountry(this._country);
    }));
    this._off.push(bus.on('bu-pulse', ({ id }) => this.reveal(id)));
    this._off.push(bus.on('bu-country-clear', () => this.deselectCountry()));

    this._idleAt = this.now();
  }

  private loop = () => {
    if (!this._visible || !this.ready) return;
    this.raf = requestAnimationFrame(this.loop);
    // iOS는 GL 작업을 마친 뒤 다음 디스플레이 주기에 렌더버퍼를 표시한다.
    if (this.presentationTicks > 0) {
      if (--this.presentationTicks === 0) this.cb.onPresented(this.mode);
      return;
    }
    const now = this.now();
    const idle = !this._pts.size && !this.birth && !this._fx.length && now - this._idleAt > 800;
    if (!this.pendingPresentation && idle && now - this.lastFrame < 1000 / 30 - 1) return;
    try {
      // iOS EXGL은 제출과 표시가 비동기다. 오래된 회전 프레임을 쌓지 않는다.
      if (this.frameQueued) {
        this.gl.flushEXP?.();
        this.frameQueued = false;
      }
      this.frame(this.now());
    } catch (e) {
      if (!this._renderErrLogged) { this._renderErrLogged = true; console.error('[BU render]', e); }
    }
  };


  // 점 재질에 위치 기반 위상으로 크기·밝기 반짝임을 더한다. 계산은 GPU에서만 하고 CPU는 시간 값 하나만 넘긴다.
  private twinkle(mat: THREE.PointsMaterial, sizeAmp: number, alphaAmp: number, speed: number) {
    const time = this._time;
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

  private addStarfield(scene: THREE.Scene) {
    const T = THREE;
    let seed = 0x2f6b1d3;
    const rnd = () => { // mulberry32 — 매 실행 같은 하늘
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const gauss = () => (rnd() + rnd() + rnd() - 1.5) / 1.5; // -1..1 근사 정규분포
    const px = Math.max(1, (this.gl?.drawingBufferWidth || this.ptW) / Math.max(1, this.ptW));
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
      const m = new T.PointsMaterial({ map: this._dotTex, size: sizePt * px, sizeAttenuation: false, vertexColors: true,
        transparent: true, opacity, depthWrite: false, fog: false, blending: T.AdditiveBlending });
      if (tw) this.twinkle(m, tw[0], tw[1], tw[2]);
      const p = new T.Points(g, m); p.frustumCulled = false; p.renderOrder = -5;
      scene.add(p);
      this._starfield.push(p);
    };
    layer(1900, onSphere, 1.6, 0.85); // 잔별
    layer(2600, () => onBand(0.16), 1.3, 0.7); // 은하수 띠의 촘촘한 별 먼지
    layer(260, onSphere, 2.8, 1, [0.35, 0.55, 1.4]); // 반짝이는 밝은 별
    this.addNebula(scene, rnd, gauss, onBand, onSphere);
  }

  // 성운 안개 — 뷰 공간 빌보드 사각형을 한 번에 그린다. 큰 점 스프라이트와 달리 화면 가장자리에서 뚝 끊기지 않고,
  // 셰이더는 가우시안 하나뿐이라 가볍다. 겹침 면적을 줄이려 띠 위에 적당한 크기로만 둔다.
  // iOS EXGL은 화면 가장자리에 걸친 큰 삼각형을 통째로 빠뜨려, 회전 중 구름이 대각선으로 갈라지며 번쩍였다.
  // 그래서 사각형은 화면 축에 맞춰 두고 정점 셰이더에서 화면 안으로 잘라, 어떤 삼각형도 가장자리에 걸치지 않게 한다.
  // 구름의 기울기·늘림은 사각형 대신 uv(타원 좌표) 쪽에서 표현한다.
  private addNebula(scene: THREE.Scene, rnd: () => number, gauss: () => number, onBand: (s: number) => THREE.Vector3, onSphere: () => THREE.Vector3) {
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
      uniforms: { uTime: this._time },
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
    scene.add(mesh);
    this._nebula = mesh;
  }

  // 확대 여부에 따라 보강 구를 켜고, 외곽선 고리를 실루엣에 맞춘다.
  // 구를 거리 d에서 보면 실루엣은 중심에서 R²/d 만큼 카메라 쪽 평면 위, 반지름 R·√(1-(R/d)²)인 원이다.
  private updateOutline() {
    const R = this._GR, o = this._outline;
    const dir = this._globe.worldToLocal(this.cam.position.clone());
    const d = dir.length();
    this._backing.visible = d < 10;
    if (d <= R * 1.01) { o.visible = false; return; }
    dir.normalize();
    o.visible = true;
    o.position.copy(dir).multiplyScalar((R * R) / d);
    o.scale.setScalar(R * Math.sqrt(1 - (R / d) ** 2));
    o.quaternion.setFromUnitVectors(Z_AXIS, dir);
  }

  private now() { return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now(); }
  // 결정적 의사난수 (Math.random 대체 — 먼지 분포용)
  private rand(a: number, b: number) { return Math.abs(BU.hash('spark' + a, b)) * 2; }

  resize(ptW: number, ptH: number) {
    this.ptW = ptW; this.ptH = ptH;
    if (!this.ready) return;
    this.cam.aspect = ptW / ptH; this.cam.updateProjectionMatrix();
    this.ren.setSize(this.gl.drawingBufferWidth, this.gl.drawingBufferHeight, false);
  }

  dispose() {
    if (this.warmup !== undefined) cancelIdleCallback(this.warmup);
    this.setBirth(null);
    this.setVisible(false);
    this._country = null;
    this._off.forEach((f) => f()); this._off = [];
    for (const { core, glow } of this.pointMaterials.values()) { core.dispose(); glow.dispose(); }
    for (const p of this._starfield) { p.geometry.dispose(); (p.material as THREE.Material).dispose(); }
    this._starfield = [];
    if (this._nebula) { this._nebula.geometry.dispose(); (this._nebula.material as THREE.Material).dispose(); this._nebula = undefined; }
    this.pointMaterials.clear();
    this._map?.tex.dispose();
    this._glowTex?.dispose();
    this._ringTex?.dispose();
    this._dotTex?.dispose();
    this.ready = false;
  }

  // ── props 세터 (attributeChangedCallback 시맨틱) ─────────
  setMode(v: 'space' | 'globe') {
    if (v === this.mode) return;
    this.mode = v;
    this.cb.onPresented(null);
    this.pendingPresentation = true;
    this.presentationTicks = 0;
    if (!this.ready) return;
    // UI가 바뀐 첫 프레임부터 배경, 구체, 핀, 라벨을 같은 모드로 그린다.
    this.touchCancel();
    this.clearLines();
    for (const { s } of this._fx) { this.scene.remove(s); s.material.dispose(); }
    this._fx = [];
    if (this._country) {
      this._country = null;
      this._countryBottles = [];
      this.clearCtryBorder();
      this.emitCountry(null);
    }
    this._marker.visible = false;
    this._labelKey = '';
    this._labelTick = 0;
    this.cb.onLabels([], v === 'space');
    this._sph.r = this._goal.r = v === 'space' ? 13.2 : 11.7;
    this._tgt = [0, 0, 0];
    this._tgtGoal = [0, 0, 0];
    this._env();
    this.buildPoints();
    this._idleAt = this.now();
  }
  setFocus(id: string) { this._focusId = id || ''; if (this.ready) this.applyFocus(true); }
  setCats(v: string) { if (!this.ready) { this._catsAttr = v; return; } this._catsAttr = v; if (this.mode === 'globe') this.buildPoints(); else this.applyCats(); }
  setHidden(v: string) { this._hiddenSet = this.parseCsv(v); if (this.ready) { this.buildPoints(); if (this._country) this.emitCountry(this._country); } }
  setOnly(v: string) { this._onlySet = this.parseOnly(v); if (this.ready) { this.buildPoints(); this.applyFocus(false); } }
  setAutoRotate(v: boolean) { this._auto = v; if (!v) this.spin = 0; }
  // 우주 화면이 보일 때만 렌더 루프가 실제 렌더 수행. 방금 보이게 됐다면 즉시 한 프레임.
  setVisible(v: boolean) {
    if (v === this._visible) return;
    this._visible = v;
    if (v && this.ready) {
      this._idleAt = this.now();
      this.lastFrame = 0;
      this.loop();
    } else {
      if (this.raf !== null) cancelAnimationFrame(this.raf);
      this.raf = null;
      this.touchCancel();
      if (this.birth) this.birth.lastFrame = null;
    }
  }

  private parseCsv(v: string) { return new Set(v.split(',').map((s) => s.trim()).filter(Boolean)); }
  private parseOnly(v: string): Set<string> | null {
    if (v == null || v === '') return null;
    if (v === 'none') return new Set();
    return new Set(v.split(',').map((s) => s.trim()).filter(Boolean));
  }
  private catsOn(): Set<string> | null {
    if (this._catsAttr == null || this._catsAttr === '') return null;
    return new Set(this._catsAttr.split(','));
  }
  private minR() { return this.mode === 'globe' ? 3.2 : 4.8; }

  // ── 국가 지오메트리 ────────────────────────────────
  private loadCountries() {
    try {
      // 웹 Metro는 JSON을 { default } 로 감쌀 수 있음 — 양쪽 대응
      const topo = ((WORLD as { default?: unknown }).default || WORLD) as { objects: { countries: unknown } };
      const fc = topoFeature(topo as never, topo.objects.countries as never) as unknown as { features: RawFeature[] };
      const unwrap = (ring: number[][]): Ring => {
        const out: [number, number][] = [];
        let shift = 0; let prev: number | null = null;
        for (let i = 0; i < ring.length; i++) {
          const lon = ring[i][0];
          if (prev !== null) { const dd = lon + shift - prev; if (dd > 180) shift -= 360; else if (dd < -180) shift += 360; }
          const L = lon + shift; out.push([L, ring[i][1]]); prev = L;
        }
        let mean = 0; for (let m = 0; m < out.length; m++) mean += out[m][0]; mean /= out.length || 1;
        let k = 0; while (mean + k * 360 >= 180) k -= 1; while (mean + k * 360 < -180) k += 1;
        if (k) for (let n = 0; n < out.length; n++) out[n][0] += k * 360;
        return out;
      };
      this._features = fc.features.map((f, idx): Feature | null => {
        const geom = f.geometry;
        if (!geom) return null;
        const polys: Ring[][] = (geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates).map((poly: number[][][]) => poly.map(unwrap));
        // 최대 폴리곤(본토) 기준 중심·범위
        let best: Ring | null = null, bestA = -1;
        polys.forEach((rings) => {
          const r0 = rings[0]; let a = 0;
          for (let i = 0; i < r0.length; i++) { const p = r0[i], q = r0[(i + 1) % r0.length]; a += p[0] * q[1] - q[0] * p[1]; }
          a = Math.abs(a);
          if (a > bestA) { bestA = a; best = r0; }
        });
        let mnLo = 999, mxLo = -999, mnLa = 999, mxLa = -999;
        (best || [[0, 0]] as Ring).forEach((p) => {
          if (p[0] < mnLo) mnLo = p[0]; if (p[0] > mxLo) mxLo = p[0];
          if (p[1] < mnLa) mnLa = p[1]; if (p[1] > mxLa) mxLa = p[1];
        });
        let cLat = (mnLa + mxLa) / 2, cLon = (mnLo + mxLo) / 2;
        while (cLon >= 180) cLon -= 360; while (cLon < -180) cLon += 360;
        const ext = Math.max((mxLo - mnLo) * Math.cos((cLat * Math.PI) / 180), mxLa - mnLa, 4);
        return { i: idx, id: String(f.id), name: (f.properties && f.properties.name) || '', polys, cLat, cLon, fit: Math.min(7.2, Math.max(3.7, 2.9 + ext * 0.052)), bbox: [mnLo, mnLa, mxLo, mxLa] };
      }).filter((x): x is Feature => !!x);
      this._featById = {};
      this._features.forEach((f) => { this._featById[f.id] = f; });
    } catch (e) { console.warn('[BU loadCountries failed]', e); /* 실패 시 민무늬 지구본 유지 */ }
  }

  // point-in-polygon 국가 픽킹 (픽셀 판독 대체)
  private pickCountry(p: THREE.Vector3): Feature | null {
    if (!this._features) return null;
    const len = p.length() || 1;
    const lat = Math.asin(Math.max(-1, Math.min(1, p.y / len))) * 180 / Math.PI;
    const lon = Math.atan2(-p.z, p.x) * 180 / Math.PI;
    for (const f of this._features) {
      for (const rings of f.polys) {
        if (this.pip(rings, lon, lat) || this.pip(rings, lon - 360, lat) || this.pip(rings, lon + 360, lat)) return f;
      }
    }
    return null;
  }
  private pip(rings: Ring[], lon: number, lat: number): boolean {
    let inside = false;
    for (const r of rings) {
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const xi = r[i][0], yi = r[i][1], xj = r[j][0], yj = r[j][1];
        if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
      }
    }
    return inside;
  }

  private emitCountry(f: Feature | null) {
    let d: CountryInfo | null = null;
    if (f) {
      const idxTotal = atlasTotal(f.id);
      const drunk = BU.drunkByCountry()[f.id] || 0;
      // 표시명은 영어 표준 — countryEn 맵 우선, 미등재 국가는 world-atlas 영문명
      const en = countryEn(f.id);
      const ko = (en !== f.id ? en : '') || f.name || f.id;
      d = { id: f.id, name: f.name, ko, total: idxTotal || drunk, drunk };
    }
    bus.emit('bu-country', d);
  }

  // 선택 국가의 바틀 지연 로드 → 핀 재구성. 앱 데이터 앞부분(PIN_CAP개), 앱 데이터에 없는 나라만 서버 첫 페이지(PIN_SERVER개).
  private loadCtry(iso: string) {
    this._countryBottles = [];
    countryPins(iso, UniverseEngine.PIN_CAP, UniverseEngine.PIN_SERVER).then((data) => {
      if (!this.ready || !this._country || this._country.id !== iso) return; // 그새 다른 국가 선택됨
      this._countryBottles = data.slice(0, UniverseEngine.PIN_CAP);
      if (this.mode === 'globe') this.buildPoints();
    });
  }

  private camToCountry(f: Feature) {
    const ll = BU.ll(f.cLat, f.cLon);
    const v = new THREE.Vector3(ll[0], ll[1], ll[2]).normalize();
    const ph = Math.acos(Math.min(1, Math.max(-1, v.y)));
    let th = Math.atan2(v.x, v.z);
    while (th - this._goal.th > Math.PI) th -= Math.PI * 2;
    while (th - this._goal.th < -Math.PI) th += Math.PI * 2;
    this._goal.th = th; this._goal.ph = Math.min(2.9, Math.max(0.25, ph));
    this._goal.r = f.fit; this._tgtGoal = [0, 0, 0];
    this._idleAt = this.now();
  }

  private drawCtryBorder(f: Feature | null) {
    this.clearCtryBorder();
    if (!f) return;
    const GR = this._GR;
    const mat = new THREE.LineBasicMaterial({ color: C.gold, transparent: true, opacity: 0.9 });
    f.polys.forEach((rings) => {
      rings.forEach((r) => {
        const step = Math.max(1, Math.floor(r.length / 400));
        const pts: THREE.Vector3[] = [];
        for (let i = 0; i < r.length; i += step) {
          const ll = BU.ll(r[i][1], r[i][0]);
          pts.push(new THREE.Vector3(ll[0], ll[1], ll[2]).normalize().multiplyScalar(GR * 1.006));
        }
        if (pts.length > 1) {
          pts.push(pts[0].clone());
          const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
          this._globe.add(ln); this._ctryLines.push(ln);
        }
      });
    });
  }
  private clearCtryBorder() {
    if (this._ctryLines.length) (this._ctryLines[0].material as THREE.Material).dispose();
    this._ctryLines.forEach((l) => { this._globe.remove(l); l.geometry.dispose(); });
    this._ctryLines = [];
  }

  private selectCountry(f: Feature, skipCam?: boolean) {
    if (!this._country || this._country.id !== f.id) {
      this._country = f;
      this._countryBottles = [];
      this.clearLines();
      this.drawCtryBorder(f); // 선택 하이라이트는 벡터 라인 — 지도 텍스처 재-paint 불필요
      this.loadCtry(f.id); // 데이터셋 바틀 지연 로드 → 로드되면 핀 재구성
      if (this.mode === 'globe') this.buildPoints();
      this.emitCountry(f);
    }
    if (!skipCam) this.camToCountry(f);
  }
  private deselectCountry() {
    if (!this._country) return;
    this._country = null;
    this._countryBottles = [];
    this._focusId = '';
    if (this._marker) this._marker.visible = false;
    this.clearLines();
    this.clearCtryBorder();
    if (this.mode === 'globe') this.buildPoints();
    this.emitCountry(null);
    // 닫으면 지구본 전체 뷰로 복귀 — 국가에 확대된 채 남지 않게 카메라 리셋
    this._goal.r = 11.7; this._tgtGoal = [0, 0, 0]; this._idleAt = this.now();
  }

  // ── 점·라벨 ─────────────────────────────────────────
  private _dp(b: { pos: number[]; fpos: number[] }) {
    return this.mode === 'space' ? b.fpos : b.pos;
  }

  // 향미 좌표 — 백엔드 명시 좌표(explicit)가 있으면 그걸 쓰고, 없으면 계열 중심 + 결정적 지터 폴백.
  private flavPos(id: string, cl: string, explicit?: number[] | null): number[] {
    if (explicit && explicit.length === 3 && explicit.every((n) => typeof n === 'number' && isFinite(n))) {
      return explicit.map((v) => Math.max(-4.4, Math.min(4.4, v)));
    }
    const c = BU.clusters[cl];
    return [0, 1, 2].map((ax) => {
      const v = (c ? c.c[ax] * 1.25 : 0) + BU.hash(id, 3 + ax) * 2.3 * (c ? c.s : 1);
      return Math.max(-4.4, Math.min(4.4, v));
    });
  }
  // 위경도 → 지구본 표면에 밀착된 3D 좌표. 기존 BU.ll(반경 2.27)은 globe(GR=2.2)보다 0.07 떠서
  // 회전 시 핀이 지도에서 떨어져 보이는 시차가 생겼음 → 표면 바로 위(GR+0.015)로 스냅해 붙인다.
  private surf(lat: number, lon: number): number[] {
    const v = BU.ll(lat, lon);
    const len = Math.hypot(v[0], v[1], v[2]) || 1;
    const s = (this._GR + 0.015) / len;
    return [v[0] * s, v[1] * s, v[2] * s];
  }

  // 지구본 좌표 — 실제 산지(원산지_지역) 좌표의 표면 위치. 지역 미상이면 국경 안 랜덤 분포로 폴백.
  private globePos(id: string, f: Feature, rg?: string | null): number[] {
    // 1) 지역 좌표(가제티어)가 있으면 그 산지에 배치 + 소량 결정적 지터(국경 내 검증)
    const rl = rg ? REGIONS[f.id + '|' + rg] : undefined;
    if (rl) {
      for (let k = 0; k < 3; k++) {
        const j = 0.5 * (1 - k * 0.3); // 지터 점점 축소 — 국경 밖이면 더 좁혀 재시도
        const lat = rl[0] + BU.hash(id, k) * 2 * j;
        const lon = rl[1] + BU.hash(id, 10 + k) * 2 * j;
        if (this.inFeature(f, lon, lat)) return this.surf(lat, lon);
      }
      return this.surf(rl[0], rl[1]); // 지터가 다 국경 밖이면 산지 중심
    }
    // 2) 지역 미상 → 국경 안 랜덤 분포(bbox 후보를 point-in-polygon으로 채택, 내륙국 구멍 배제)
    const [mnLo, mnLa, mxLo, mxLa] = f.bbox;
    const wLo = mxLo - mnLo, wLa = mxLa - mnLa;
    if (wLo > 0 && wLa > 0) {
      for (let k = 0; k < 12; k++) {
        const lon = mnLo + (BU.hash(id, k * 2) + 0.5) * wLo;
        const lat = mnLa + (BU.hash(id, k * 2 + 1) + 0.5) * wLa;
        if (this.inFeature(f, lon, lat)) return this.surf(lat, lon);
      }
    }
    // 폴백(폴리곤이 매우 얇아 12회 모두 놓친 경우): 중심 + 소량 지터
    return this.surf(f.cLat + BU.hash(id, 30) * 1.2, f.cLon + BU.hash(id, 31) * 1.2);
  }

  // 점이 국가(어느 폴리곤이든) 내부인지 — 구멍(내륙국) 은 even-odd로 자동 배제
  private inFeature(f: Feature, lon: number, lat: number): boolean {
    for (const rings of f.polys) if (this.pip(rings, lon, lat)) return true;
    return false;
  }

  // _byId = 시드(BU.list) + 시음한 데이터셋 바틀. 데이터셋 바틀도 별자리에서 클릭·마커·포커스가 되도록
  // 좌표를 계산해 넣는다(seed에 없는 id라 이게 없으면 클릭해도 마커/상세가 안 뜸 — 버그 수정).
  private syncById() {
    this._byId = {};
    BU.list.forEach((b) => { this._byId[b.id] = b; });
    BU.tastedList().forEach((r) => {
      if (this._byId[r.id]) return;
      const fpos = this.flavPos(r.id, r.cl, r.fpos);
      const feat = r.iso ? this._featById[r.iso] : null;
      const pos = feat ? this.globePos(r.id, feat, r.rg) : fpos;
      this._byId[r.id] = {
        id: r.id, ko: r.n, en: r.n, cat: r.cat, cl: r.cl, abv: r.abv ?? 0,
        price: 0, notes: [], lbl: true, pos, fpos, country: r.iso,
        subKo: '', hero: null, delta: 0,
      } as Bottle;
    });
  }

  // 현재 모드의 렌더 소스 — 별자리=시음 레코드 / 지구본=선택 국가 데이터셋 바틀
  private currentSource(): PointB[] {
    if (this.mode === 'globe') {
      const f = this._country;
      if (!f) return [];
      const pins: PointB[] = this._countryBottles.map((d) => ({
        id: d.id, cat: d.cat, cl: d.cl, ko: d.n, lbl: false,
        pos: this.globePos(d.id, f, d.rg),
      }));
      // 내 시음 바틀이 데이터셋 슬라이스(PIN_CAP=600) 밖이거나 데이터셋에 아예 없어도(웹검색·직접등록 user:*)
      // 그 나라를 열면 핀으로 보이도록 병합한다. 슬라이스에 이미 있으면 중복 제외, 내 바틀은 라벨 표시로 구분.
      const have = new Set(pins.map((p) => p.id));
      BU.tastedList().forEach((r) => {
        if (r.iso !== f.id || have.has(r.id)) return;
        pins.push({
          id: r.id, cat: r.cat, cl: r.cl, ko: r.n, lbl: true,
          pos: this.globePos(r.id, f, r.rg),
        });
      });
      return pins;
    }
    // 별자리 — 시음한 바틀(시드+데이터셋)만 별로
    return BU.tastedList().map((r) => {
      const pos = this._byId[r.id]?.fpos ?? this.flavPos(r.id, r.cl, r.fpos);
      return { id: r.id, cat: r.cat, cl: r.cl, ko: r.n, lbl: true, pos };
    });
  }

  // 지구본 색칠·국가 통계 — 데이터셋 인덱스(전체 총량) × 시음 국가별 집계
  private mapStats(): Record<string, { total: number; drunk: number }> {
    const drunk = BU.drunkByCountry();
    const out: Record<string, { total: number; drunk: number }> = {};
    const idx = atlasIndex().countries;
    for (const iso in idx) out[iso] = { total: idx[iso].total, drunk: drunk[iso] || 0 };
    // 시음했지만 인덱스에 없는 국가도 반영
    for (const iso in drunk) if (!out[iso]) out[iso] = { total: drunk[iso], drunk: drunk[iso] };
    return out;
  }
  private pinInk(b: { id: string; cat: string }): string {
    if (this.mode === 'space') return this._neon[b.cat] || '#f6f3ec';
    if (!BU.drunk.has(b.id)) return UNK_INK;
    return GINK[b.cat] || UNK_INK;
  }
  private bVisible(b: PointB, catsOn: Set<string> | null): boolean {
    if (this._hiddenSet.has(b.id)) return false;
    if (this._onlySet && !this._onlySet.has(b.id)) return false;
    if (catsOn && !catsOn.has(b.cat)) return false;
    return true;
  }

  private buildPoints() {
    if (!this.scene) return;
    const T = THREE;
    for (const c in this._points) {
      const e = this._points[c];
      this.scene.remove(e.core); this.scene.remove(e.glow);
      e.geo.dispose();
    }
    this._points = {};
    const catsOn = this.catsOn();
    const groups: Record<string, PointB[]> = {};
    const source = this.currentSource();
    source.forEach((b) => {
      if (this._hiddenSet.has(b.id)) return;
      if (this._onlySet && !this._onlySet.has(b.id)) return;
      // 지구본은 주종 필터로 아예 제외(핀 재빌드가 setCats마다 돎). 별자리는 모든 주종 그룹을 만들고
      // 표시 여부는 applyCats가 토글 — 그래야 space 모드에서 껐던 주종을 다시 켜도 별이 살아난다
      // (예전엔 off였던 주종은 그룹 자체가 없어 applyCats로 못 살렸음 → 지구본 재진입해야 보였음).
      if (this.mode === 'globe' && catsOn && !catsOn.has(b.cat)) return;
      // 지구본: 미시음→??? 은색, 시음→주종색 / 별자리: 주종별
      const key = this.mode === 'globe' && !BU.drunk.has(b.id) ? '__unk' : b.cat;
      (groups[key] = groups[key] || []).push(b);
    });
    Object.keys(groups).forEach((key) => {
      const bs = groups[key];
      const unk = key === '__unk';
      const baseHex = unk ? UNK_INK : (this.mode === 'globe' ? GINK[key] : (BU.cats[key as keyof typeof BU.cats]?.color || '#201e1d'));
      const neonHex = unk ? UNK_INK : (this._neon[key] || '#ffffff');
      const pos = new Float32Array(bs.length * 3);
      bs.forEach((b, i) => pos.set(b.pos, i * 3));
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(pos, 3));
      const sz = this.mode === 'globe' ? 0.2 : 0.34;
      let materials = this.pointMaterials.get(key);
      if (!materials) {
        materials = {
          core: new T.PointsMaterial({ map: this._dotTex, alphaTest: 0.4, transparent: true }),
          glow: new T.PointsMaterial({ size: 1.05, map: this._glowTex, transparent: true, color: neonHex, depthWrite: false, blending: T.AdditiveBlending }),
        };
        this.pointMaterials.set(key, materials);
      }
      const core = new T.Points(geo, materials.core);
      const glow = new T.Points(geo, materials.glow);
      glow.renderOrder = 1;
      core.userData = { cat: unk ? null : key, ids: bs.map((b) => b.id) };
      this.scene.add(glow); this.scene.add(core);
      this._points[key] = { core, glow, geo, bs, on: true, unk, base: new T.Color(baseHex), neon: new T.Color(neonHex), sz };
    });
    this._labels = source.map((b) => ({ b, v: new THREE.Vector3() }));
    this.applyCats(); this._tint();
  }

  private _tint() {
    const space = this.mode === 'space';
    for (const c in this._points) {
      const e = this._points[c];
      const cm = e.core.material as THREE.PointsMaterial, gm = e.glow.material as THREE.PointsMaterial;
      cm.color.copy(space ? e.neon : e.base);
      cm.size = e.sz - (space ? 0.05 : 0);
      gm.opacity = space ? 0.85 : 0;
      e.glow.visible = e.on && !e.unk && space;
    }
  }

  private _env() {
    const space = this.mode === 'space';
    this._sparkMat.opacity = 0.55; this._spark.visible = space;
    this._globe.visible = !space;
    for (const p of this._starfield) p.visible = !space;
    if (this._nebula) this._nebula.visible = !space;
    (this.scene.fog as THREE.Fog).color.set(space ? C.space : C.night);
  }

  setBirth(request: { id: string; first: boolean } | null) {
    if (this.birth) {
      const { dust, halo, ring } = this.birth;
      this.scene.remove(dust, halo, ring);
      dust.geometry.dispose();
      dust.material.dispose();
      halo.material.dispose();
      ring.material.dispose();
      this.birth = null;
      for (const line of this._lines) line.visible = true;
    }
    if (!request || !this.ready || !this._byId[request.id]) return;
    this.setMode('space');
    this.applyFocus(true);
    this._sph = { ...this._goal, r: 8.5 };
    this._goal.r = 8.5;
    this._tgt = [...this._tgtGoal];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(96 * 3), 3));
    const opts = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending };
    const dust = new THREE.Points(geo, new THREE.PointsMaterial({ ...opts, map: this._dotTex, color: C.gold, size: 0.066 }));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ ...opts, map: this._glowTex, color: C.gold }));
    const ring = new THREE.Sprite(new THREE.SpriteMaterial({ ...opts, map: this._ringTex, color: C.accent800 }));
    dust.frustumCulled = false;
    this.scene.add(dust, halo, ring);
    this.birth = { lastFrame: null, elapsed: 0, duration: birthDuration(request.first), dust, halo, ring };
  }

  private animateBirth(t: number) {
    if (!this.birth) return 0;
    // Limit cold texture uploads and dropped frames to one short step.
    this.birth.elapsed += Math.min(90, t - (this.birth.lastFrame ?? t));
    this.birth.lastFrame = t;
    const { elapsed, duration, dust, halo, ring } = this.birth;
    const p = elapsed / duration;
    if (p >= 1) { this.setBirth(null); this.cb.onBirthEnd(); return 0; }
    const f = birthFrame(p);
    for (const obj of [dust, halo, ring]) obj.position.copy(this._marker.position);
    const pos = dust.geometry.attributes.position;
    moveDust(pos.array as Float32Array, f.radius, p);
    pos.needsUpdate = true;
    dust.material.opacity = f.opacity;
    halo.scale.setScalar(1.2 + 3 * f.glow);
    halo.material.opacity = f.glow;
    ring.scale.setScalar(0.32 + 3 * f.ring);
    ring.material.opacity = f.ring > 0 ? f.opacity : 0;
    for (const line of this._lines) line.visible = p > 0.55;
    return f.zoom;
  }

  private reveal(id: string) {
    const b = this._byId[id]; if (!b) return;
    const dp = this._dp(b);
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.SpriteMaterial({ map: this._ringTex, transparent: true, opacity: 0.95, depthTest: false });
      mat.color.set(i === 0 ? C.gold : this.pinInk(b));
      const sp = new THREE.Sprite(mat);
      sp.position.set(dp[0], dp[1], dp[2]);
      sp.renderOrder = 10; sp.visible = false;
      this.scene.add(sp);
      this._fx.push({ s: sp, t0: this.now() + i * 300, dur: 1200 });
    }
  }

  // 한두 병만 보일 때는 별의 중심을 회전축으로 삼는다.
  private singleStar: PointB | null = null;
  private pairCenter: [number, number, number] | null = null;
  private skyCenter(): [number, number, number] {
    const p = this.singleStar?.pos ?? this.pairCenter;
    return p ? [p[0], p[1], p[2]] : [0, 0, 0];
  }

  private applyCats() {
    const on = this.catsOn();
    for (const c in this._points) {
      const e = this._points[c];
      const vis = e.unk ? true : (on == null ? true : on.has(c));
      e.on = vis;
      e.core.visible = vis;
      e.glow.visible = vis && !e.unk && this.mode === 'space';
    }
    const visible = Object.values(this._points).filter(group => group.on);
    this.singleStar = this.mode === 'space' && visible.length === 1 && visible[0].bs.length === 1
      ? visible[0].bs[0] : null;
    this.pairCenter = null;
    if (this.mode === 'space' && visible.reduce((count, group) => count + group.bs.length, 0) === 2) {
      const [a, b] = visible.flatMap(group => group.bs);
      this.pairCenter = new THREE.Vector3().fromArray(a.pos).lerp(new THREE.Vector3().fromArray(b.pos), 0.5).toArray();
    }
    if (!this._focusId) {
      this._tgtGoal = this.skyCenter();
      if (this.pendingPresentation) this._tgt = [...this._tgtGoal];
    }
    this.buildCategoryLines();
  }

  private clearLines() {
    const s = this.scene;
    this._lines.forEach((l) => { s.remove(l); l.geometry.dispose(); (l.material as THREE.Material).dispose(); });
    this._lines = [];
  }

  setShowCatLines(v: boolean) {
    if (v === this._showCatLines) return;
    this._showCatLines = v;
    if (this.ready) this.buildCategoryLines();
  }

  private buildCategoryLines() {
    if (this.scene) {
      this._catLines.forEach((l) => { this.scene.remove(l); l.geometry.dispose(); (l.material as THREE.Material).dispose(); });
    }
    this._catLines = [];
    if (!this.scene || this.mode === 'globe' || !this._showCatLines) return;
    const catsOn = this.catsOn();
    for (const cat in this._points) {
      const grp = this._points[cat];
      if (!grp || !grp.on) continue;
      if (catsOn && !catsOn.has(cat)) continue;
      const bs = grp.bs;
      if (bs.length < 2) continue;
      const mat = new THREE.LineBasicMaterial({ color: grp.neon, transparent: true, opacity: 0.45, depthWrite: false, linewidth: 2 });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(constellationSegments(bs.map(b => b.pos)), 3));
      const lines = new THREE.LineSegments(geometry, mat);
      this.scene.add(lines);
      this._catLines.push(lines);
    }
  }

  // 현재 실제로 렌더 중인 점(별/핀)의 id 집합 — 연결선을 여기 있는 것에만 긋기 위함
  private renderedIds(): Set<string> {
    const s = new Set<string>();
    for (const c in this._points) if (this._points[c].core.visible) for (const b of this._points[c].bs) s.add(b.id);
    return s;
  }

  private applyFocus(tween: boolean) {
    const b = this._byId[this._focusId];
    this.clearLines();
    if (!b) { this._marker.visible = false; this._tgtGoal = this.skyCenter(); return; }
    const space = this.mode === 'space';
    if (!space && b.country && this._featById[b.country] && (!this._country || this._country.id !== b.country)) {
      this.selectCountry(this._featById[b.country], true);
    }
    const dp = this._dp(b);
    this._marker.visible = true;
    this._marker.position.set(dp[0], dp[1], dp[2]);
    (this._marker.material as THREE.SpriteMaterial).color.set(this.pinInk(b));
    const RR = this._GR + 0.02; // 핀(표면+0.015) 바로 위 — 아크가 지도에 붙어 보이도록 (기존 +0.07은 떠 보였음)
    const catsOn = this.catsOn();
    const mkArc = (a: number[], c: number[], mat: THREE.LineBasicMaterial) => {
      const na = new THREE.Vector3(a[0], a[1], a[2]).normalize();
      const nc = new THREE.Vector3(c[0], c[1], c[2]).normalize();
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 24; i++) pts.push(na.clone().lerp(nc, i / 24).normalize().multiplyScalar(RR));
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
      this.scene.add(line); this._lines.push(line);
    };
    const mkLine = (a: number[], c: number[], mat: THREE.LineBasicMaterial) => {
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a[0], a[1], a[2]), new THREE.Vector3(c[0], c[1], c[2])]), mat);
      this.scene.add(line); this._lines.push(line);
    };
    const rendered = this.renderedIds();
    // The catalog's closest products may not be in this user's sky.
    const neighbors = space
      ? [...rendered].filter(id => id !== b.id && this._byId[id]).map(id => {
          const v = this._byId[id].fpos;
          return { id, dist: Math.hypot(v[0] - b.fpos[0], v[1] - b.fpos[1], v[2] - b.fpos[2]) };
        }).sort((a, c) => a.dist - c.dist).slice(0, 3)
      : BU.near(b.id, 3);
    neighbors.forEach((n) => {
      const nb = this._byId[n.id]; if (!nb) return;
      if (!rendered.has(nb.id)) return; // 아직 나타나지 않은(시음 안 한) 별로는 선을 긋지 않음
      if (!this.bVisible(nb, catsOn)) return;
      const cross = nb.cat !== b.cat;
      if (space) mkLine(this._dp(b), this._dp(nb), new THREE.LineBasicMaterial({ color: cross ? C.accent : C.text, transparent: true, opacity: cross ? 0.8 : 0.32 }));
      else mkArc(b.pos, nb.pos, new THREE.LineBasicMaterial({ color: cross ? C.gold : C.text, transparent: true, opacity: cross ? 0.65 : 0.3 }));
    });
    if (tween) {
      const endPos = dp;
      const dir = new THREE.Vector3(endPos[0], endPos[1], endPos[2]).normalize();
      const ph = Math.acos(Math.min(1, Math.max(-1, dir.y)));
      let th = Math.atan2(dir.x, dir.z);
      while (th - this._goal.th > Math.PI) th -= Math.PI * 2;
      while (th - this._goal.th < -Math.PI) th += Math.PI * 2;
      this._goal.th = th;
      this._goal.ph = Math.min(2.9, Math.max(0.25, ph));
      if (space) {
        this._tgtGoal = [endPos[0] * 0.55, endPos[1] * 0.55, endPos[2] * 0.55];
        if (this._goal.r > 9) this._goal.r = 8.5;
      } else {
        this._tgtGoal = [0, 0, 0];
        if (this._goal.r > 4.6) this._goal.r = 4.4;
      }
      this._idleAt = this.now();
    }
  }

  // ── 입력 ────────────────────────────────────────────
  private pan(dx: number, dy: number) {
    const s = this._sph;
    const sp = Math.sin(s.ph);
    const dir = new THREE.Vector3(-sp * Math.sin(s.th), -Math.cos(s.ph), -sp * Math.cos(s.th)).normalize();
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const upv = new THREE.Vector3().crossVectors(right, dir).normalize();
    const k = s.r * 0.0016, lim = 6.5;
    for (let i = 0; i < 3; i++) {
      this._tgtGoal[i] = Math.max(-lim, Math.min(lim, this._tgtGoal[i] - right.getComponent(i) * dx * k + upv.getComponent(i) * dy * k));
    }
    this._idleAt = this.now();
  }

  touchStart(touches: { id: number; x: number; y: number }[]) {
    // 새 제스처 시작 시 실제 활성 터치로 재동기화 — 이전 제스처가 terminate로 남긴 멈춘 터치 제거(먹통 방지)
    this.touchCancel();
    touches.forEach((t) => this._pts.set(t.id, [t.x, t.y]));
    this.dragTime = this._idleAt = this.now();
    if (this._pts.size === 2) {
      const arr = Array.from(this._pts.values());
      this._pinch = Math.hypot(arr[0][0] - arr[1][0], arr[0][1] - arr[1][1]);
      this._cent = [(arr[0][0] + arr[1][0]) / 2, (arr[0][1] + arr[1][1]) / 2];
    }
  }
  touchMove(touches: { id: number; x: number; y: number }[]) {
    // 새 손가락 추가 동기화
    touches.forEach((t) => { if (!this._pts.has(t.id)) this._pts.set(t.id, [t.x, t.y]); });
    this._idleAt = this.now();
    if (touches.length === 1 && this._pts.size === 1) {
      const t = touches[0]; if (!t) return;
      const prev = this._pts.get(t.id) || [t.x, t.y];
      const dx = t.x - prev[0], dy = t.y - prev[1];
      this._pts.set(t.id, [t.x, t.y]);
      const firstMove = this._moved === 0;
      this._moved += Math.abs(dx) + Math.abs(dy);
      const sens = 0.0056 * Math.min(1, Math.max(0.16, (this._sph.r - 2.4) / 8.1));
      if (this.mode === 'globe') {
        if (firstMove) {
          this._goal.th = this._sph.th;
          this._goal.ph = this._sph.ph;
        }
        this.spin = sampleVelocity(this.spin, -dx * sens, this._idleAt - this.dragTime);
        this.dragTime = this._idleAt;
      }
      this._goal.th -= dx * sens;
      this._goal.ph = Math.min(2.9, Math.max(0.25, this._goal.ph - dy * sens * 0.8));
      if (this.mode === 'globe') {
        this._sph.th = this._goal.th;
        this._sph.ph = this._goal.ph;
      }
    } else if (touches.length >= 2) {
      this.spin = 0;
      const arr = touches.slice(0, 2);
      arr.forEach((t) => this._pts.set(t.id, [t.x, t.y]));
      const a = [arr[0].x, arr[0].y], b = [arr[1].x, arr[1].y];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (this._pinch) this._goal.r = Math.min(18, Math.max(this.minR(), this._goal.r * (this._pinch / d)));
      this._pinch = d;
      const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
      if (this._cent) this.pan(cx - this._cent[0], cy - this._cent[1]);
      this._cent = [cx, cy];
      this._moved += 10;
    }
  }
  touchEnd(remaining: { id: number; x: number; y: number }[], ended: { id: number; x: number; y: number }[]) {
    const wasSingle = this._pts.size === 1;
    this._idleAt = this.now();
    if (!wasSingle || this._moved < 7 || this._idleAt - this.dragTime > 70 || !this._auto) this.spin = 0;
    if (wasSingle && this._moved < 7 && ended[0]) this.click(ended[0].x, ended[0].y);
    ended.forEach((t) => this._pts.delete(t.id));
    remaining.forEach((t) => this._pts.set(t.id, [t.x, t.y]));
    this._pinch = null; this._cent = null;
  }

  // 제스처가 오버레이(도감 시트 등)로 넘어가 terminate될 때 — changedTouches가 비어 멈춘 터치가 남지 않게 전체 초기화
  touchCancel() { this.spin = 0; this._pts.clear(); this._pinch = null; this._cent = null; this._moved = 0; }

  private click(px: number, py: number) {
    const nd = { x: (px / this.ptW) * 2 - 1, y: -(py / this.ptH) * 2 + 1 };
    this._ray.setFromCamera(new THREE.Vector2(nd.x, nd.y), this.cam);
    // 지구본 — 국가 픽킹만 (그 나라 도감은 국가 선택 시 팝업으로 열람). 개별 ??? 핀은 시각 전용.
    if (this.mode === 'globe') {
      if (this._globeMesh) {
        const gh = this._ray.intersectObject(this._globeMesh, false);
        if (gh.length) {
          const f = this.pickCountry(gh[0].point);
          if (f) { this.selectCountry(f); bus.emit('bottle-select', { id: null }); return; }
        }
      }
      return;
    }
    // 별자리 — 시음한 별 픽킹
    (this._ray.params.Points as { threshold: number }).threshold = 0.3;
    const objs: THREE.Points[] = [];
    for (const c in this._points) if (this._points[c].core.visible) objs.push(this._points[c].core);
    // 점 하나만 있을 때는 바로 위 이름도 같은 탭 영역에 포함한다.
    if (this.singleStar) {
      const projected = new THREE.Vector3().fromArray(this.singleStar.pos).project(this.cam);
      const dx = px - (projected.x + 1) * this.ptW / 2;
      const dy = py - (1 - projected.y) * this.ptH / 2;
      if (Math.abs(dx) <= 76 && dy >= -40 && dy <= 22) {
        bus.emit('bottle-select', { id: this.singleStar.id });
        return;
      }
    }
    const hits = this._ray.intersectObjects(objs, false);
    const id: string | null = hits.length ? (hits[0].object.userData.ids as string[])[hits[0].index as number] : null;
    bus.emit('bottle-select', { id });
  }

  // ── 프레임 ──────────────────────────────────────────
  private _frameCount = 0;
  private prepareMap() {
    this._map = new MapTexture(this.mapStats());
    (this._globeMesh.material as THREE.MeshBasicMaterial).map = this._map.tex;
    this.ren.initTexture(this._map.tex);
  }

  private frame(t: number) {
    if (this.mode === 'globe' && !this._map) this.prepareMap();
    const dt = this.lastFrame ? Math.min(4, (t - this.lastFrame) * 0.06) : 1;
    this.lastFrame = t;
    if (this.mode === 'globe') this._time.value = (t / 1000) % 3600;
    this._frameCount++;
    if (this._frameCount === 1) console.log('[BU] first frame called');
    const s = this._sph, gl = this._goal;
    if (this.mode === 'globe' && this._country && s.r > 7.8 && gl.r > 7.7) this.deselectCountry();
    if (this.mode === 'globe' && !this._pts.size && this.spin && this._auto) {
      const step = coast(this.spin, dt / 0.06);
      this.spin = step.velocity;
      gl.th += step.delta;
      s.th = gl.th;
    }
    if (!this._pts.size && this._auto && !(this.mode === 'globe' && this._country) && t - this._idleAt > 2600) gl.th += 0.0011 * dt;
    const rotate = 1 - 0.86 ** dt;
    s.r += (gl.r - s.r) * (1 - 0.92 ** dt);
    s.th += (gl.th - s.th) * rotate;
    s.ph += (gl.ph - s.ph) * rotate;
    for (let i = 0; i < 3; i++) this._tgt[i] += (this._tgtGoal[i] - this._tgt[i]) * (1 - 0.93 ** dt);
    const sp = Math.sin(s.ph);
    const zoom = this.animateBirth(t);
    const distance = s.r * (1 - 0.16 * zoom);
    this.cam.position.set(
      this._tgt[0] + distance * sp * Math.sin(s.th),
      this._tgt[1] + distance * Math.cos(s.ph),
      this._tgt[2] + distance * sp * Math.cos(s.th),
    );
    this.cam.lookAt(this._tgt[0], this._tgt[1], this._tgt[2]);

    const df = Math.min(1, s.r / 9);
    if (this.mode === 'globe') {
      const psz = Math.max(0.05, Math.min(0.22, (0.055 * s.r) / 3.35)); // 국가 확대 시 핀이 더 잘 보이게 살짝 키움
      for (const pk in this._points) (this._points[pk].core.material as THREE.PointsMaterial).size = psz;
    }
    if (this._marker.visible) { const k = (0.5 + 0.07 * Math.sin(t * 0.005)) * df; this._marker.scale.set(k, k, 1); }
    if (this._spark && this._spark.visible) {
      const ud = this._spark.userData as { base: Float32Array; ph: Float32Array; n: number };
      const arr = this._spark.geometry.attributes.position.array as Float32Array;
      for (let di = 0; di < ud.n; di++) {
        arr[di * 3] = ud.base[di * 3] + Math.cos(t * 0.00022 + ud.ph[di]) * 0.22;
        arr[di * 3 + 1] = ud.base[di * 3 + 1] + Math.sin(t * 0.0003 + ud.ph[di] * 1.7) * 0.3;
      }
      this._spark.geometry.attributes.position.needsUpdate = true;
    }
    if (this._fx.length) {
      const keep: typeof this._fx = [];
      for (const f of this._fx) {
        const fp = (t - f.t0) / f.dur;
        if (fp < 0) { keep.push(f); continue; }
        if (fp >= 1) { this.scene.remove(f.s); (f.s.material as THREE.Material).dispose(); continue; }
        f.s.visible = true;
        const fk = (0.3 + fp * 2.4) * df; f.s.scale.set(fk, fk, 1);
        (f.s.material as THREE.SpriteMaterial).opacity = 0.95 * (1 - fp) * (1 - fp);
        keep.push(f);
      }
      this._fx = keep;
    }

    this.computeLabels(t);
    // Rebind the view framebuffer after the native drawable has been presented.
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
    if (this._globe.visible) this.updateOutline();
    this.ren.render(this.scene, this.cam);
    if (this._frameCount === 1) console.log('[BU] first render done, calling endFrameEXP');
    this.gl.endFrameEXP();
    this.frameQueued = Platform.OS === 'ios' && this.mode === 'globe' && !this.pendingPresentation;
    if (this.pendingPresentation) {
      // 새 장면이 렌더버퍼에 반영된 뒤 전환을 마친다.
      this.gl.flushEXP?.();
      this.pendingPresentation = false;
      this.presentationTicks = 2;
    }
  }

  // 라벨 위치 계산 → 변화 시 콜백 (2D 오버레이는 View가 그림).
  // 2프레임마다(~30fps) 갱신 — 라벨이 별을 부드럽게 따라가도록(예전 8프레임=7.5fps는 뚝뚝 끊겼음). 줌 게이트로 라벨 수가 적어 부담 적음.
  private computeLabels(_t: number) {
    // 라벨 소스가 비면(국가 선택 해제·시음 0 등) 오버레이에 빈 목록을 통지해 이전 ??? 라벨을 지운다.
    // (예전엔 그냥 return 해서 마지막에 그려진 ??? 라벨이 화면에 남는 버그가 있었음)
    if (!this._labels.length) {
      if (this._labelKey !== '') { this._labelKey = ''; this.cb.onLabels([], this.mode === 'space'); }
      return;
    }
    if (this.mode === 'globe' && this._pts.size && this._moved >= 7) {
      if (this._labelKey) { this._labelKey = ''; this.cb.onLabels([], false); }
      return;
    }
    if (this._labelTick++ % 2 !== 0) return;
    const w = this.ptW, h = this.ptH, cam = this.cam;
    const spaceNow = this.mode === 'space', catsOn = this.catsOn();
    if (spaceNow && !this.singleStar && this._sph.r >= 6 && !this._focusId && this._labelKey.length <= 1) return;
    const camN = cam.position.clone().normalize();
    const placed: [number, number][] = [];
    const out: LabelOut[] = [];
    const CAP = 30; // 라벨 과밀 방지 (데이터셋 국가는 미시음 핀 다수)
    for (const L of this._labels) {
      if (out.length >= CAP) break;
      const b = L.b; let show = false;
      // 별자리는 가까이 확대(r<6.0)했거나 포커스된 별일 때만 라벨 표시 — 멀리서 항상 떠 있지 않도록
      if (spaceNow) show = b.lbl && this.bVisible(b, catsOn) && (this.singleStar === b || this._sph.r < 6.0 || b.id === this._focusId);
      else show = !!this._country && this.bVisible(b, catsOn);
      if (!show) continue;
      const dp = b.pos;
      L.v.set(dp[0], dp[1], dp[2]);
      if (!spaceNow && L.v.dot(camN) <= 0.06 * L.v.length()) continue;
      L.v.project(cam);
      if (L.v.z >= 1) continue;
      const lx = (L.v.x * 0.5 + 0.5) * w, ly = (-L.v.y * 0.5 + 0.5) * h;
      // 겹침 억제 (양 모드 공통)
      let clash = false;
      for (const p of placed) { if (Math.abs(p[0] - lx) < 52 && Math.abs(p[1] - ly) < 15) { clash = true; break; } }
      if (clash) continue;
      placed.push([lx, ly]);
      const text = (!spaceNow && !BU.drunk.has(b.id)) ? '???' : b.ko;
      out.push({ id: b.id, text, x: lx, y: ly });
    }
    const key = (spaceNow ? 'S' : 'G') + out.map((o) => o.id + Math.round(o.x) + ',' + Math.round(o.y)).join('|');
    if (key !== this._labelKey) {
      this._labelKey = key;
      this.cb.onLabels(out, spaceNow);
    }
  }
}

// topojson raw feature 형태
interface RawFeature {
  id: string | number;
  properties?: { name?: string };
  geometry: { type: 'Polygon'; coordinates: number[][][] } | { type: 'MultiPolygon'; coordinates: number[][][][] } | null;
}
