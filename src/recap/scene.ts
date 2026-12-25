// 내 우주 영상의 3D 장면 — 시각 t(초)를 넣으면 그 순간을 화면 밖 버퍼에 그린다. 실시간과 무관해 끊김이 없다.
import * as THREE from 'three';
import type { ExpoWebGLRenderingContext } from 'expo-gl';
import { createRenderer } from '../three/createRenderer';
import { dotTexture, glowTexture, MapTexture, ringTexture } from '../three/textures';
import { constellationSegments } from '../three/constellation';
import { birthFrame, moveDust } from '../three/starBirth';
import { GLOBE_R } from '../three/places';
import { makeSky } from '../three/sky';
import { dogamIndex } from '../data/dogam';
import type { Cat } from '../data/bottles';
import { C, CAT_INK } from '../theme/tokens';
import type { Star } from './stars';
import { H, out, ROW, seg, smooth, W } from './timeline';
import type { Timeline } from './timeline';

const NOWHERE = 1e6; // 원산지를 모르는 별은 지구본에 내려앉지 않는다
const STEPS = 8; // 별자리 선 하나를 나누는 칸 수

const STAR_VERT = `
  attribute vec3 aGlobe; attribute vec3 aColor; attribute float aBirth; attribute float aLand; attribute float aTop; attribute float aList;
  uniform float uListIn, uListOut, uListPx; uniform vec2 uListAt; uniform float uListGap; uniform float uT, uScale, uSize, uFocus, uBack, uFlash, uHome, uDim, uAway, uCrowd;
  varying vec3 vColor; varying float vA;
  void main() {
    float age = uT - aBirth;
    float on = clamp(age / 0.35, 0.0, 1.0);
    float m = smoothstep(aLand - 0.85, aLand, uT) * (1.0 - uBack);
    vec3 p = mix(position, aGlobe, m);
    p += normalize(p + vec3(0.0001)) * sin(m * 3.14159) * 0.9;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float pop = on * (1.0 + uFlash * exp(-max(age, 0.0) * 4.5));
    float dim = mix(1.0, mix(0.13, 1.18, aTop), uFocus);
    float home = mix(1.0, uHome, m);
    vColor = mix(aColor, vec3(1.0), 0.45 * exp(-max(age, 0.0) * 3.0));
    vA = on * dim * mix(1.0, uDim, m) * (aLand > 100000.0 ? 1.0 - 0.85 * uAway : 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * uCrowd * uScale / -mv.z * pop * home * mix(1.0, mix(0.8, 1.15, aTop), uFocus);
    float listed = step(0.0, aList);
    vA *= mix(1.0, mix(0.16, 1.1, listed), clamp(uListIn * 2.0, 0.0, 1.0) * (1.0 - uListOut));
    if (listed > 0.5) {
      float k = smoothstep(0.0, 1.0, clamp(uListIn * 1.7 - aList * 0.14, 0.0, 1.0)) * (1.0 - uListOut);
      vec2 at = vec2(uListAt.x, uListAt.y - uListGap * aList);
      gl_Position = vec4(mix(gl_Position.xy / gl_Position.w, at, k), mix(gl_Position.z / gl_Position.w, -0.9, k), 1.0);
      gl_PointSize = mix(gl_PointSize, uListPx, k);
    }
    if (on <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`;
const LINE_VERT = `
  attribute vec3 aA; attribute vec3 aB; attribute vec2 aCorner; attribute vec3 aColor; attribute float aStart; attribute float aTop;
  uniform float uT, uFocus, uWidth, uFade; uniform vec2 uRes;
  varying vec3 vColor; varying float vSide; varying float vA;
  void main() {
    vec4 a = projectionMatrix * modelViewMatrix * vec4(aA, 1.0);
    vec4 b = projectionMatrix * modelViewMatrix * vec4(aB, 1.0);
    float g = clamp((uT - aStart) / 0.45, 0.0, 1.0); g = 1.0 - pow(1.0 - g, 3.0);
    b = mix(a, b, g);
    vSide = aCorner.y; vColor = aColor;
    vA = uFade * step(0.001, g) * mix(1.0, mix(0.08, 1.35, aTop), uFocus);
    if (a.w < 0.2 || b.w < 0.2 || vA <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec2 d = (b.xy / b.w - a.xy / a.w) * uRes;
    d = length(d) > 0.001 ? normalize(d) : vec2(1.0, 0.0);
    vec4 c = mix(a, b, aCorner.x);
    c.xy += vec2(-d.y, d.x) * aCorner.y * uWidth / uRes * 2.0 * c.w;
    gl_Position = c;
  }`;

