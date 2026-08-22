// 캔버스 없는 환경용 소프트웨어 텍스처 — DOM canvas → DataTexture 픽셀 래스터라이저
// 스프라이트 3종(dot/glow/ring) + 지구본 equirectangular 지도.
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

// 지도 텍스처 해상도 — 나라 확대 시 계단짐을 줄이려 4096×2048 (fillBg copyWithin 최적화 + 이방성 필터로 선명도↑)
const MW = 4096;
const MH = 2048;
export const MAP_W = MW;
export const MAP_H = MH;

const SEA: RGB = [0xd6, 0xe4, 0xea]; // 바다 — 연한 시안 잉크
const LAND: RGB = [0xef, 0xed, 0xeb]; // 대륙 기본 — 종이 톤
const BORDER: RGB = [0x9d, 0xb8, 0xc2]; // 국경
type RGB = [number, number, number];

function hexRGB(hex: string): RGB {
  const p = parseInt(hex.slice(1), 16);
  return [(p >> 16) & 255, (p >> 8) & 255, p & 255];
}
// hexLerp — 흰색(#ffffff) → 초록(#1f7a44) 시음률 보간
const GREEN = hexRGB('#1f7a44');
function lerpRGB(a: RGB, b: RGB, t: number): RGB {
  return [Math.round(a[0] + (b[0] - a[0]) * t), Math.round(a[1] + (b[1] - a[1]) * t), Math.round(a[2] + (b[2] - a[2]) * t)];
}

// flipY=false 기준 PX — 데이터 행0 = 남극(v=0), 행H = 북극(v=1)에 정렬 (SphereGeometry UV)
function px(lon: number, lat: number): [number, number] {
  return [((lon + 180) / 360) * MW, ((90 + lat) / 180) * MH];
}

// ── 지도 텍스처 ─────────────────────────────────────────────
export class MapTexture {
  buf: Uint8Array;
  tex: THREE.DataTexture;
  private mat: THREE.MeshBasicMaterial | null = null;
  constructor() {
    this.buf = new Uint8Array(MW * MH * 4);
    this.tex = this.makeTex();
  }
  private makeTex(): THREE.DataTexture {
    // @types/three는 DOM BufferSource(ArrayBuffer 고정)를 요구 — TS6 제네릭 Uint8Array와 불일치라 캐스팅
    const t = new THREE.DataTexture(this.buf as unknown as BufferSource, MW, MH, THREE.RGBAFormat);
    t.flipY = false;
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    t.anisotropy = 8; // 구체 가장자리(그레이징 앵글)에서 지도 선명도 크게 향상 — 드라이버 최대치로 클램프됨
    (t as THREE.Texture).colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  }
  // 지구본 메시 소재에 연결 — paint마다 새 텍스처를 다시 물려 강제 업로드
  bind(mat: THREE.MeshBasicMaterial) { this.mat = mat; mat.map = this.tex; }

  private fillBg(rgb: RGB) {
    // 첫 픽셀만 쓰고 copyWithin 지수배로 채움 — 8.4M 픽셀 루프(고해상도) 대비 훨씬 빠름
    const b = this.buf;
    b[0] = rgb[0]; b[1] = rgb[1]; b[2] = rgb[2]; b[3] = 255;
    const total = MW * MH;
    let filled = 1;
    while (filled < total) {
      const n = Math.min(filled, total - filled);
      b.copyWithin(filled * 4, 0, n * 4);
      filled += n;
    }
  }

  private plot(x: number, y: number, rgb: RGB) {
    if (x < 0 || x >= MW || y < 0 || y >= MH) return;
    const o = (y * MW + x) * 4;
    this.buf[o] = rgb[0]; this.buf[o + 1] = rgb[1]; this.buf[o + 2] = rgb[2]; this.buf[o + 3] = 255;
  }

