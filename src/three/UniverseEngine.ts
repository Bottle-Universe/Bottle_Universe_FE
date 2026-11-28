// UniverseEngine — universe-3d.js(three.js 웹컴포넌트)를 expo-gl/expo-three로 이식한 코어.
// 향미 우주(밤하늘 큐브) ↔ 국가 원산지 지구본, 전환 시 점들이 1초간 모프.
import * as THREE from 'three';
import { ExpoWebGLRenderingContext } from 'expo-gl';
import { feature as topoFeature } from 'topojson-client';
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

const PAPER = 0xf3f2f2, NIGHT = 0x0b0e1a; // NIGHT = 인디고 나이트 우주 배경
const NEON: Record<string, string> = { sake: '#7dd8e8', wine: '#e57fae', beer: '#f0c96a', whisky: '#eef0fa' };
const GINK: Record<string, string> = { sake: '#0088b0', wine: '#d6006c', beer: '#a87f00', whisky: '#8a4517' };
const UNK_INK = '#201e1d';

export interface LabelOut { id: string; text: string; x: number; y: number }
export interface EngineCallbacks {
  onLabels: (labels: LabelOut[], darkInk: boolean) => void;
}

// 렌더 포인트 — 별자리(시음 레코드) / 지구본(데이터셋 국가 바틀) 공통 경량 표현
interface PointB { id: string; cat: string; cl: string; pos: number[]; fpos: number[]; lbl: boolean; ko: string }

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
  private _m = 1; private _mGoal = 1; // 1=우주, 0=지구본
  private _auto = true;
  private _focusId = '';
  private _focusB: Bottle | null = null;
  private _catsAttr = '';
  private _hiddenSet = new Set<string>();
  private _onlySet: Set<string> | null = null;
  private _neon = NEON;
  private _inkDark: boolean | null = null;
  private _visible = true; // 우주 화면 표시 여부 (렌더 게이팅)
  private _showCatLines = false;

  // 씬 객체
  private _points: Record<string, PointGroup> = {};
  private _grpGlobe = false;
  private _byId: Record<string, Bottle> = {};
  private _globe!: THREE.Group;
  private _globeMesh!: THREE.Mesh;
  private _GR = 2.2;
  private _map!: MapTexture;
  private _spark!: THREE.Points;
  private _sparkMat!: THREE.PointsMaterial;
  private _marker!: THREE.Sprite;
  private _dotTex!: THREE.Texture;
  private _glowTex!: THREE.Texture;
  private _ringTex!: THREE.Texture;
  private _lines: THREE.Line[] = [];
  private _catLines: THREE.Line[] = [];
  private _ctryLines: THREE.Line[] = [];
  private _fx: { s: THREE.Sprite; t0: number; dur: number }[] = [];
  private _ray!: THREE.Raycaster;

  // 국가
  private _features: Feature[] | null = null;
  private _featById: Record<string, Feature> = {};
  private _lastDrunk: Record<string, number> = {}; // 국가별 시음 수 스냅샷 — 변경분만 지도 리페인트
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
  private _pinch: number | null = null;
  private _cent: [number, number] | null = null;

  // 버스 해제
  private _off: (() => void)[] = [];
  private _renderErrLogged = false;

  constructor(cb: EngineCallbacks, initial: { mode: 'space' | 'globe'; focusId: string; cats: string; hiddenIds: string; onlyIds: string; autoRotate: boolean; showCatLines?: boolean }) {
    this.cb = cb;
    this._mGoal = initial.mode === 'globe' ? 0 : 1;
    this._m = this._mGoal;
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

    // ── expo-gl 네이티브 컨텍스트 패치 ─────────────────────────────
    // 네이티브 expo-gl은 브라우저 전용 WebGL API 일부를 미구현.
    // Three.js r163+이 초기화 중 이를 접근하면 조용히 실패 → 흰화면·무로그.
    const glAny = gl as unknown as Record<string, unknown>;

    // gl.canvas — Three.js WebGLState.reset()이 gl.canvas.width/height를 읽음.
    // 네이티브에는 canvas 프로퍼티가 없으므로 drawingBuffer 크기를 반환하는 getter 추가.
    if (!glAny['canvas']) {
      Object.defineProperty(glAny, 'canvas', {
        configurable: true,
        get: () => ({ width: (gl as ExpoWebGLRenderingContext).drawingBufferWidth, height: (gl as ExpoWebGLRenderingContext).drawingBufferHeight }),
      });
    }

    // gl.getContextAttributes — Three.js 생성자가 alpha 여부를 읽음.
    // 없거나 null 반환 시 ".alpha" 접근에서 TypeError → 렌더러 생성 실패.
    if (typeof glAny['getContextAttributes'] !== 'function') {
      glAny['getContextAttributes'] = () => ({ alpha: true, depth: true, stencil: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false });
    }

    const T = THREE;
    const scene = (this.scene = new T.Scene());
    this._paperC = new T.Color(PAPER); this._nightC = new T.Color(NIGHT);
    this._bgc = new T.Color(PAPER);
    scene.background = this._bgc;
    scene.fog = new T.Fog(PAPER, 11, 32);
    (scene.fog as THREE.Fog).color = this._bgc;
    this.cam = new T.PerspectiveCamera(50, Math.max(ptW, 1) / Math.max(ptH, 1), 0.1, 100);

    // 캔버스 심 — Three.js가 필요로 하는 최소 인터페이스 제공.
    // updateStyle=false로 style 접근은 생략; getContext는 context 직접 전달로 불필요.
    const canvasShim = {
      width: gl.drawingBufferWidth,
      height: gl.drawingBufferHeight,
      style: {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
      clientWidth: gl.drawingBufferWidth,
      clientHeight: gl.drawingBufferHeight,
    } as unknown as HTMLCanvasElement;

    console.log('[BU] creating WebGLRenderer, hasGetContextAttrs=', typeof (gl as unknown as Record<string,unknown>)['getContextAttributes'], 'hasCanvas=', !!(gl as unknown as Record<string,unknown>)['canvas']);
    // Three.js r163+은 `context instanceof WebGLRenderingContext`이면 WebGL1로 간주해 throw한다.
    // expo-gl 네이티브 컨텍스트는 클래스명이 WebGLRenderingContext이지만 실제로는 OpenGL ES 3.0(=WebGL2 상당)이다.
    // 따라서 렌더러 생성 순간에만 전역 WebGLRenderingContext를 가려 이 오탐 검사를 통과시킨다. (three는 WebGL2RenderingContext를 참조하지 않음)
    const glGlobal = globalThis as unknown as { WebGLRenderingContext?: unknown };
    const savedWGLRC = glGlobal.WebGLRenderingContext;
    glGlobal.WebGLRenderingContext = undefined;
    let ren: THREE.WebGLRenderer;
    try {
      ren = this.ren = new THREE.WebGLRenderer({
        canvas: canvasShim,
        context: gl as unknown as WebGL2RenderingContext,
        antialias: false,
      });
    } finally {
      glGlobal.WebGLRenderingContext = savedWGLRC;
    }
    console.log('[BU] WebGLRenderer created OK');
    // updateStyle=false — 웹에서 three가 캔버스 CSS 크기를 물리 픽셀(DPR배)로 덮어써 반쪽/찌그러짐 나는 것 방지
    ren.setSize(gl.drawingBufferWidth, gl.drawingBufferHeight, false);
    ren.setClearColor(this._bgc);

    this._dotTex = dotTexture();
    this._glowTex = glowTexture();
    this._ringTex = ringTexture();

    this.syncById();

    this._m = this._mGoal;
    this._sph.r = this._goal.r = this._m > 0.5 ? 13.2 : 10.5;
    this.buildPoints();

    // 중앙 코어 구 — 국가 단위 지구본
    const globe = new T.Group();
    const GR = this._GR;
    this._map = new MapTexture();
    this._globeMesh = new T.Mesh(new T.SphereGeometry(GR, 128, 96), new T.MeshBasicMaterial({ map: this._map.tex }));
    this._map.bind(this._globeMesh.material as THREE.MeshBasicMaterial); // paint마다 텍스처 재바인딩(웹 업로드 보장)
    globe.add(this._globeMesh);
    globe.add(new T.Mesh(new T.SphereGeometry(GR * 1.02, 48, 32), new T.MeshBasicMaterial({ color: 0xa9a5a5, side: T.BackSide })));
    const gratMat = new T.LineBasicMaterial({ color: 0xbab6b6, transparent: true, opacity: 0.5 });
    const eqMat = new T.LineBasicMaterial({ color: 0x0088b0, transparent: true, opacity: 0.55 });
    const circleGeo = (fn: (a: number) => THREE.Vector3) => {
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 72; i++) pts.push(fn((i / 72) * Math.PI * 2));
      return new T.BufferGeometry().setFromPoints(pts);
    };
    for (let la = -60; la <= 60; la += 30) {
      const ph = (la * Math.PI) / 180, y = GR * Math.sin(ph), rc = GR * Math.cos(ph);
      globe.add(new T.Line(circleGeo((a) => new T.Vector3(rc * Math.cos(a) * 1.001, y, rc * Math.sin(a) * 1.001)), la === 0 ? eqMat : gratMat));
    }
    for (let lo = 0; lo < 180; lo += 30) {
      const lr = (lo * Math.PI) / 180;
      globe.add(new T.Line(circleGeo((a) => new T.Vector3(GR * Math.sin(a) * Math.cos(lr) * 1.001, GR * Math.cos(a) * 1.001, GR * Math.sin(a) * Math.sin(lr) * 1.001)), gratMat));
    }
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

    // 선택 마커 (링 스프라이트)
    this._marker = new T.Sprite(new T.SpriteMaterial({ map: this._ringTex, color: 0x201e1d, transparent: true, opacity: 0.95, depthTest: false }));
    this._marker.visible = false; this._marker.renderOrder = 9;
    scene.add(this._marker);

    this._ray = new T.Raycaster();
    (this._ray.params.Points as { threshold: number }).threshold = 0.3;

    this.loadCountries();

    this.buildLabels();
    this.ready = true;
    this._env();
    this.applyCats();
    this.applyFocus(false);

    // 버스 구독
    this._off.push(bus.on('bu-data-updated', () => {
      this.syncById();
      this.buildLabels(); this.buildPoints();
      // 지도 색칠은 바뀐 국가만 증분 리페인트(고해상도 전체 paint는 등록마다 프리즈라 회피).
      // 많이 바뀌면(계정 로드 등) 전체 paint로 폴백.
      if (this._features) {
        const cur = BU.drunkByCountry();
        const changed: string[] = [];
        for (const iso in cur) if (cur[iso] !== (this._lastDrunk[iso] || 0)) changed.push(iso);
        for (const iso in this._lastDrunk) if (this._lastDrunk[iso] && !(iso in cur)) changed.push(iso);
        if (changed.length > 4) {
          this._map.paint(this._features, this.mapStats());
        } else if (changed.length > 0) {
          const stats = this.mapStats();
          this._map.repaintSome(changed.filter((iso) => this._featById[iso]).map((iso) => ({ f: this._featById[iso], stat: stats[iso] })));
        }
        this._lastDrunk = cur;
      }
      if (this._country) this.emitCountry(this._country);
    }));
    // 도감 국가 요약이 서버 값으로 바뀌면 지도 전체를 다시 칠하고 선택 국가 정보를 갱신
    this._off.push(bus.on('bu-atlas-updated', () => {
      if (this._features) this._map.paint(this._features, this.mapStats());
      if (this._country) this.emitCountry(this._country);
    }));
    this._off.push(bus.on('bu-pulse', ({ id }) => this.reveal(id)));
    this._off.push(bus.on('bu-country-clear', () => this.deselectCountry()));

    this._idleAt = this.now();
    const loop = () => {
      this.raf = requestAnimationFrame(loop);
      // 우주 화면이 보일 때만 렌더 — 스캐너/과제/계정 탭에선 뒤에서 헛도는 비용 제거
      if (this._visible) { try { this.frame(this.now()); } catch (e) { if (!this._renderErrLogged) { this._renderErrLogged = true; console.error('[BU render]', e); } } }
    };
    this.raf = requestAnimationFrame(loop);
  }

  private _paperC!: THREE.Color; private _nightC!: THREE.Color; private _bgc!: THREE.Color;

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
    if (this.raf) { cancelAnimationFrame(this.raf); this.raf = null; }
    this._off.forEach((f) => f()); this._off = [];
    this.ready = false;
  }

  // ── props 세터 (attributeChangedCallback 시맨틱) ─────────
  setMode(v: 'space' | 'globe') {
    const g = v === 'globe' ? 0 : 1;
    if (g === this._mGoal) return;
    this._mGoal = g;
    if (!this.ready) { this._m = g; return; }
    this.clearLines();
    // 국가 선택/모드 전환은 지도 색을 바꾸지 않음 — 재-paint 불필요(초기화·시음 변경 때만 paint)
    if (g === 1) {
      if (this._country) { this._country = null; this.clearCtryBorder(); this.emitCountry(null); }
      this.buildPoints();
      this._goal.r = 13.2;
    } else {
      if (this._focusB && this._focusB.country && this._featById[this._focusB.country]) {
        this._country = this._featById[this._focusB.country];
        this.drawCtryBorder(this._country); this.emitCountry(this._country);
        this._goal.r = this._country.fit;
      } else this._goal.r = 10.5;
    }
    this.syncLabels();
    this._tgtGoal = [0, 0, 0];
    this._idleAt = this.now();
  }
  setFocus(id: string) { this._focusId = id || ''; if (this.ready) this.applyFocus(true); }
  setCats(v: string) { if (!this.ready) { this._catsAttr = v; return; } this._catsAttr = v; if (this._grpGlobe) this.buildPoints(); else this.applyCats(); }
  setHidden(v: string) { this._hiddenSet = this.parseCsv(v); if (this.ready) { this.buildPoints(); this._map.paint(this._features, this.mapStats()); if (this._country) this.emitCountry(this._country); } }
  setOnly(v: string) { this._onlySet = this.parseOnly(v); if (this.ready) { this.buildPoints(); this.applyFocus(false); } }
  setAutoRotate(v: boolean) { this._auto = v; }
  // 우주 화면이 보일 때만 렌더 루프가 실제 렌더 수행. 방금 보이게 됐다면 즉시 한 프레임.
  setVisible(v: boolean) {
    if (v === this._visible) return;
    this._visible = v;
    if (v && this.ready) { this._idleAt = this.now(); try { this.frame(this.now()); } catch (e) { /* 다음 루프에서 로깅됨 */ } }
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
  private minR() { return this._mGoal === 0 ? 3.2 : 4.8; }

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
      this._map.paint(this._features, this.mapStats());
      this._lastDrunk = BU.drunkByCountry(); // 초기 페인트 기준 스냅샷 (이후 변경분만 증분 리페인트)
      // 초기 모드가 지구본 + 포커스가 이미 있던 경우 국가 동기화
      if (this._mGoal === 0 && this._focusB && this._focusB.country && this._featById[this._focusB.country] && !this._country) {
        this._country = this._featById[this._focusB.country];
        this._map.paint(this._features, this.mapStats()); this.drawCtryBorder(this._country); this.buildPoints(); this.syncLabels(); this.emitCountry(this._country);
      }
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
      if (!this._country || this._country.id !== iso) return; // 그새 다른 국가 선택됨
      this._countryBottles = data.slice(0, UniverseEngine.PIN_CAP);
      if (this._grpGlobe) this.buildPoints();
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
    const mat = new THREE.LineBasicMaterial({ color: 0x0088b0, transparent: true, opacity: 0.9 });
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
      if (this._grpGlobe) this.buildPoints();
      this.emitCountry(f);
    }
    if (!skipCam) this.camToCountry(f);
  }
  private deselectCountry() {
    if (!this._country) return;
    this._country = null;
    this._countryBottles = [];
    this._focusId = ''; this._focusB = null;
    if (this._marker) this._marker.visible = false;
    this.clearLines();
    this.clearCtryBorder();
    if (this._grpGlobe) this.buildPoints();
    this.emitCountry(null);
    // 닫으면 지구본 전체 뷰로 복귀 — 국가에 확대된 채 남지 않게 카메라 리셋
    this._goal.r = 10.5; this._tgtGoal = [0, 0, 0]; this._idleAt = this.now();
  }

  // ── 점·라벨 ─────────────────────────────────────────
  private _dp(b: { pos: number[]; fpos: number[] }): [number, number, number] {
    const m = this._m, p = b.pos, f = b.fpos;
    return [p[0] + (f[0] - p[0]) * m, p[1] + (f[1] - p[1]) * m, p[2] + (f[2] - p[2]) * m];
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
    if (this._mGoal === 0) {
      const f = this._country;
      if (!f) return [];
      const pins: PointB[] = this._countryBottles.map((d) => ({
        id: d.id, cat: d.cat, cl: d.cl, ko: d.n, lbl: false,
        pos: this.globePos(d.id, f, d.rg), fpos: this.flavPos(d.id, d.cl),
      }));
      // 내 시음 바틀이 데이터셋 슬라이스(PIN_CAP=600) 밖이거나 데이터셋에 아예 없어도(웹검색·직접등록 user:*)
      // 그 나라를 열면 핀으로 보이도록 병합한다. 슬라이스에 이미 있으면 중복 제외, 내 바틀은 라벨 표시로 구분.
      const have = new Set(pins.map((p) => p.id));
      BU.tastedList().forEach((r) => {
        if (r.iso !== f.id || have.has(r.id)) return;
        pins.push({
          id: r.id, cat: r.cat, cl: r.cl, ko: r.n, lbl: true,
          pos: this.globePos(r.id, f, r.rg), fpos: this.flavPos(r.id, r.cl, r.fpos),
        });
      });
      return pins;
    }
    // 별자리 — 시음한 바틀(시드+데이터셋)만 별로
    return BU.tastedList().map((r) => {
      const seed = BU.get(r.id);
      const fpos = seed ? seed.fpos : this.flavPos(r.id, r.cl, r.fpos);
      const feat = r.iso ? this._featById[r.iso] : null;
      const pos = seed ? seed.pos : feat ? this.globePos(r.id, feat) : fpos;
      return { id: r.id, cat: r.cat, cl: r.cl, ko: r.n, lbl: true, pos, fpos };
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
    if (this._m > 0.5) return this._neon[b.cat] || '#f6f3ec';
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
      e.geo.dispose(); (e.core.material as THREE.Material).dispose(); (e.glow.material as THREE.Material).dispose();
    }
    this._points = {};
    this._grpGlobe = this._mGoal === 0;
    const catsOn = this.catsOn();
    const groups: Record<string, PointB[]> = {};
    this.currentSource().forEach((b) => {
      if (this._hiddenSet.has(b.id)) return;
      if (this._onlySet && !this._onlySet.has(b.id)) return;
      // 지구본은 주종 필터로 아예 제외(핀 재빌드가 setCats마다 돎). 별자리는 모든 주종 그룹을 만들고
      // 표시 여부는 applyCats가 토글 — 그래야 space 모드에서 껐던 주종을 다시 켜도 별이 살아난다
      // (예전엔 off였던 주종은 그룹 자체가 없어 applyCats로 못 살렸음 → 지구본 재진입해야 보였음).
      if (this._grpGlobe && catsOn && !catsOn.has(b.cat)) return;
      // 지구본: 미시음→??? 검정, 시음→주종색 / 별자리: 주종별
      const key = this._grpGlobe && !BU.drunk.has(b.id) ? '__unk' : b.cat;
      (groups[key] = groups[key] || []).push(b);
    });
    Object.keys(groups).forEach((key) => {
      const bs = groups[key];
      const unk = key === '__unk';
      const baseHex = unk ? UNK_INK : (this._grpGlobe ? GINK[key] : (BU.cats[key as keyof typeof BU.cats]?.color || '#201e1d'));
      const neonHex = unk ? UNK_INK : (this._neon[key] || '#ffffff');
      const pos = new Float32Array(bs.length * 3);
      bs.forEach((b, i) => pos.set(this._dp(b), i * 3));
      const geo = new T.BufferGeometry();
      geo.setAttribute('position', new T.BufferAttribute(pos, 3));
      const sz = this._grpGlobe ? 0.2 : 0.34;
      const core = new T.Points(geo, new T.PointsMaterial({ size: sz, map: this._dotTex, alphaTest: 0.4, transparent: true, color: new T.Color(baseHex), sizeAttenuation: true }));
      const glow = new T.Points(geo, new T.PointsMaterial({ size: 1.05, map: this._glowTex, transparent: true, opacity: 0, color: new T.Color(neonHex), depthWrite: false, blending: T.AdditiveBlending, sizeAttenuation: true }));
      glow.renderOrder = 1;
      core.userData = { cat: unk ? null : key, ids: bs.map((b) => b.id) };
      this.scene.add(glow); this.scene.add(core);
      this._points[key] = { core, glow, geo, bs, on: true, unk, base: new T.Color(baseHex), neon: new T.Color(neonHex), sz };
    });
    this.buildLabels();
    this.applyCats(); this._tint();
  }

  private buildLabels() {
    // 라벨 소스 = 현재 포인트 소스. 지구본 미시음 다수는 프레임 단계에서 상한·겹침 억제로 정리.
    this._labels = this.currentSource().map((b) => ({ b, v: new THREE.Vector3() }));
    this._inkDark = null;
  }
  private syncLabels() { this.buildLabels(); }

  private updatePositions() {
    for (const c in this._points) {
      const e = this._points[c], arr = e.geo.attributes.position.array as Float32Array;
      for (let i = 0; i < e.bs.length; i++) {
        const p = this._dp(e.bs[i]);
        arr[i * 3] = p[0]; arr[i * 3 + 1] = p[1]; arr[i * 3 + 2] = p[2];
      }
      e.geo.attributes.position.needsUpdate = true;
      e.geo.computeBoundingSphere();
    }
  }

  private _tint() {
    const m = this._m;
    for (const c in this._points) {
      const e = this._points[c];
      const cm = e.core.material as THREE.PointsMaterial, gm = e.glow.material as THREE.PointsMaterial;
      cm.color.copy(e.base).lerp(e.neon, m);
      cm.size = e.sz - (e.unk ? 0 : 0.05 * m);
      gm.opacity = e.unk ? 0 : 0.85 * m;
      e.glow.visible = e.on && !e.unk && m > 0.02;
    }
  }

  private _env() {
    const m = this._m;
    this._bgc.copy(this._paperC).lerp(this._nightC, m);
    this._sparkMat.opacity = 0.55 * m; this._spark.visible = m > 0.01;
    this._globe.visible = m < 0.995;
    this._globe.scale.setScalar(Math.max(0.0001, 1 - m));
    this._tint();
    const darkNow = m > 0.5;
    if (darkNow !== this._inkDark) this._inkDark = darkNow;
  }

  private reveal(id: string) {
    const b = this._byId[id]; if (!b) return;
    const dp = this._dp(b);
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.SpriteMaterial({ map: this._ringTex, transparent: true, opacity: 0.95, depthTest: false });
      mat.color.set(this.pinInk(b));
      const sp = new THREE.Sprite(mat);
      sp.position.set(dp[0], dp[1], dp[2]);
      sp.renderOrder = 10; sp.visible = false;
      this.scene.add(sp);
      this._fx.push({ s: sp, t0: this.now() + i * 300, dur: 1200 });
    }
  }

  private applyCats() {
    const on = this.catsOn();
    for (const c in this._points) {
      const e = this._points[c];
      const vis = e.unk ? true : (on == null ? true : on.has(c));
      e.on = vis;
      e.core.visible = vis;
      e.glow.visible = vis && !e.unk && this._m > 0.02;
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
    if (!this.scene || this._mGoal !== 1 || !this._showCatLines) return;
    const catsOn = this.catsOn();
    for (const cat in this._points) {
      const grp = this._points[cat];
      if (!grp || !grp.on) continue;
      if (catsOn && !catsOn.has(cat)) continue;
      const bs = grp.bs;
      if (bs.length < 2) continue;
      const mat = new THREE.LineBasicMaterial({ color: grp.neon, transparent: true, opacity: 0.45, depthWrite: false, linewidth: 2 });
      // Prim's MST — 같은 카테고리 별 전체를 거리 무관하게 하나의 연결 그룹으로 묶음
      const pos = bs.map((b) => this._dp(b));
      const inTree = new Array(bs.length).fill(false);
      inTree[0] = true;
      for (let step = 1; step < bs.length; step++) {
        let bestD = Infinity, bi = -1, bj = -1;
        for (let i = 0; i < bs.length; i++) {
          if (!inTree[i]) continue;
          for (let j = 0; j < bs.length; j++) {
            if (inTree[j]) continue;
            const p = pos[i], q = pos[j];
            const d = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
            if (d < bestD) { bestD = d; bi = i; bj = j; }
          }
        }
        if (bi < 0) break;
        inTree[bj] = true;
        const p = pos[bi], q = pos[bj];
        const line = new THREE.Line(
          new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(p[0], p[1], p[2]), new THREE.Vector3(q[0], q[1], q[2])]),
          mat,
        );
        this.scene.add(line);
        this._catLines.push(line);
      }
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
    // 포커스 선만 제거 — _catLines는 별도 관리
    this._lines.forEach((l) => { this.scene.remove(l); l.geometry.dispose(); (l.material as THREE.Material).dispose(); });
    this._lines = [];
    this._focusB = b || null;
    if (!b) { this._marker.visible = false; this._tgtGoal = [0, 0, 0]; this.buildCategoryLines(); return; }
    const space = this._m > 0.5;          // 현재 모프 상태 — 연결선 시각용
    const goalSpace = this._mGoal === 1;  // 모드 의도 — 별자리→지구본 모프 도중(포커스가 뒤늦게 적용)에도
                                          // 목적지 기준으로 국가 선택·줌을 판정(모프값 _m은 전환 초기엔 아직 space라 놓침)
    if (!goalSpace && b.country && this._featById[b.country] && (!this._country || this._country.id !== b.country)) {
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
    BU.near(b.id, 3).forEach((n) => {
      const nb = this._byId[n.id]; if (!nb) return;
      if (!rendered.has(nb.id)) return; // 아직 나타나지 않은(시음 안 한) 별로는 선을 긋지 않음
      if (!this.bVisible(nb, catsOn)) return;
      const cross = nb.cat !== b.cat;
      if (space) mkLine(this._dp(b), this._dp(nb), new THREE.LineBasicMaterial({ color: cross ? 0xff3aa4 : 0xf3f2f2, transparent: true, opacity: cross ? 0.8 : 0.32 }));
      else mkArc(b.pos, nb.pos, new THREE.LineBasicMaterial({ color: cross ? 0xd6006c : 0x201e1d, transparent: true, opacity: cross ? 0.65 : 0.3 }));
    });
    if (tween) {
      // 카메라 방향은 "도착 상태" 좌표(goalSpace면 fpos, 아니면 pos) 기준으로 계산해야 함.
      // dp(라이브 모프 보간값)를 쓰면 모드 전환 직후(아직 _m이 이전 모드에 가까운 시점)엔
      // 엉뚱한 중간 좌표를 바라보게 되고, 모프가 끝난 뒤엔 tween=false로 재계산되지 않아 그대로 굳는다.
      const endPos = goalSpace ? b.fpos : b.pos;
      const dir = new THREE.Vector3(endPos[0], endPos[1], endPos[2]).normalize();
      const ph = Math.acos(Math.min(1, Math.max(-1, dir.y)));
      let th = Math.atan2(dir.x, dir.z);
      while (th - this._goal.th > Math.PI) th -= Math.PI * 2;
      while (th - this._goal.th < -Math.PI) th += Math.PI * 2;
      this._goal.th = th;
      this._goal.ph = Math.min(2.9, Math.max(0.25, ph));
      if (goalSpace) {
        this._tgtGoal = [endPos[0] * 0.55, endPos[1] * 0.55, endPos[2] * 0.55];
        if (this._goal.r > 9) this._goal.r = 8.5;
      } else {
        this._tgtGoal = [0, 0, 0];
        if (this._goal.r > 4.6) this._goal.r = 4.4;
      }
      this._idleAt = this.now();
    }
    this.buildCategoryLines();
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
    this._pts.clear();
    touches.forEach((t) => this._pts.set(t.id, [t.x, t.y]));
    this._moved = 0; this._idleAt = this.now();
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
    if (this._pts.size === 1) {
      const t = touches[0]; if (!t) return;
      const prev = this._pts.get(t.id) || [t.x, t.y];
      const dx = t.x - prev[0], dy = t.y - prev[1];
      this._pts.set(t.id, [t.x, t.y]);
      this._moved += Math.abs(dx) + Math.abs(dy);
      const sens = 0.0056 * Math.min(1, Math.max(0.16, (this._sph.r - 2.4) / 8.1));
      this._goal.th -= dx * sens;
      this._goal.ph = Math.min(2.9, Math.max(0.25, this._goal.ph - dy * sens * 0.8));
    } else if (this._pts.size >= 2) {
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
    if (wasSingle && this._moved < 7 && ended[0]) this.click(ended[0].x, ended[0].y);
    ended.forEach((t) => this._pts.delete(t.id));
    remaining.forEach((t) => this._pts.set(t.id, [t.x, t.y]));
    this._pinch = null; this._cent = null;
  }

  // 제스처가 오버레이(도감 시트 등)로 넘어가 terminate될 때 — changedTouches가 비어 멈춘 터치가 남지 않게 전체 초기화
  touchCancel() { this._pts.clear(); this._pinch = null; this._cent = null; this._moved = 0; }

  private click(px: number, py: number) {
    const nd = { x: (px / this.ptW) * 2 - 1, y: -(py / this.ptH) * 2 + 1 };
    this._ray.setFromCamera(new THREE.Vector2(nd.x, nd.y), this.cam);
    // 지구본 — 국가 픽킹만 (그 나라 도감은 국가 선택 시 팝업으로 열람). 개별 ??? 핀은 시각 전용.
    if (this._mGoal === 0) {
      if (this._m < 0.05 && this._globeMesh) {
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
    const hits = this._ray.intersectObjects(objs, false);
    const id: string | null = hits.length ? (hits[0].object.userData.ids as string[])[hits[0].index as number] : null;
    bus.emit('bottle-select', { id });
  }

  // ── 프레임 ──────────────────────────────────────────
  private _frameCount = 0;
  private frame(t: number) {
    this._frameCount++;
    if (this._frameCount === 1) console.log('[BU] first frame called');
    const s = this._sph, gl = this._goal;
    const dm = this._mGoal - this._m;
    if (Math.abs(dm) > 0.0008) {
      this._m += dm * 0.08;
      if (Math.abs(this._mGoal - this._m) <= 0.0008) this._m = this._mGoal;
      this.updatePositions(); this._env();
      if (this._m === this._mGoal) {
        if (this._mGoal === 0) this.buildPoints();
        this.applyFocus(false);
      } else if (this._marker.visible && this._focusB) {
        const mp = this._dp(this._focusB);
        this._marker.position.set(mp[0], mp[1], mp[2]);
      }
    }
    if (this._mGoal === 0 && this._m < 0.05 && this._country && s.r > 7.8 && gl.r > 7.7) this.deselectCountry();
    if (this._auto && !(this._mGoal === 0 && this._country) && t - this._idleAt > 2600) gl.th += 0.0011;
    s.r += (gl.r - s.r) * 0.08; s.th += (gl.th - s.th) * 0.14; s.ph += (gl.ph - s.ph) * 0.14;
    for (let i = 0; i < 3; i++) this._tgt[i] += (this._tgtGoal[i] - this._tgt[i]) * 0.07;
    const sp = Math.sin(s.ph);
    this.cam.position.set(
      this._tgt[0] + s.r * sp * Math.sin(s.th),
      this._tgt[1] + s.r * Math.cos(s.ph),
      this._tgt[2] + s.r * sp * Math.cos(s.th),
    );
    this.cam.lookAt(this._tgt[0], this._tgt[1], this._tgt[2]);

    const df = Math.min(1, s.r / 9);
    if (this._grpGlobe) {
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
    this.ren.render(this.scene, this.cam);
    if (this._frameCount === 1) console.log('[BU] first render done, calling endFrameEXP');
    this.gl.endFrameEXP();
  }

  // 라벨 위치 계산 → 변화 시 콜백 (2D 오버레이는 View가 그림).
  // 2프레임마다(~30fps) 갱신 — 라벨이 별을 부드럽게 따라가도록(예전 8프레임=7.5fps는 뚝뚝 끊겼음). 줌 게이트로 라벨 수가 적어 부담 적음.
  private computeLabels(_t: number) {
    // 라벨 소스가 비면(국가 선택 해제·시음 0 등) 오버레이에 빈 목록을 통지해 이전 ??? 라벨을 지운다.
    // (예전엔 그냥 return 해서 마지막에 그려진 ??? 라벨이 화면에 남는 버그가 있었음)
    if (!this._labels.length) {
      if (this._labelKey !== '') { this._labelKey = ''; this.cb.onLabels([], this._m > 0.5); }
      return;
    }
    if (this._labelTick++ % 2 !== 0) return;
    const w = this.ptW, h = this.ptH, cam = this.cam;
    const camN = cam.position.clone().normalize();
    const spaceNow = this._m > 0.5, catsOn = this.catsOn();
    const placed: [number, number][] = [];
    const out: LabelOut[] = [];
    const CAP = 30; // 라벨 과밀 방지 (데이터셋 국가는 미시음 핀 다수)
    for (const L of this._labels) {
      if (out.length >= CAP) break;
      const b = L.b; let show = false;
      // 별자리는 가까이 확대(r<6.0)했거나 포커스된 별일 때만 라벨 표시 — 멀리서 항상 떠 있지 않도록
      if (spaceNow) show = b.lbl && this.bVisible(b, catsOn) && (this._sph.r < 6.0 || b.id === this._focusId);
      else show = !!this._country && this.bVisible(b, catsOn);
      if (!show) continue;
      const dp = this._dp(b);
      L.v.set(dp[0], dp[1], dp[2]);
      if (!spaceNow && L.v.clone().normalize().dot(camN) <= 0.06) continue;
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
      this.cb.onLabels(out, !spaceNow ? false : true);
    }
  }
}

// topojson raw feature 형태
interface RawFeature {
  id: string | number;
  properties?: { name?: string };
  geometry: { type: 'Polygon'; coordinates: number[][][] } | { type: 'MultiPolygon'; coordinates: number[][][][] } | null;
}
