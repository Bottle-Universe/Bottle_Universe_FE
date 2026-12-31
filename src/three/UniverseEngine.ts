// UniverseEngine — universe-3d.js(three.js 웹컴포넌트)를 expo-gl/expo-three로 이식한 코어.
// 향미 우주(밤하늘 큐브) ↔ 국가 원산지 지구본, UI와 같은 시점에 장면 전환.
import { constellationSegments } from './constellation';
import { birthDuration, birthFrame, FLIGHT_MS, flight, flightPoint, moveDust, moveTail } from './starBirth';
import { GuideLayer, layoutGuides } from './guideStars';
import type { GuideRequest } from './guideStars';
import { NEAR_NAMES, nameWidth, nameX, pickNames } from './nearNames';
import type { NameArea, StarAt } from './nearNames';
import * as THREE from 'three';
import { createRenderer } from './createRenderer';
import { Platform } from 'react-native';
import { coast, sampleVelocity } from './globeMotion';
import { backdropScale, clampZoom, fogRange, START_R } from './zoom';
import type { ExpoWebGLRenderingContext } from 'expo-gl';
import { C, CAT_INK } from '../theme/tokens';
import { BU } from '../data/bottles';
import { bus } from '../lib/events';
import type { CountryInfo } from '../lib/events';
import { countryEn } from '../data/dogam';
import type { DogamBottle } from '../data/dogam';
import { displayName } from '../data/names';
import { atlasIndex, atlasTotal, countryPins } from '../data/atlas';
import { dotTexture, glowTexture, ringTexture, MapTexture } from './textures';
import type { Feature } from './textures';
import { countryFeatures, flavorPos, globePos, GLOBE_R, inFeature } from './places';
import { makeSky } from './sky';

const NEON: Record<string, string> = CAT_INK;
const GINK: Record<string, string> = CAT_INK;
const UNK_INK = C.unkInk;
const Z_AXIS = new THREE.Vector3(0, 0, 1);

// kind: guide=길잡이 별 이름(별 위, 두 줄까지) · anchor=추천이 펼쳐진 내 별(이름이 별 아래로) · o=진하기(0~1)
export interface LabelOut { id: string; text: string; x: number; y: number; kind?: 'guide' | 'anchor'; o?: number; on?: boolean }
export interface EngineCallbacks {
  onPresented: (mode: 'space' | 'globe' | null) => void;
  onBirthEnd: () => void;
  onLabels: (labels: LabelOut[], darkInk: boolean) => void;
}

// 렌더 포인트 — 별자리(시음 레코드) / 지구본(데이터셋 국가 바틀) 공통 경량 표현
interface PointB { id: string; cat: string; cl: string; pos: number[]; lbl: boolean; ko: string }

interface PointGroup {
  core: THREE.Points; glow: THREE.Points; geo: THREE.BufferGeometry;
  bs: PointB[]; unk: boolean;
  base: THREE.Color; neon: THREE.Color; sz: number;
  shown: Float32Array; // 별마다 지금 보이는 정도(0~1). 조건에 들고 나는 별이 서서히 바뀐다(paint)
}
// 주종별 연결선 한 벌. 없어질 것(on = false)은 잦아든 뒤에 치운다
interface CatLines { key: string; obj: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>; shown: number; on: boolean }

const FADE_MS = 280; // 별·연결선·고른 표시가 나타나고 사라지는 데 걸리는 시간
const LINE_INK = 0.45; // 연결선의 진하기
const NAME_IN = 260, NAME_OUT = 200, NAME_PICK = 160; // 이름이 나타나고 사라지는 시간과, 이름을 띄울 별을 다시 고르는 간격(ms)
const CLOSE_UP = 6; // 이보다 가까이 다가가면 보이는 별의 이름을 모두 띄운다
const SLOW_DRAW = 50; // 한 장을 그리는 데 걸린다고 볼 가장 긴 시간(ms)

type Bottle = (typeof BU.list)[number];

export class UniverseEngine {
  private cb: EngineCallbacks;
  private gl!: ExpoWebGLRenderingContext;
  private ren!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private cam!: THREE.PerspectiveCamera;
  private _fog!: THREE.Fog;
  private ptW = 1; private ptH = 1;
  private ready = false;
  private raf: number | null = null;

  // 카메라 구면 좌표 + 트윈 목표
  private _sph = { r: START_R.space, th: 0.7, ph: 1.15 };
  private _goal = { r: START_R.space, th: 0.7, ph: 1.15 };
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
  // 우주 배경(잔별·은하수·성운)의 반짝임 셰이더가 공유하는 시간 — 프레임마다 값 하나만 바꾼다.
  private _time = { value: 0 };
  private _sky?: ReturnType<typeof makeSky>;
  private _points: Record<string, PointGroup> = {};