export class RecapScene {
  readonly births: number[]; // 별마다 태어나는 시각
  readonly topCat: Cat; // 별이 가장 많은 주종 = 가장 빛나는 별자리
  readonly homes: { iso: string; t: number }[]; // 지구본에서 켜지는 나라와 시각, 켜지는 순서대로
  readonly edges: { a: number; b: number; t: number }[] = []; // 별자리 선 — 이름표가 피해 갈 수 있게 남겨 둔다
  private ren: THREE.WebGLRenderer;
  private target: THREE.WebGLRenderTarget;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(50, W / H, 0.1, 100);
  private u = { uT: { value: 0 }, uFocus: { value: 0 }, uBack: { value: 0 }, uFade: { value: 0 }, uListIn: { value: 0 }, uListOut: { value: 0 }, uAway: { value: 0 }, uCrowd: { value: 1 } };
  private gu = { uAlpha: { value: 0 }, uReach: { value: 0 } };
  private skyTime = { value: 0 };
  private sky: ReturnType<typeof makeSky>;
  private starTop!: THREE.BufferAttribute; private lineTop!: THREE.BufferAttribute; // 1 = 밝힐 별·선
  private topCenter: number[];
  private globe = new THREE.Group();
  private earth: THREE.ShaderMaterial; private air: THREE.SpriteMaterial;
  private map: MapTexture;
  private lit = 0;
  private dust: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private halo: THREE.Sprite; private ring: THREE.Sprite;
  private galaxy: THREE.Group;
  private seen = new Map<string, Float32Array>();

