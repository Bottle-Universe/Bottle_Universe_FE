// Run node scripts/build-globe.mjs after replacing countries-50m.json.
// Rasterize once, storing disjoint [start, end) pixel ranges per country.
// Border pixels belong to their own layer so changing a country never erases a shared edge.
import { readFileSync, writeFileSync } from 'node:fs';
import { feature } from 'topojson-client';

const world = JSON.parse(readFileSync(new URL('../assets/countries-50m.json', import.meta.url), 'utf8'));
const MW = 4096, MH = 2048;
const pixels = new Uint16Array(MW * MH);
const unwrap = (ring) => {
  const out = [];
  let shift = 0; let prev = null;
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

const countries = feature(world, world.objects.countries).features.filter(f => f.geometry).map(f => {
  const { type, coordinates } = f.geometry;
  return { id: String(f.id), polys: (type === 'Polygon' ? [coordinates] : coordinates).map(p => p.map(unwrap)) };
});
function px(lon, lat) {
  return [((lon + 180) / 360) * MW, ((90 + lat) / 180) * MH];
}
function plot(x, y, index) {
  if (x >= 0 && x < MW && y >= 0 && y < MH) pixels[y * MW + x] = index;
}
// even-odd 스캔라인 폴리곤 채우기 (모든 링을 한 번에 — 구멍 처리)
function fillFeature(polys, index) {
  for (const rings of polys) {
    for (const off of [-MW, 0, MW]) {
      // 픽셀 공간 에지 수집
      const edges = []; // x0,y0,x1,y1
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
        const xs = [];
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
          for (let x = sx; x <= ex; x++) plot(x, y, index);
        }
      }
    }
  }
}

// 국경 스트로크 (두꺼운 폴리라인)
function strokeFeature(polys, index, width) {
  const rad = Math.max(0, Math.floor(width / 2));
  for (const rings of polys) {
    for (const off of [-MW, 0, MW]) {
      for (const r of rings) {
        for (let i = 0; i < r.length; i++) {
          const a = px(r[i][0], r[i][1]);
          const b = px(r[(i + 1) % r.length][0], r[(i + 1) % r.length][1]);
          line(a[0] + off, a[1], b[0] + off, b[1], index, rad);
        }
      }
    }
  }
}

function line(x0, y0, x1, y1, index, rad) {
  // 정수 Bresenham — 델타를 반올림된 종료점 기준으로 계산해야 (tx,ty)에서 정확히 종료됨.
  // (기존엔 비반올림 델타를 섞어 종료를 놓치고 guard까지 폭주 → 전체 검정으로 덮이는 버그)
  let x = Math.round(x0), y = Math.round(y0);
  const tx = Math.round(x1), ty = Math.round(y1);
  const dx = Math.abs(tx - x), dy = Math.abs(ty - y);
  const sx = x < tx ? 1 : -1, sy = y < ty ? 1 : -1;
  let err = dx - dy;
  let guard = 0;
  for (;;) {
    for (let ox = -rad; ox <= rad; ox++) for (let oy = -rad; oy <= rad; oy++) plot(x + ox, y + oy, index);
    if ((x === tx && y === ty) || guard++ > dx + dy + 4) break;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
  }
}


countries.forEach((f, i) => fillFeature(f.polys, i + 2));
countries.forEach(f => strokeFeature(f.polys, 1, 2));
const layers = ['sea', 'border', ...countries.map(f => f.id)];
const ranges = {};
for (let start = 0; start < pixels.length;) {
  const index = pixels[start];
  let end = start + 1;
  while (end < pixels.length && pixels[end] === index) end++;
  if (index) (ranges[layers[index]] ??= []).push(start, end);
  start = end;
}
const output = new URL('../assets/globe-ranges.json', import.meta.url);
const raster = JSON.stringify({ width: MW, height: MH, ranges });
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== raster) throw new Error('Run node scripts/build-globe.mjs to refresh globe-ranges.json');
} else {
  writeFileSync(output, raster);
}