  private _byId: Record<string, Bottle> = {};
  private _globe!: THREE.Group;
  private _globeMesh!: THREE.Mesh;
  private _outline!: THREE.Mesh;
  private _backing!: THREE.Mesh;
  private _GR = GLOBE_R;
  private _map?: MapTexture;
  private warmup?: number;
  private _marker!: THREE.Sprite;
  private _dotTex!: THREE.Texture;
  private _glowTex!: THREE.Texture;
  private _ringTex!: THREE.Texture;
  private _lines: THREE.Line[] = [];
  private _catLines: CatLines[] = [];
  private _ctryLines: THREE.Line[] = [];
  private birth: {
    lastFrame: number | null; elapsed: number; duration: number; dust: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
    halo: THREE.Sprite; ring: THREE.Sprite;
    id: string;
    // 길잡이 별에서 기록했을 때 — 추천이 있던 자리와 그때의 카메라. 그 빛이 날아와 별이 되고, 카메라는 빛을 따라간다
    from: { at: THREE.Vector3; th: number; ph: number; tgt: [number, number, number] } | null;
  } | null = null;
  // 길잡이 별(추천)
  private guides?: GuideLayer;
  private guideReq: GuideRequest | null = null;
  private still = false; // 동작 줄이기
  private lift = 0; // 아래쪽 카드에 가리지 않게 화면 중심을 위로 올린 높이(px)
  private liftGoal = 0;
  private dimKey = '';
  private fading = false; // 별·선·고른 표시가 나타나거나 사라지는 중 — 이때는 화면을 60fps로 그린다
  private marked = false; // 고른 별이 있다. 고른 표시와 이웃 별로 잇는 선은 markShown 만큼 보인다
  private markShown = 0;
  private borderShown = 0; // 고른 나라의 국경선이 보이는 정도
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
  // 별 이름 — 띄우기로 한 별과 그 진하기(wanted), 지금 떠 있는 이름의 진하기(lit)와 화면에서의 자리(named)
  private area: NameArea | null = null;
  private wanted = new Map<string, number>();
  private lit = new Map<string, number>();
  private named: { id: string; x: number; y: number; w: number }[] = [];
  private pickedAt = 0;
  private namedAt = 0;

  // 입력
  private _pts = new Map<number, [number, number]>();
  private _moved = 0;
  private dragTime = 0;
  private spin = 0;
  private frameQueued = false;
  private drawMs = 0; // 그림 하나를 내고 나서 다 그려지기까지 걸리는 시간 어림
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
    const fog = fogRange(this.mode, START_R[this.mode]);
    this._fog = scene.fog = new T.Fog(C.night, fog.near, fog.far); // 거리에 따라 frame 에서 갱신
    this.cam = new T.PerspectiveCamera(50, Math.max(ptW, 1) / Math.max(ptH, 1), 0.1, 100);

    const ren = this.ren = createRenderer(gl);
    ren.setClearColor(0, 0);

    this._dotTex = dotTexture();
    this._glowTex = glowTexture();
    this._ringTex = ringTexture();

    this._sph.r = this._goal.r = START_R[this.mode];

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

    // 우주 배경 — 잔별·은하수 띠·성운. 별자리와 지구본 두 모드가 같은 밤하늘을 쓴다.
    this._sky = makeSky(this._dotTex, Math.max(1, (gl.drawingBufferWidth || ptW) / Math.max(1, ptW)), this._time);
    scene.add(...this._sky.objects);

    // 선택 마커 (링 스프라이트)
    this._marker = new T.Sprite(new T.SpriteMaterial({ map: this._ringTex, color: C.text, transparent: true, opacity: 0.95, depthTest: false }));
    this._marker.visible = false; this._marker.renderOrder = 9;
    scene.add(this._marker);