  constructor(private gl: ExpoWebGLRenderingContext, readonly stars: Star[], loved: string[], readonly time: Timeline) {
    this.ren = createRenderer(gl);
    this.ren.setSize(W, H, false);
    this.ren.setClearColor(new THREE.Color(C.night), 1);
    this.target = new THREE.WebGLRenderTarget(W, H, { depthBuffer: true, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    // 화면과 같은 색이 나오도록 셰이더가 sRGB 로 내보내고, 버퍼는 변환 없이 저장한다.
    (this.target as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    this.target.texture.colorSpace = THREE.SRGBColorSpace;
    this.target.texture.internalFormat = 'RGBA8';

    const dot = dotTexture(), glow = glowTexture(), ring = ringTexture();
    this.sky = makeSky(dot, W / 402, this.skyTime); // 402pt 화면에서 보는 별 크기
    this.scene.add(...this.sky.objects);

    // 별이 태어나는 시각 — 처음엔 하나씩, 뒤로 갈수록 빠르게
    this.births = stars.map((_, i) => (i === 0 ? time.born : time.grow + (time.grown - time.grow) * (i / (stars.length - 1)) ** (1 / 1.4)));
    const count: Record<string, number> = {};
    stars.forEach((s) => { count[s.cat] = (count[s.cat] || 0) + 1; });
    this.topCat = Object.entries(count).sort((a, b) => b[1] - a[1])[0][0] as Cat;
    const main = stars.filter((s) => s.cat === this.topCat);
    this.topCenter = [0, 1, 2].map((k) => main.reduce((sum, s) => sum + s.sky[k], 0) / main.length);

    // 지구본이 동쪽에서 서쪽으로 도는 동안, 별의 고향이 화면에 들어오면 내려앉는다.
    const spin: number[] = [];
    for (let t = time.land; t < time.landed; t += 0.01) spin.push((time.camera(t).th * 180) / Math.PI - 90);
    const lands = stars.map((s) => {
      if (!s.globe) return NOWHERE;
      const lon = (Math.atan2(-s.globe[2], s.globe[0]) * 180) / Math.PI, k = spin.findIndex((east) => east <= lon + 52);
      return time.land + (k < 0 ? spin.length : k) * 0.01 + 0.12 * (((lon * 7.13) % 1 + 1) % 1);
    });
    const first = new Map<string, number>();
    stars.forEach((s, i) => { if (s.iso && lands[i] < (first.get(s.iso) ?? Infinity)) first.set(s.iso, lands[i]); });
    this.homes = [...first].map(([iso, t]) => ({ iso, t })).sort((a, b) => a.t - b.t);

    this.addStars(dot, glow, lands, loved);
    this.addLines();
    this.spotlight((i) => stars[i].cat === this.topCat);

    // 지구본
    this.map = new MapTexture(this.mapStats(0));
    this.earth = new THREE.ShaderMaterial({
      uniforms: { map: { value: this.map.tex }, uFade: { value: 0 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform sampler2D map; uniform float uFade; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
        void main() {
          float f = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
          float rim = pow(1.0 - f, 3.0);
          vec3 c = texture2D(map, vUv).rgb;
          c = c * (0.72 + 0.38 * f) + vec3(0.12, 0.22, 0.43) * rim;
          gl_FragColor = vec4(c, uFade * smoothstep(0.0, 0.13, f));
          #include <colorspace_fragment>
        }`,
      transparent: true,
    });
    this.globe.add(new THREE.Mesh(new THREE.SphereGeometry(GLOBE_R, 128, 96), this.earth));
    this.air = new THREE.SpriteMaterial({ map: this.airTexture(), color: 0x6f96e6, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    const air = new THREE.Sprite(this.air);
    air.scale.setScalar(GLOBE_R * 2 * 1.36); air.renderOrder = -2;
    this.globe.add(air);
    this.scene.add(this.globe);

    // 첫 별 탄생 — 앱의 별 탄생 연출과 같은 계산
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(96 * 3), 3));
    const opts = { transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending };
    this.dust = new THREE.Points(geo, new THREE.PointsMaterial({ ...opts, map: dot, color: C.gold, size: 0.05 }));
    this.dust.frustumCulled = false;
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ ...opts, map: glow, color: C.gold }));
    this.ring = new THREE.Sprite(new THREE.SpriteMaterial({ ...opts, map: ring, color: C.accent800 }));
    this.scene.add(this.dust, this.halo, this.ring);

    this.galaxy = this.makeGalaxy(dot, glow, count);
  }

  // 지도에서 불이 켜진 나라만 금빛으로 칠한다
  private mapStats(lit: number) {
    const stats: Record<string, { total: number; drunk: number }> = {};
    for (const iso in dogamIndex.countries) stats[iso] = { total: dogamIndex.countries[iso].total, drunk: 0 };
    this.homes.slice(0, lit).forEach((c) => { stats[c.iso] = { total: 1, drunk: 1 }; });
    return stats;
  }

  private airTexture() {
    const S = 256, d = new Uint8Array(S * S * 4);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const r = Math.hypot(x - 127.5, y - 127.5) / 128, edge = 1 / 1.36;
      const a = r < edge ? 0.5 * (r / edge) ** 8 : 0.5 * (1 - (r - edge) / (1 - edge)) ** 2.6;
      d.set([255, 255, 255, Math.round(255 * (r >= 1 ? 0 : a))], (y * S + x) * 4);
    }
    const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
    t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
    return t;
  }

  private addStars(dot: THREE.Texture, glow: THREE.Texture, lands: number[], loved: string[]) {
    const g = new THREE.BufferGeometry();
    const set = (name: string, size: number, pick: (s: Star, i: number) => number[]) => {
      const a = new THREE.BufferAttribute(new Float32Array(this.stars.flatMap(pick)), size);
      g.setAttribute(name, a);
      return a;
    };
    set('position', 3, (s) => s.sky);
    set('aGlobe', 3, (s) => s.globe ?? s.sky);
    set('aColor', 3, (s) => new THREE.Color(CAT_INK[s.cat]).toArray());
    set('aBirth', 1, (_, i) => [this.births[i]]);
    set('aLand', 1, (_, i) => [lands[i]]);
    set('aList', 1, (s) => [loved.indexOf(s.id)]);
    this.starTop = set('aTop', 1, () => [0]);
    const make = (map: THREE.Texture, size: number, flash: number, core: boolean, home: number, dim: number, listPx: number) => {
      const m = new THREE.ShaderMaterial({
        uniforms: {
          ...this.u, map: { value: map }, uSize: { value: size }, uScale: { value: H / 2 }, uFlash: { value: flash }, uHome: { value: home }, uDim: { value: dim },
          uListPx: { value: listPx }, uListAt: { value: new THREE.Vector2(ROW.x / (W / 2) - 1, 1 - (ROW.y + 24) / (H / 2)) }, uListGap: { value: ROW.gap / (H / 2) },
        },
        vertexShader: STAR_VERT,
        fragmentShader: core
          ? 'uniform sampler2D map; varying vec3 vColor; varying float vA; void main() { float a = texture2D(map, gl_PointCoord).a; if (a < 0.02) discard; gl_FragColor = vec4(mix(vColor, vec3(1.0), 0.25), a * min(vA, 1.0)); \n#include <colorspace_fragment>\n }'
          : 'uniform sampler2D map; varying vec3 vColor; varying float vA; void main() { float a = texture2D(map, gl_PointCoord).a; gl_FragColor = vec4(vColor, a * 0.85 * vA); \n#include <colorspace_fragment>\n }',
        transparent: true, depthWrite: false, blending: core ? THREE.NormalBlending : THREE.AdditiveBlending,
      });
      const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = core ? 5 : 4;
      this.scene.add(p);
    };
    make(glow, 1.12, 1.6, false, 0.34, 0.4, 128);
    make(dot, 0.3, 0.5, true, 0.42, 1, 34);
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
  private makeGalaxy(dot: THREE.Texture, glow: THREE.Texture, count: Record<string, number>) {
    let seed = 91; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const g3 = () => (rnd() + rnd() + rnd() + rnd() - 2) / 2;
    const cats = Object.entries(count), total = this.stars.length;
    const pickCat = (u: number) => { let acc = 0; for (const [c, k] of cats) { acc += k / total; if (u <= acc) return c; } return cats[0][0]; };
    const white = new THREE.Color(0xdfe6ff), c = new THREE.Color(), R = 11.5;
    const group = new THREE.Group();
    const layer = (N: number, map: THREE.Texture, cloud: boolean) => {
      const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), size = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const r = 0.6 + R * rnd() ** (cloud ? 0.9 : 0.72), arm = Math.floor(rnd() * 2);
        const a = arm * Math.PI + Math.log(r / 0.9 + 1) * 2.3 + g3() * (cloud ? 0.55 : 0.85) * (1.25 - 0.6 * r / R);
        pos.set([Math.cos(a) * r, g3() * (0.3 + 1.2 * Math.exp(-r / 2.4)), Math.sin(a) * r], i * 3);
        c.set(CAT_INK[pickCat(rnd()) as Cat]).lerp(white, cloud ? 0.05 : 0.3 + rnd() * 0.45);
        const k = (cloud ? 0.5 : 0.35 + rnd() * 0.65) * (1 - 0.55 * r / R);
        col.set([c.r * k, c.g * k, c.b * k], i * 3);
        size[i] = cloud ? 2.4 + rnd() * 2.2 : (rnd() < 0.05 ? 4.6 : 2 + rnd() * 1.4);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
      g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
      const m = new THREE.ShaderMaterial({
        uniforms: { map: { value: map }, uAlpha: this.gu.uAlpha, uReach: this.gu.uReach, uGain: { value: cloud ? 0.12 : 1 }, uH: { value: H / 2 } },
        vertexShader: `attribute vec3 aColor; attribute float aSize; uniform float uReach, uH; varying vec3 vColor; varying float vA;
          void main() { vColor = aColor; float r = length(position.xz); vA = 1.0 - smoothstep(uReach - 3.0, uReach, r);
            vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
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

  // 시각 t 의 카메라. 이름표 자리를 미리 계산할 때도 같은 함수를 쓴다.
  private aim(t: number, shift: number, zoom: number) {
    const c = this.time.camera(t), r = c.r * zoom, sp = Math.sin(c.ph);
    const at = this.stars[0].sky.map((v, k) => v * c.first + this.topCenter[k] * c.group);
    const birth = birthFrame(seg(t, -0.35, 2.35));
    const dist = r * (1 - 0.1 * birth.zoom * (t < 2.35 ? 1 : 0));
    this.cam.position.set(at[0] + dist * sp * Math.sin(c.th), at[1] + dist * Math.cos(c.ph), at[2] + dist * sp * Math.cos(c.th));
    this.cam.lookAt(at[0], at[1], at[2]);
    this.cam.setViewOffset(W, H, 0, c.shift + shift, W, H);
    this.cam.updateMatrixWorld();
    return { at, r, birth };
  }

  // 별자리에 있는 별들의 화면 좌표(px). [x0, y0, x1, y1, …] — 카메라 뒤의 별은 화면 밖 값을 준다.
  screens(t: number, shift = 0, zoom = 1): Float32Array {
    const key = `${t}/${shift}/${zoom}`, had = this.seen.get(key);
    if (had) return had;
    this.aim(t, shift, zoom);
    const v = new THREE.Vector3(), xy = new Float32Array(this.stars.length * 2);
    this.stars.forEach((s, i) => {
      v.fromArray(s.sky).applyMatrix4(this.cam.matrixWorldInverse);
      if (v.z > -0.1) { xy.set([-1e4, -1e4], i * 2); return; }
      v.applyMatrix4(this.cam.projectionMatrix);
      xy.set([(v.x * 0.5 + 0.5) * W, (0.5 - v.y * 0.5) * H], i * 2);
    });
    if (this.seen.size > 40) this.seen.clear();
    this.seen.set(key, xy);
    return xy;
  }

  // only: 이 별들만 밝힌다(별 지도를 여러 장으로 나눌 때)
  render(t: number, { shift = 0, zoom = 1, only = null }: { shift?: number; zoom?: number; only?: Set<number> | null } = {}) {
    const T = this.time, u = this.u;
    const { at, r, birth } = this.aim(t, shift, zoom);
    const focus = smooth(seg(t, T.chart, T.chart + 0.5)) * (1 - smooth(seg(t, T.chartEnd, T.chartEnd + 0.35)));
    if (only) this.spotlight((i) => only.has(i));
    u.uT.value = t;
    u.uFocus.value = only ? 1 : focus;
    u.uBack.value = smooth(seg(t, T.back, T.back + 0.95));
    u.uListIn.value = seg(t, T.loved, T.loved + 1.35);
    u.uListOut.value = smooth(seg(t, T.lovedEnd, T.lovedEnd + 0.75));
    const list = smooth(seg(t, T.loved, T.loved + 0.6)) * (1 - u.uListOut.value);
    const globe = smooth(seg(t, T.globe, T.globe + 0.6)) * (1 - smooth(seg(t, T.back, T.back + 0.6)));
    u.uAway.value = globe;
    // 별자리 선은 지구본과 이름 목록이 나오는 동안 물러난다
    const hidden = smooth(seg(t, T.globe - 0.1, T.globe + 0.45)) * (1 - smooth(seg(t, T.back + 0.6, T.back + 1.2)));
    const faint = smooth(seg(t, T.loved, T.loved + 0.6)) * (1 - smooth(seg(t, T.lovedEnd + 0.35, T.lovedEnd + 1.1)));
    u.uFade.value = Math.max(0, 1 - hidden - 0.87 * faint);

    this.skyTime.value = t;
    for (const o of this.sky.objects) { o.position.set(at[0], at[1], at[2]); o.scale.setScalar(Math.max(1, r / 18)); }

    // 첫 별
    const b = seg(t, -0.35, 2.35);
    for (const o of [this.dust, this.halo, this.ring]) { o.position.fromArray(this.stars[0].sky); o.visible = b > 0 && b < 1; }
    if (this.dust.visible) {
      const pos = this.dust.geometry.attributes.position;
      moveDust(pos.array as Float32Array, birth.radius, b); pos.needsUpdate = true;
      this.dust.material.opacity = birth.opacity;
      this.halo.scale.setScalar(0.7 + 1.5 * birth.glow); this.halo.material.opacity = 0.8 * birth.glow;
      this.ring.scale.setScalar(0.32 + 2.2 * birth.ring); this.ring.material.opacity = birth.ring > 0 ? 0.7 * birth.opacity : 0;
    }

    // 은하 먼지는 기록이 늘어나는 만큼 바깥으로 번진다. 기록이 아주 많으면 별을 줄여 빛이 하얗게 뭉치지 않게 한다.
    const grown = smooth(seg(t, T.grow + 0.4, T.grown + 0.4));
    u.uCrowd.value = 1 - grown * (1 - Math.min(1, (45 / this.stars.length) ** 0.45));
    this.gu.uReach.value = 1 + 14 * grown;
    this.gu.uAlpha.value = 0.8 * grown * (1 - 0.8 * focus) * (1 - 0.9 * globe) * (1 - 0.72 * list);
    this.galaxy.rotation.y = t * 0.06;

    // 지구본
    this.globe.visible = globe > 0.001;
    if (this.globe.visible) {
      this.globe.scale.setScalar(0.55 + 0.45 * out(seg(t, T.globe, T.globe + 0.8)) - 0.35 * smooth(seg(t, T.back, T.back + 0.6)));
      this.earth.uniforms.uFade.value = globe;
      this.air.opacity = globe;
      const lit = this.homes.filter((c) => c.t <= t).length;
      if (lit !== this.lit) { this.lit = lit; this.map.paint(this.mapStats(lit)); }
    }
    this.ren.setRenderTarget(this.target);
    this.ren.render(this.scene, this.cam);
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
