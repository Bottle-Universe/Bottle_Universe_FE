// 캔버스 없는 환경용 소프트웨어 텍스처 — DOM canvas → DataTexture 픽셀 래스터라이저
// 스프라이트 3종(dot/glow/ring) + 지구본 equirectangular 지도.
import { C } from '../theme/tokens';
import * as THREE from 'three';

// ── 국가 지오메트리 (world-atlas 50m topojson → feature) ─────────────
export type Ring = [number, number][]; // [lon, lat]
export interface Feature {
  i: number;
  id: string;
  name: string;
  polys: Ring[][]; // [ [ring, hole...], ... ]
  cLat: number;
  cLon: number;
  fit: number;
  bbox: [number, number, number, number]; // 본토 경계 [minLon, minLat, maxLon, maxLat] (unwrap된 경도) — 핀 지리 분포 샘플링용
}

// 국경과 국가별 픽셀 범위는 scripts/build-globe.mjs로 미리 계산한다.
type Raster = { width: number; height: number; ranges: Record<string, number[]> };
type Stats = Record<string, { total: number; drunk: number }>;

const SEA = hexRGB(C.sea);
const LAND = hexRGB(C.land);
const BORDER = hexRGB(C.border);
type RGB = [number, number, number];

function hexRGB(hex: string): RGB {
  const p = parseInt(hex.slice(1), 16);
  return [(p >> 16) & 255, (p >> 8) & 255, p & 255];
}
const TASTED = hexRGB(C.gold);
function lerpRGB(a: RGB, b: RGB, t: number): RGB {
  return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
}

// Hermes에서 픽셀별 계산을 피하고 행의 연속 구간을 한 번에 채운다.
function packed([r, g, b]: RGB) {
  return new Uint32Array(new Uint8Array([r, g, b, 255]).buffer)[0];
}

export class MapTexture {
  private readonly raster: Raster;
  private readonly pixels: Uint32Array<ArrayBuffer>;
  private readonly colors = new Map<string, number>();
  readonly tex: THREE.DataTexture;

  constructor(stats: Stats) {
    const data = require('../../assets/globe-ranges.json');
    this.raster = data.default ?? data;
    const { width, height } = this.raster;
    this.pixels = new Uint32Array(width * height).fill(packed(SEA));
    this.fill('border', packed(BORDER));
    this.tex = new THREE.DataTexture(new Uint8Array(this.pixels.buffer), width, height, THREE.RGBAFormat);
    this.tex.magFilter = THREE.LinearFilter;
    this.tex.minFilter = THREE.LinearMipmapLinearFilter;
    this.tex.generateMipmaps = true;
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.paint(stats);
  }

  private fill(id: string, color: number) {
    const runs = this.raster.ranges[id];
    for (let i = 0; i < runs.length; i += 2) this.pixels.fill(color, runs[i], runs[i + 1]);
  }

  paint(stats: Stats) {
    let dirty = false;
    for (const id of Object.keys(this.raster.ranges)) {
      if (id === 'border') continue;
      const st = stats[id];
      const color = packed(st?.total ? lerpRGB([60, 77, 105], TASTED, st.drunk ? 0.45 + 0.55 * st.drunk / st.total : 0) : LAND);
      if (this.colors.get(id) === color) continue;
      this.fill(id, color);
      this.colors.set(id, color);
      dirty = true;
    }
    if (dirty) this.tex.needsUpdate = true;
  }
}

// ── 스프라이트 텍스처 (흰색 알파 마스크 — material.color로 틴트) ──────────
function makeTex(size: number, fn: (nx: number, ny: number) => number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const c = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x - c) / (size / 2);
      const ny = (y - c) / (size / 2);
      const a = Math.max(0, Math.min(1, fn(nx, ny)));
      const o = (y * size + x) * 4;
      data[o] = 255; data[o + 1] = 255; data[o + 2] = 255; data[o + 3] = Math.round(a * 255);
    }
  }
  const t = new THREE.DataTexture(data as unknown as BufferSource, size, size, THREE.RGBAFormat);
  t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

// 채운 원 (반지름 24/32 ≈ 0.75, 1px 페더)
export function dotTexture(): THREE.DataTexture {
  return makeTex(64, (nx, ny) => {
    const r = Math.hypot(nx, ny);
    return (0.78 - r) / 0.06;
  });
}

// radial glow: 0→1, 0.25→0.55, 1→0
export function glowTexture(): THREE.DataTexture {
  return makeTex(128, (nx, ny) => {
    const r = Math.min(1, Math.hypot(nx, ny));
    if (r <= 0.25) return 1 - (r / 0.25) * 0.45;
    return 0.55 * (1 - (r - 0.25) / 0.75);
  });
}

// 링 (반지름 46/64≈0.72, 두께 9/64≈0.14)
export function ringTexture(): THREE.DataTexture {
  return makeTex(128, (nx, ny) => {
    const r = Math.hypot(nx, ny);
    return (0.07 - Math.abs(r - 0.72)) / 0.045;
  });
}