    this.guides = new GuideLayer(scene, { dot: this._dotTex, glow: this._glowTex, ring: this._ringTex }, Math.max(1, gl.drawingBufferWidth / Math.max(1, ptW)));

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
    this.syncGuides();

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
    const idle = !this._pts.size && !this.birth && !this.guides?.busy && !this._fx.length && !this.fading && now - this._idleAt > 800;
    if (!this.pendingPresentation && idle && now - this.lastFrame < 1000 / 30 - 1) return;
    // iOS EXGL은 제출과 표시가 비동기다. 앞에 낸 그림이 다 그려진 다음에 새로 낸다 — 쌓이면 하늘과 지구본이 손가락보다 늦게 따라오고, 둘을 바꿀 때 밀린 만큼 멈춘다.
    // 그리기가 느릴 때(오래되거나 뜨거워진 기기)는 끝날 즈음까지 건너뛴다. 끝나기를 기다리며 서 있으면 누름과 화면 전환까지 늦어진다.
    if (!this.pendingPresentation && this.frameQueued && now - this.lastFrame < this.drawMs - 4) return;
    try {
      if (this.frameQueued) {
        this.gl.flushEXP?.();
        const done = this.now();
        // 서 있던 시간이 모두 그린 시간은 아니다 — 앱을 벗어나는 순간에 걸리면 돌아올 때까지 서 있게 된다. 그대로 믿으면 그만큼 우주가 멈추므로 SLOW_DRAW 까지만 받아들인다.
        // 기다리지 않았으면 조금씩 줄여, 다시 빨라졌는지 본다
        this.drawMs = done - now > 2 ? Math.min(SLOW_DRAW, done - this.lastFrame) : this.drawMs * 0.9;
        this.frameQueued = false;
      }
      this.frame(this.now());
    } catch (e) {
      if (!this._renderErrLogged) { this._renderErrLogged = true; console.error('[BU render]', e); }
    }
  };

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

  resize(ptW: number, ptH: number) {
    this.ptW = ptW; this.ptH = ptH;
    if (!this.ready) return;
    this.cam.aspect = ptW / ptH; this.cam.updateProjectionMatrix();
    this.ren.setSize(this.gl.drawingBufferWidth, this.gl.drawingBufferHeight, false);
  }

  dispose() {
    if (this.warmup !== undefined) cancelIdleCallback(this.warmup);
    this.setBirth(null);
    this.guides?.clear();
    this.setVisible(false);
    this._country = null;
    this._off.forEach((f) => f()); this._off = [];
    for (const { core, glow } of this.pointMaterials.values()) { core.dispose(); glow.dispose(); }
    this._sky?.dispose();
    this._sky = undefined;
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
    this.guides?.clear();
    if (this._country) {
      this._country = null;
      this._countryBottles = [];
      this.clearCtryBorder();
      this.emitCountry(null);
    }
    this._marker.visible = this.marked = false;
    this._labelKey = '';
    this._labelTick = 0;
    this.wanted.clear(); this.lit.clear(); this.named = [];
    this.cb.onLabels([], v === 'space');
    this._sph.r = this._goal.r = START_R[v];
    this._tgt = [0, 0, 0];
    this._tgtGoal = [0, 0, 0];
    this._env();
    this.buildPoints();
    this.syncGuides();
    this._idleAt = this.now();
  }
  setFocus(id: string) { this._focusId = id || ''; if (this.ready) this.applyFocus(true); }
  setCats(v: string) { this._catsAttr = v; if (this.ready) this.applyCats(); }
  setHidden(v: string) { this._hiddenSet = this.parseCsv(v); if (this.ready) { this.buildPoints(); if (this._country) this.emitCountry(this._country); } }
  setOnly(v: string) { this._onlySet = this.parseOnly(v); if (this.ready) { this.applyCats(); this.applyFocus(false); } }
  setAutoRotate(v: boolean) { this._auto = v; if (!v) this.spin = 0; }
  setStill(v: boolean) { this.still = v; }
  setLift(px: number) { this.liftGoal = px; this._idleAt = this.now(); }
  // 별 이름을 띄워도 되는 자리. null 이면 이름을 모두 거둔다(검색창·필터가 열려 있을 때)
  setNames(area: NameArea | null) { this.area = area; this.pickedAt = 0; }

  // ── 길잡이 별 — 고른 별(anchor) 둘레에 추천을 펼친다. null 이면 접는다 ──
  setGuides(req: GuideRequest | null) { this.guideReq = req; if (this.ready) this.syncGuides(); }
  private syncGuides() {
    const g = this.guides, now = this.now();
    if (!g) return;
    const req = this.mode === 'space' ? this.guideReq : null;
    const star = req && this._byId[req.anchor];
    if (!star || !req.items.length) { g.fold(now); this._idleAt = now; return; }
    if (g.same(req)) { g.refresh(req); this._idleAt = now; return; }
    // 카메라가 다가간 뒤의 화면에서 빈자리를 찾는다
    const cam = this.goalCamera();
    const at = new THREE.Vector3().fromArray(star.fpos);
    const px = (p: THREE.Vector3): [number, number] => [(p.x + 1) * this.ptW / 2, (1 - p.y) * this.ptH / 2];
    const others = this.passing().filter((b) => b.id !== req.anchor)
      .map((b) => new THREE.Vector3().fromArray(b.pos).project(cam)).filter((p) => p.z < 1).map(px); // z≥1 은 카메라 뒤
    g.show(req, at, layoutGuides(req.items.map((x) => x.near), { w: this.ptW, h: this.ptH }, px(at.clone().project(cam)), others), now);
    this._idleAt = now;
  }
  private goalCamera(): THREE.PerspectiveCamera {
    const cam = new THREE.PerspectiveCamera(this.cam.fov, this.cam.aspect, this.cam.near, this.cam.far);
    const { r, th, ph } = this._goal, [x, y, z] = this._tgtGoal, sp = Math.sin(ph);
    cam.position.set(x + r * sp * Math.sin(th), y + r * Math.cos(ph), z + r * sp * Math.cos(th));
    cam.lookAt(x, y, z);
    cam.updateMatrixWorld();
    this.raise(cam, this.liftGoal);
    return cam;
  }
  private raise(cam: THREE.PerspectiveCamera, px: number) {
    if (px > 0) cam.setViewOffset(this.ptW, this.ptH, 0, px, this.ptW, this.ptH);
    else if (cam.view?.enabled) cam.clearViewOffset();
  }
  // 별·연결선·고른 표시를 지금 보일 만큼 칠한다 — 조건에 드는 별은 서서히 나타나고, 빠진 별과 없어진 선은 잦아든다.
  // 추천이 펼쳐진 동안에는 다른 별을 가라앉히고, 날아오는 중인 새 별은 닿을 때까지 숨긴다
  private paint(ms: number) {
    const hide = this.birth?.from && !this._marker.visible ? this.birth.id : '';
    const w = this.guides?.weight ?? 0;
    // 추천을 찾는 동안에는 이웃 별로 잇는 선을 그리지 않는다 — 추천이 뜨면서 바로 사라져 번쩍이는 것처럼 보인다
    const waiting = !!this.guideReq && !this.guideReq.items.length;
    // 태어나는 별은 빛이 퍼질 즈음부터 이웃 별과 이어진다. 추천에서 기록했으면 곧 추천이 펼쳐지므로 잇지 않는다
    const joined = !this.birth ? 1 : this.birth.from ? 0 : Math.max(0, Math.min(1, (this.birth.elapsed / this.birth.duration - 0.5) / 0.3));
    const key = `${w.toFixed(2)}|${this.guides?.shown ?? ''}|${hide}|${waiting}|${joined.toFixed(2)}`;
    if (key === this.dimKey && !this.fading) return;
    this.dimKey = key;
    this.fading = false;
    const step = this.still ? 1 : ms / FADE_MS;
    const toward = (v: number, goal: number) => {
      const next = goal > v ? Math.min(goal, v + step) : Math.max(goal, v - step);
      if (next !== goal) this.fading = true;
      return next;
    };
    const catsOn = this.catsOn(), space = this.mode === 'space';
    for (const c in this._points) {
      const e = this._points[c], col = e.geo.attributes.color as THREE.BufferAttribute;
      let any = false;
      e.bs.forEach((b, i) => {
        const a = e.shown[i] = toward(e.shown[i], this.bVisible(b, catsOn) ? 1 : 0), v = this.guides?.isAnchor(b.id) ? 1 : 1 - 0.7 * w;
        any ||= a > 0;
        col.setXYZW(i, v, v, v, b.id === hide ? 0 : a);
      });
      col.needsUpdate = true;
      e.core.visible = any;
      e.glow.visible = any && !e.unk && space;
    }
    this._catLines = this._catLines.filter((l) => {
      l.shown = toward(l.shown, l.on ? 1 : 0);
      if (!l.on && !l.shown) { this.scene.remove(l.obj); l.obj.geometry.dispose(); l.obj.material.dispose(); return false; }
      l.obj.material.opacity = hide ? 0 : LINE_INK * l.shown * (1 - 0.86 * w);
      return true;
    });
    this.markShown = toward(this.markShown, this.marked ? 1 : 0);
    if (!this.marked && !this.markShown && this._marker.visible) { this._marker.visible = false; this.clearLines(); }
    (this._marker.material as THREE.SpriteMaterial).opacity = 0.95 * (1 - w) * this.markShown;
    for (const l of this._lines) {
      (l.material as THREE.LineBasicMaterial).opacity = l.userData.ink * this.markShown * joined;
      l.visible = joined > 0 && w < 0.3 && !waiting;
    }
    if (this._ctryLines.length) {
      this.borderShown = toward(this.borderShown, 1);
      (this._ctryLines[0].material as THREE.LineBasicMaterial).opacity = 0.9 * this.borderShown;
    }
  }
  // 우주 화면이 보일 때만 렌더 루프가 실제 렌더 수행. 방금 보이게 됐다면 즉시 한 프레임.
  setVisible(v: boolean) {
    if (v === this._visible) return;
    this._visible = v;
    if (v && this.ready) {
      this._idleAt = this.now();
      this.lastFrame = this.drawMs = 0;
      this.frameQueued = false; // 떠나기 전에 낸 그림은 벌써 다 그려졌다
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

  // ── 국가 지오메트리 ────────────────────────────────
  private loadCountries() {
    try {
      this._features = countryFeatures();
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
    return this._features.find((f) => [lon, lon - 360, lon + 360].some((x) => inFeature(f, x, lat))) ?? null;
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
    const mat = new THREE.LineBasicMaterial({ color: C.gold, transparent: true, opacity: 0 });
    this.borderShown = 0; this.fading = true;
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
    this._marker.visible = this.marked = false;
    this.clearLines();
    this.clearCtryBorder();
    if (this.mode === 'globe') this.buildPoints();
    this.emitCountry(null);
    // 닫으면 지구본 전체 뷰로 복귀 — 국가에 확대된 채 남지 않게 카메라 리셋
    this._goal.r = START_R.globe; this._tgtGoal = [0, 0, 0]; this._idleAt = this.now();
  }

  // ── 점·라벨 ─────────────────────────────────────────
  private _dp(b: { pos: number[]; fpos: number[] }) {
    return this.mode === 'space' ? b.fpos : b.pos;
  }

  // _byId = 시드(BU.list) + 시음한 데이터셋 바틀. 데이터셋 바틀도 별자리에서 클릭·마커·포커스가 되도록
  // 좌표를 계산해 넣는다(seed에 없는 id라 이게 없으면 클릭해도 마커/상세가 안 뜸 — 버그 수정).
  private syncById() {
    this._byId = {};
    BU.list.forEach((b) => { this._byId[b.id] = b; });
    BU.tastedList().forEach((r) => {
      if (this._byId[r.id]) return;
      const fpos = flavorPos(r.id, r.cl, r.fpos);
      const feat = r.iso ? this._featById[r.iso] : null;
      const pos = feat ? globePos(r.id, feat, r.rg) : fpos;
      this._byId[r.id] = {
        id: r.id, names: r, get ko() { return displayName(r); }, en: '', cat: r.cat, cl: r.cl, abv: r.abv ?? 0,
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
        pos: globePos(d.id, f, d.rg),
      }));
      // 내 시음 바틀이 데이터셋 슬라이스(PIN_CAP=600) 밖이거나 데이터셋에 아예 없어도(웹검색·직접등록 user:*)
      // 그 나라를 열면 핀으로 보이도록 병합한다. 슬라이스에 이미 있으면 중복 제외, 내 바틀은 라벨 표시로 구분.
      const have = new Set(pins.map((p) => p.id));
      BU.tastedList().forEach((r) => {
        if (r.iso !== f.id || have.has(r.id)) return;
        pins.push({
          id: r.id, cat: r.cat, cl: r.cl, ko: r.n, lbl: true,
          pos: globePos(r.id, f, r.rg),
        });
      });
      return pins;
    }
    // 별자리 — 시음한 바틀(시드+데이터셋)만 별로
    return BU.tastedList().map((r) => {
      const pos = this._byId[r.id]?.fpos ?? flavorPos(r.id, r.cl, r.fpos);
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
    const was = new Map<string, number>(); // 떠 있던 별은 보이던 만큼에서 이어 간다. 새로 놓이는 별은 서서히 나타난다
    for (const c in this._points) {
      const e = this._points[c];
      e.bs.forEach((b, i) => was.set(b.id, e.shown[i]));
      this.scene.remove(e.core); this.scene.remove(e.glow);
      e.geo.dispose();
    }
    this._points = {};
    const catsOn = this.catsOn();
    const groups: Record<string, PointB[]> = {};
    const source = this.currentSource();
    source.forEach((b) => {
      if (this._hiddenSet.has(b.id)) return;
      // 필터에 걸리지 않는 별도 모두 만들어 둔다 — 보이는 정도는 paint 가 별마다 바꿔, 껐다 켜도 서서히 돌아온다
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
      geo.setAttribute('color', new T.BufferAttribute(new Float32Array(bs.length * 4).fill(1), 4)); // 밝기·투명도(paint)
      const sz = this.mode === 'globe' ? 0.2 : 0.34;
      let materials = this.pointMaterials.get(key);
      if (!materials) {
        materials = {
          core: new T.PointsMaterial({ map: this._dotTex, alphaTest: 0.4, transparent: true, vertexColors: true }),
          glow: new T.PointsMaterial({ size: 1.05, map: this._glowTex, transparent: true, color: neonHex, depthWrite: false, blending: T.AdditiveBlending, vertexColors: true }),
        };
        this.pointMaterials.set(key, materials);
      }
      const core = new T.Points(geo, materials.core);
      const glow = new T.Points(geo, materials.glow);
      glow.renderOrder = 1;
      core.userData = { cat: unk ? null : key, ids: bs.map((b) => b.id) };
      this.scene.add(glow); this.scene.add(core);
      const shown = Float32Array.from(bs, (b) => (this.pendingPresentation ? Number(this.bVisible(b, catsOn)) : was.get(b.id) ?? 0));
      this._points[key] = { core, glow, geo, bs, unk, base: new T.Color(baseHex), neon: new T.Color(neonHex), sz, shown };
    });
    this._labels = source.map((b) => ({ b, v: new THREE.Vector3() }));
    this.dimKey = '';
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
    }
  }

  private _env() {
    this._globe.visible = this.mode === 'globe';
  }

  setBirth(request: { id: string; first: boolean; guide?: boolean } | null) {
    if (this.birth) {
      const { dust, halo, ring } = this.birth;
      this.scene.remove(dust, halo, ring);
      dust.geometry.dispose();
      dust.material.dispose();
      halo.material.dispose();
      ring.material.dispose();
      this.birth = null;
    }
    if (!request || !this.ready || !this._byId[request.id]) return;
    this.setMode('space');
    this.applyFocus(true);
    this._goal.r = 8.5;
    // 길잡이 별에서 기록했으면 화면을 자르지 않고, 추천 자리의 빛을 따라 새 별 쪽으로 옮겨 간다
    const at = request.guide ? this.guides?.worldOf(request.id) ?? null : null;
    const from = at && { at, th: this._sph.th, ph: this._sph.ph, tgt: [...this._tgt] as [number, number, number] };
    if (!from) {
      this._sph = { ...this._goal };
      this._tgt = [...this._tgtGoal];
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(96 * 3), 3));
    const opts = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending };
    const dust = new THREE.Points(geo, new THREE.PointsMaterial({ ...opts, map: this._dotTex, color: C.gold, size: 0.066 }));
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ ...opts, map: this._glowTex, color: C.gold }));
    const ring = new THREE.Sprite(new THREE.SpriteMaterial({ ...opts, map: this._ringTex, color: C.accent800 }));
    dust.frustumCulled = false;
    this.scene.add(dust, halo, ring);
    this.birth = { lastFrame: null, elapsed: 0, duration: from ? FLIGHT_MS : birthDuration(request.first), dust, halo, ring, id: request.id, from };
  }

  // 날아가는 빛과 같은 빠르기로 카메라를 옮긴다 — 먼저 돌아가 버리면 빛이 화면 밖으로 나갔다가 들어온다
  private followLight() {
    const b = this.birth;
    if (!b?.from) return;
    const { th, ph, tgt } = b.from, k = flight(b.elapsed / b.duration).along;
    this._sph.th = th + (this._goal.th - th) * k;
    this._sph.ph = ph + (this._goal.ph - ph) * k;
    this._tgt = tgt.map((v, i) => v + (this._tgtGoal[i] - v) * k) as [number, number, number];
  }

  private animateBirth(t: number) {
    if (!this.birth) return 0;
    // Limit cold texture uploads and dropped frames to one short step.
    this.birth.elapsed += Math.min(90, t - (this.birth.lastFrame ?? t));
    this.birth.lastFrame = t;
    const { elapsed, duration, dust, halo, ring, from } = this.birth;
    const p = elapsed / duration;
    if (p >= 1) { this.setBirth(null); this.cb.onBirthEnd(); return 0; }
    const star = this._marker.position;
    const pos = dust.geometry.attributes.position, buf = pos.array as Float32Array;
    pos.needsUpdate = true;
    if (from) {
      const fly = flight(p), a = from.at.toArray(), b = star.toArray();
      ring.position.copy(star);
      halo.position.fromArray(flightPoint(a, b, fly.along));
      if (fly.release > 0) { dust.position.copy(star); moveDust(buf, 1.1 * fly.release, p); }
      else { dust.position.set(0, 0, 0); moveTail(buf, a, b, fly.q); }
      dust.material.opacity = fly.release > 0 ? (1 - fly.release) ** 2 : Math.min(1, fly.q * 7);
      halo.scale.setScalar(fly.size);
      halo.material.opacity = fly.glow;
      ring.scale.setScalar(0.32 + 2.2 * fly.release);
      ring.material.opacity = fly.release > 0 ? (1 - fly.release) ** 2 : 0;
      this._marker.visible = fly.along >= 1;
      return 0;
    }
    const f = birthFrame(p);
    for (const obj of [dust, halo, ring]) obj.position.copy(star);
    moveDust(buf, f.radius, p);
    dust.material.opacity = f.opacity;
    halo.scale.setScalar(1.2 + 3 * f.glow);
    halo.material.opacity = f.glow;
    ring.scale.setScalar(0.32 + 3 * f.ring);
    ring.material.opacity = f.ring > 0 ? f.opacity : 0;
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

  // 주종·필터가 바뀌면 — 보이고 안 보이고는 paint 가 별마다 서서히 바꾼다
  private applyCats() {
    this.fading = true;
    const visible = this.passing();
    this.singleStar = this.mode === 'space' && visible.length === 1 ? visible[0] : null;
    this.pairCenter = null;
    if (this.mode === 'space' && visible.length === 2) {
      const [a, b] = visible;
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

  // 같은 주종의 별을 잇는 선. 그대로인 선은 두고, 새 선은 나타나며 없어진 선은 잦아든다(paint)
  private buildCategoryLines() {
    const want = new Map<string, { bs: PointB[]; color: THREE.Color }>();
    if (this.mode === 'space' && this._showCatLines) {
      const catsOn = this.catsOn();
      for (const cat in this._points) {
        const bs = this._points[cat].bs.filter((b) => this.bVisible(b, catsOn));
        if (bs.length > 1) want.set(cat + bs.map((b) => b.id + b.pos.map((v) => v.toFixed(2))).join(), { bs, color: this._points[cat].neon });
      }
    }
    for (const l of this._catLines) { l.on = want.delete(l.key); if (!l.on && this.pendingPresentation) l.shown = 0; }
    for (const [key, { bs, color }] of want) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(constellationSegments(bs.map((b) => b.pos)), 3));
      const obj = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, linewidth: 2 }));
      this.scene.add(obj);
      this._catLines.push({ key, obj, shown: this.pendingPresentation ? 1 : 0, on: true });
    }
    this.fading = true;
  }

  // 지금 조건에 드는 별(핀) — 연결선·이웃·누르기·카메라의 중심은 이것만 본다
  private passing(): PointB[] {
    const catsOn = this.catsOn();
    return Object.values(this._points).flatMap((e) => e.bs).filter((b) => this.bVisible(b, catsOn));
  }

  private applyFocus(tween: boolean) {
    const b = this._byId[this._focusId];
    this.fading = true;
    if (!b) { this.marked = false; this._tgtGoal = this.skyCenter(); return; } // 고른 표시와 선은 잦아든 뒤에 치운다
    this.clearLines();
    const space = this.mode === 'space';
    if (!space && b.country && this._featById[b.country] && (!this._country || this._country.id !== b.country)) {
      this.selectCountry(this._featById[b.country], true);
    }
    const dp = this._dp(b), at = this._marker.position;
    if (!this.marked || at.x !== dp[0] || at.y !== dp[1] || at.z !== dp[2]) this.markShown = 0;
    this._marker.visible = this.marked = true;
    at.set(dp[0], dp[1], dp[2]);
    (this._marker.material as THREE.SpriteMaterial).color.set(this.pinInk(b));
    const RR = this._GR + 0.02; // 핀(표면+0.015) 바로 위 — 아크가 지도에 붙어 보이도록 (기존 +0.07은 떠 보였음)
    const catsOn = this.catsOn();
    const mkArc = (a: number[], c: number[], mat: THREE.LineBasicMaterial) => {
      const na = new THREE.Vector3(a[0], a[1], a[2]).normalize();
      const nc = new THREE.Vector3(c[0], c[1], c[2]).normalize();
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 24; i++) pts.push(na.clone().lerp(nc, i / 24).normalize().multiplyScalar(RR));
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
      line.userData.ink = mat.opacity;
      this.scene.add(line); this._lines.push(line);
    };
    const mkLine = (a: number[], c: number[], mat: THREE.LineBasicMaterial) => {
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(a[0], a[1], a[2]), new THREE.Vector3(c[0], c[1], c[2])]), mat);
      line.userData.ink = mat.opacity;
      this.scene.add(line); this._lines.push(line);
    };
    const rendered = new Set(this.passing().map((v) => v.id));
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
      if (this._pinch) this._goal.r = clampZoom(this.mode, this._goal.r * (this._pinch / d));
      this._pinch = d;
      const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
      // 지구본은 확대·축소해도 늘 화면 가운데에 둔다 — 두 손가락 이동은 별자리에서만 쓴다
      if (this._cent && this.mode === 'space') this.pan(cx - this._cent[0], cy - this._cent[1]);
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
    // 별자리 — 길잡이 별이 먼저, 그다음 시음한 별
    const guide = this.guides?.pick(px, py, this.cam, this.ptW, this.ptH);
    if (guide) { bus.emit('guide-select', { id: guide }); return; }
    // 떠 있는 이름도 그 별과 같은 버튼으로 본다
    const name = this.named.find((n) => Math.abs(px - n.x) <= n.w / 2 + 8 && py - n.y >= -40 && py - n.y <= -8);
    if (name) { bus.emit('bottle-select', { id: name.id }); return; }
    (this._ray.params.Points as { threshold: number }).threshold = 0.3;
    const objs = Object.values(this._points).map((e) => e.core).filter((core) => core.visible), seen = new Set(this.passing().map((b) => b.id));
    const id = this._ray.intersectObjects(objs, false).map((hit) => (hit.object.userData.ids as string[])[hit.index as number]).find((x) => seen.has(x)) ?? null;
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
    this._time.value = (t / 1000) % 3600;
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
    if (!this._pts.size && this._auto && !(this.mode === 'globe' && this._country) && !this.guides?.anchor && t - this._idleAt > 2600) gl.th += 0.0011 * dt;
    const rotate = 1 - 0.86 ** dt;
    s.r += (gl.r - s.r) * (1 - 0.92 ** dt);
    s.th += (gl.th - s.th) * rotate;
    s.ph += (gl.ph - s.ph) * rotate;
    for (let i = 0; i < 3; i++) this._tgt[i] += (this._tgtGoal[i] - this._tgt[i]) * (1 - 0.93 ** dt);
    const zoom = this.animateBirth(t);
    this.followLight();
    const sp = Math.sin(s.ph);
    const distance = s.r * (1 - 0.16 * zoom);
    this.cam.position.set(
      this._tgt[0] + distance * sp * Math.sin(s.th),
      this._tgt[1] + distance * Math.cos(s.ph),
      this._tgt[2] + distance * sp * Math.cos(s.th),
    );
    this.cam.lookAt(this._tgt[0], this._tgt[1], this._tgt[2]);
    this.cam.updateMatrixWorld(); // 이름을 이번에 그리는 별의 자리에 놓는다
    if (this.lift !== this.liftGoal) {
      this.lift += (this.liftGoal - this.lift) * rotate;
      if (Math.abs(this.liftGoal - this.lift) < 0.3) this.lift = this.liftGoal;
      this.raise(this.cam, this.lift);
    }

    Object.assign(this._fog, fogRange(this.mode, s.r));
    // 배경은 바라보는 중심을 따라가 별자리를 옮겨도 카메라가 별·성운 사이로 들어가지 않는다
    const sky = backdropScale(s.r);
    for (const o of this._sky?.objects ?? []) {
      o.position.set(this._tgt[0], this._tgt[1], this._tgt[2]);
      o.scale.setScalar(sky);
    }

    const df = Math.min(1, s.r / 9);
    if (this.mode === 'globe') {
      const psz = Math.max(0.05, Math.min(0.22, (0.055 * s.r) / 3.35)); // 국가 확대 시 핀이 더 잘 보이게 살짝 키움
      for (const pk in this._points) (this._points[pk].core.material as THREE.PointsMaterial).size = psz;
    }
    if (this._marker.visible) { const k = (0.5 + 0.07 * Math.sin(t * 0.005)) * df * (1 + 0.7 * (1 - this.markShown) ** 2); this._marker.scale.set(k, k, 1); }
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

    this.guides?.update(t, this.cam, this.ptH, this.still);
    this.paint(dt / 0.06);
    if (this.mode === 'space') this.starNames(t); else this.pinNames();
    // Rebind the view framebuffer after the native drawable has been presented.
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
    if (this._globe.visible) this.updateOutline();
    this.ren.render(this.scene, this.cam);
    if (this._frameCount === 1) console.log('[BU] first render done, calling endFrameEXP');
    this.gl.endFrameEXP();
    this.frameQueued = Platform.OS === 'ios' && !this.pendingPresentation;
    if (this.pendingPresentation) {
      // 새 장면이 렌더버퍼에 반영된 뒤 전환을 마친다.
      this.gl.flushEXP?.();
      this.pendingPresentation = false;
      this.presentationTicks = 2;
    }
  }

  // 이름표는 2D 오버레이(UniverseView)가 그린다. 달라진 것이 있을 때만 알린다
  private tell(out: LabelOut[], space: boolean) {
    const key = out.map((l) => `${l.id}${l.text}${Math.round(l.x * 2)},${Math.round(l.y * 2)},${Math.round((l.o ?? 1) * 24)}${l.kind ?? ''}${l.on ? '+' : ''}`).join('|');
    if (key === this._labelKey) return;
    this._labelKey = key;
    this.cb.onLabels(out, space);
  }

  // 별 이름 — 고른 별이 있으면 그 별만, 가까이 다가가면 보이는 별을 모두, 멀리서 볼 때는 바라보는 곳에 가까운 몇 개만.
  // 고르기는 띄엄띄엄 하고 자리와 진하기는 그릴 때마다 맞춰, 이름이 별에 붙어 다니며 서서히 바뀐다
  private starNames(t: number) {
    const { cam, ptW: w, ptH: h } = this;
    const guides = this.guides?.labels(cam, w, h) ?? [];
    // 추천이 펼쳐지면 고른 별의 이름만 남기고, 별 위에서 아래로 옮긴다(옮기는 사이에는 흐려졌다 다시 또렷해진다)
    const anchor = this.guides?.shown || null, w0 = this.guides?.open ?? 0;
    if (t - this.pickedAt >= NAME_PICK) { this.pickedAt = t; this.wanted = this.wantedNames(anchor); }
    const ms = Math.min(100, t - this.namedAt), out: LabelOut[] = [];
    this.namedAt = t;
    this.named = [];
    for (const id of new Set([...this.wanted.keys(), ...this.lit.keys()])) {
      const b = this._byId[id];
      if (!b) { this.lit.delete(id); continue; }
      const v = this.nameAt.fromArray(b.fpos).project(cam), behind = v.z >= 1;
      // 화면을 벗어난 별은 이름도 거둔다 — 이름은 화면 안에 들어오게 당겨 놓으므로, 그대로 두면 별 없이 이름만 가장자리에 남는다
      const goal = behind || Math.abs(v.x) > 1 || Math.abs(v.y) > 1 ? 0 : this.wanted.get(id) ?? 0, was = this.lit.get(id) ?? 0;
      const o = this.still ? goal : goal > was ? Math.min(goal, was + ms / NAME_IN) : Math.max(goal, was - ms / NAME_OUT);
      if (!o) { this.lit.delete(id); continue; }
      this.lit.set(id, o);
      if (behind) continue;
      const text = displayName(BU.getTasted(id) ?? b.names), width = nameWidth(text), y = (1 - v.y) * h / 2, x = (v.x + 1) * w / 2;
      if (id === anchor) { out.push({ id, text, x, y, kind: w0 > 0.5 ? 'anchor' : undefined, o: Math.abs(w0 - 0.5) * 2 * o }); continue; }
      const at = { id, x: nameX(x, width, w), y, w: width };
      if (goal && o > 0.4) this.named.push(at);
      out.push({ id, text, x: at.x, y, o });
    }
    // 글자도 넣는다 — 별이 멈춰 있을 때 앱 언어를 바꿔도 라벨이 바뀌게
    for (const g of guides) out.push({ ...g, kind: 'guide' });
    if (out.length > 8 && this._labelTick++ % 2) return; // 이름이 많으면 두 번에 한 번만 옮긴다
    this.tell(out, true);
  }
  private nameAt = new THREE.Vector3();
  private viewProj = new THREE.Matrix4();
  private wantedNames(anchor: string | null): Map<string, number> {
    const out = new Map<string, number>(), catsOn = this.catsOn(), { ptW: w, ptH: h } = this;
    const pinned = anchor ?? (this.singleStar?.id || this._focusId);
    // 새 별이 태어나는 동안과 추천을 찾아 펼치는 동안에는 없던 이름을 새로 띄우지 않는다 — 곧 별 아래에 놓일 이름이라, 별 위에 떴다가 바로 내려가는 것처럼 보인다
    const soon = !this.lit.has(pinned) && (!this.area || (!!this.guideReq && (this.guides?.open ?? 0) <= 0.5));
    if (pinned && !soon && (anchor || this._labels.some(({ b }) => b.id === pinned && this.bVisible(b, catsOn)))) out.set(pinned, 1);
    const close = this._sph.r < CLOSE_UP;
    if (anchor || !this.area || (this._focusId && !close)) return out;
    const m = this.viewProj.multiplyMatrices(this.cam.projectionMatrix, this.cam.matrixWorldInverse).elements, stars: StarAt[] = [];
    for (const { b } of this._labels) {
      if (b.id === pinned || !this.bVisible(b, catsOn)) continue;
      const [x, y, z] = b.pos, far = m[3] * x + m[7] * y + m[11] * z + m[15]; // 카메라가 보는 쪽으로 떨어진 거리
      if (far < 0.5) continue;
      stars.push({
        id: b.id, far, text: displayName(BU.getTasted(b.id) ?? { n: b.ko }),
        x: ((m[0] * x + m[4] * y + m[8] * z + m[12]) / far + 1) * w / 2, y: (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / far) * h / 2,
      });
    }
    for (const { id, o } of pickNames(stars, { w, h }, this.area, close ? 30 : NEAR_NAMES, new Set(this.lit.keys()))) out.set(id, close ? 1 : o);
    return out;
  }

  // 고른 나라의 핀 이름. 마시지 않은 술은 ???
  private pinNames() {
    if (!this._country || (this._pts.size && this._moved >= 7)) { this.tell([], false); return; }
    if (this._labelTick++ % 2) return;
    const { cam, ptW: w, ptH: h } = this, catsOn = this.catsOn(), camN = cam.position.clone().normalize(), out: LabelOut[] = [];
    for (const { b, v } of this._labels) {
      if (out.length >= 30) break; // 핀이 많은 나라에서 이름이 너무 빽빽하지 않게
      if (!this.bVisible(b, catsOn)) continue;
      v.fromArray(b.pos);
      if (v.dot(camN) <= 0.06 * v.length()) continue; // 지구 뒤편
      v.project(cam);
      if (v.z >= 1) continue;
      const x = (v.x + 1) * w / 2, y = (1 - v.y) * h / 2;
      if (out.some((p) => Math.abs(p.x - x) < 52 && Math.abs(p.y - y) < 15)) continue;
      out.push({ id: b.id, text: BU.drunk.has(b.id) ? displayName(BU.getTasted(b.id) ?? { n: b.ko }) : '???', x, y });
    }
    this.tell(out, false);
  }
}