  // even-odd 스캔라인 폴리곤 채우기 (모든 링을 한 번에 — 구멍 처리)
  private fillFeature(polys: Ring[][], rgb: RGB) {
    for (const rings of polys) {
      for (const off of [-MW, 0, MW]) {
        // 픽셀 공간 에지 수집
        const edges: [number, number, number, number][] = []; // x0,y0,x1,y1
        let ymin = Infinity, ymax = -Infinity, xmin = Infinity, xmax = -Infinity;
        for (const r of rings) {
          for (let i = 0; i < r.length; i++) {
            const a = px(r[i][0], r[i][1]);
            const b = px(r[(i + 1) % r.length][0], r[(i + 1) % r.length][1]);
            const x0 = a[0] + off, y0 = a[1], x1 = b[0] + off, y1 = b[1];
            edges.push([x0, y0, x1, y1]);
            ymin = Math.min(ymin, y0, y1); ymax = Math.max(ymax, y0, y1);
            xmin = Math.min(xmin, x0, x1); xmax = Math.max(xmax, x0, x1);
          }
        }
        if (xmax < 0 || xmin >= MW) continue; // 이 오프셋은 화면 밖
        const y0 = Math.max(0, Math.floor(ymin)), y1 = Math.min(MH - 1, Math.ceil(ymax));
        for (let y = y0; y <= y1; y++) {
          const yc = y + 0.5;
          const xs: number[] = [];
          for (const e of edges) {
            const [ex0, ey0, ex1, ey1] = e;
            if ((ey0 <= yc && ey1 > yc) || (ey1 <= yc && ey0 > yc)) {
              xs.push(ex0 + ((yc - ey0) / (ey1 - ey0)) * (ex1 - ex0));
            }
          }
          if (xs.length < 2) continue;
          xs.sort((p, q) => p - q);
          for (let k = 0; k + 1 < xs.length; k += 2) {
            // 포함적 반올림 — 우측 경계 1px 틈(바다색 새어나옴) 방지
            const sx = Math.max(0, Math.round(xs[k]));
            const ex = Math.min(MW - 1, Math.round(xs[k + 1]));
            for (let x = sx; x <= ex; x++) this.plot(x, y, rgb);
          }
        }
      }
    }
  }

  // 국경 스트로크 (두꺼운 폴리라인)
  private strokeFeature(polys: Ring[][], rgb: RGB, width: number) {
    const rad = Math.max(0, Math.floor(width / 2));
    for (const rings of polys) {
      for (const off of [-MW, 0, MW]) {
        for (const r of rings) {
          for (let i = 0; i < r.length; i++) {
            const a = px(r[i][0], r[i][1]);
            const b = px(r[(i + 1) % r.length][0], r[(i + 1) % r.length][1]);
            this.line(a[0] + off, a[1], b[0] + off, b[1], rgb, rad);
          }
        }
      }
    }
  }

  private line(x0: number, y0: number, x1: number, y1: number, rgb: RGB, rad: number) {
    // 정수 Bresenham — 델타를 반올림된 종료점 기준으로 계산해야 (tx,ty)에서 정확히 종료됨.
    // (기존엔 비반올림 델타를 섞어 종료를 놓치고 guard까지 폭주 → 전체 검정으로 덮이는 버그)
    let x = Math.round(x0), y = Math.round(y0);
    const tx = Math.round(x1), ty = Math.round(y1);
    const dx = Math.abs(tx - x), dy = Math.abs(ty - y);
    const sx = x < tx ? 1 : -1, sy = y < ty ? 1 : -1;
    let err = dx - dy;
    let guard = 0;
    for (;;) {
      for (let ox = -rad; ox <= rad; ox++) for (let oy = -rad; oy <= rad; oy++) this.plot(x + ox, y + oy, rgb);
      if ((x === tx && y === ty) || guard++ > dx + dy + 4) break;
      const e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
    }
  }

  paint(features: Feature[] | null, stats: Record<string, { total: number; drunk: number }>) {
    this.fillBg(SEA);
    if (features) {
      for (const f of features) {
        const st = stats[f.id];
        const fill: RGB = st && st.total ? lerpRGB([255, 255, 255], GREEN, st.drunk / st.total) : LAND;
        this.fillFeature(f.polys, fill);
      }
      for (const f of features) this.strokeFeature(f.polys, BORDER, 2); // 4096 기준 2px = 기존 2048의 1px와 같은 굵기(선명)
    }
    this.swapTex();
  }

  // 지정 국가들만 다시 칠하고 텍스처 1회 재업로드 — 시음 시 그 나라 색조만 바뀌므로
  // 전체 paint(고해상도라 무거움)를 피한다. 그 나라 폴리곤 위만 다시 채우고 국경을 복원.
  repaintSome(items: { f: Feature; stat?: { total: number; drunk: number } }[]) {
    if (!items.length) return;
    for (const { f, stat } of items) {
      const fill: RGB = stat && stat.total ? lerpRGB([255, 255, 255], GREEN, stat.drunk / stat.total) : LAND;
      this.fillFeature(f.polys, fill);
      this.strokeFeature(f.polys, BORDER, 2); // 자기 외곽선 복원(리필로 지워진 공유 국경 되살림)
    }
    this.swapTex();
  }

  // expo-gl(특히 웹)에서 DataTexture는 needsUpdate만으론 재업로드가 안 되므로 텍스처를 새로 만들어 교체
  private swapTex() {
    const old = this.tex;
    this.tex = this.makeTex();
    if (this.mat) { this.mat.map = this.tex; this.mat.needsUpdate = true; }
    old.dispose();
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
