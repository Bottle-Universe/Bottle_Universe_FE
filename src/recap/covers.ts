// 술 사진을 영상의 정사각 표지로 — 사진은 오려 내지 않고 있는 그대로 쓰되, 찍힌 모양에 따라 놓는 방법이 다르다(그리는 일은 engine.ts cover).
// 배경이 투명하면 색 바탕 위에 병을 놓고, 바탕이 밝고 고르면 그 바탕을 색으로 물들이고, 배경까지 찍힌 사진이면 표지를 가득 채운다.
// 사진이 없거나 너무 작으면, 원래 이름을 라벨에 적은 병 그림이 대신 들어간다.
import type { Cat } from '../data/bottles';
import type { Txt } from '../../modules/bu-video';
import type { Shot } from './engine';
import type { Measure } from './marks';
import type { Star } from './stars';
import { mix } from './time';

export type Art = 'whisky' | 'clear' | 'red' | 'white' | 'spark' | 'beer' | 'sake';
export interface Props {
  art: Record<Art, string>; // 사진이 없는 술에 쓰는 병 그림
  picture: (uri: string, texts: Txt[], pixels: Uint8Array, limit: number) => number[]; // 그림을 읽고 [폭, 높이]. 실패하면 []
  measure: Measure;
}
const GROW = 2.5; // 사진을 이보다 크게 키우면 흐려 보인다
export const READ = 1152; // 사진을 읽어 오는 최대 크기(px)

// 밝은 바탕이 양옆으로 갈수록 살짝 어두운 사진은 표지에 네모 자국이 남는다 — 줄마다 양 끝을 바탕색에 맞추고, 그 사이도 같은 비율로 밝힌다(px 를 고친다)
function level(px: Uint8Array, w: number, h: number, ground: number[]) {
  const edge = Math.ceil(w * 0.02);
  for (let y = 0; y < h; y++) ground.forEach((g, c) => {
    const side = (x: number) => { // 한쪽 끝의 밝기. 병이 걸쳐 있는 곳처럼 바탕과 많이 다르면 바탕으로 보고 그대로 둔다
      let sum = 0;
      for (let i = (y * w + x) * 4, k = 0; k < edge; k++, i += 4) sum += px[i + c] + 255 - px[i + 3];
      const off = sum / edge - g;
      return g + off * Math.max(0, Math.min(1, 2 - Math.abs(off) / 24));
    };
    const a = side(1), b = side(w - 1 - edge);
    if (Math.max(Math.abs(a - g), Math.abs(b - g)) < 1.5) return; // 고른 사진은 건드리지 않는다
    for (let x = 0, i = y * w * 4 + c; x < w; x++, i += 4) px[i] = Math.min(255, (px[i] * g) / mix(a, b, x / (w - 1)));
  });
}

// 사진을 표지에 놓는 방법. shown: 표지가 화면에 가장 크게 보일 때의 한 변(px) · lean: 병을 기울이는 각. 지나치게 키워야 하는 작은 사진은 쓰지 않는다(null)
export function frame(px: Uint8Array, w: number, h: number, shown: number, lean = 0): Omit<Shot, 'px' | 'w' | 'h'> | null {
  const part = (i: number, c: number) => px[i + c] + 255 - px[i + 3]; // 투명한 곳은 흰 바탕으로 본다
  const rim: number[] = [];
  for (let k = 0.01; k < 1; k += 0.02) { const x = Math.floor(k * w), y = Math.floor(k * h); rim.push(w + x, (h - 2) * w + x, y * w + 1, y * w + w - 2); }
  const ground = [0, 1, 2].map((c) => rim.map((i) => part(i * 4, c)).sort((a, b) => a - b)[rim.length >> 1]), color = ground.map((v) => v / 255);
  const apart = (i: number) => Math.max(Math.abs(part(i, 0) - ground[0]), Math.abs(part(i, 1) - ground[1]), Math.abs(part(i, 2) - ground[2])), share = (test: (i: number) => boolean) => rim.filter((i) => test(i * 4)).length / rim.length;
  const clear = share((i) => px[i + 3] < 100) > 0.5;
  if (!clear && share((i) => apart(i) < 14) < 0.67) { // 배경까지 찍힌 사진 — 테두리 선이 걸리지 않게 살짝 더 키우고, 라벨이 있는 가운데 아래쪽을 보인다
    const s = 1.012 / Math.min(w, h), tall = h * s; if (s * shown > GROW) return null;
    return { how: 'fill', at: [0.5, Math.min(tall / 2, Math.max(1 - tall / 2, 0.5 - 0.03 * tall)), w * s, tall], tilt: 0, ground: color };
  }
  const plate = !clear && Math.min(...ground) > 214; if (plate) level(px, w, h, ground);
  const on = clear ? (i: number) => px[i + 3] > 40 : (i: number) => apart(i) > 22;
  let x0 = w, x1 = 0, y0 = h, y1 = 0; // 바탕과 다른 것이 있는 자리
  for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) if (on((y * w + x) * 4)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 <= x0 || y1 <= y0) return null;
  // 병은 표지보다 조금 크게 놓아 라벨이 크게 보이게 한다. 넓적한 것일수록 작게, 작은 사진은 흐려지지 않는 데까지만
  const wide = x1 - x0 + 3, tall = y1 - y0 + 3, size = Math.min(1.34 - 0.38 * Math.min(1.8, wide / tall), (GROW * tall) / shown); if (size < 0.75) return null;
  const s = size / tall, tilt = clear ? lean : 0, dx = ((x0 + x1) / 2 - w / 2) * s, dy = ((y0 + y1) / 2 - h / 2) * s, [c, n] = [Math.cos(tilt), Math.sin(tilt)];
  return { how: clear ? 'cut' : plate ? 'plate' : 'fill', at: [0.5 - (c * dx - n * dy), (clear ? 0.51 : 0.46) - (n * dx + c * dy), w * s, h * s], tilt, ground: color };
}

// ── 병 그림 ── 라벨 자리[가운데 높이, 높이, 폭]는 그림(240×792) 위의 px
const SERIF = 'Georgia-Bold', MINCHO = 'HiraMinProN-W6'; // 로마자 · 한자와 가나
const LABEL: Record<Art, { box: [number, number, number]; ink: string }> = {
  whisky: { box: [530, 210, 152], ink: '4d3110' }, clear: { box: [530, 210, 152], ink: '24394f' }, red: { box: [552, 188, 156], ink: '4a1220' },
  white: { box: [597, 146, 160], ink: '4d4517' }, spark: { box: [618, 112, 176], ink: '4b3a10' }, beer: { box: [580, 148, 150], ink: '6b3a0c' }, sake: { box: [590, 182, 144], ink: '23211f' },
};
export function artOf({ cat, cl }: { cat: Cat; cl: string }): Art {
  if (cat === 'wine') return cl === 'white' || cl === 'spark' ? cl : 'red';
  return cat !== 'whisky' ? cat : ['gin', 'vodka', 'agave'].includes(cl) ? 'clear' : 'whisky';
}

// 라벨에 적을 이름 — 낱말 사이에서만 줄을 나눠, 자리를 가장 크게 채우는 줄 수를 고른다. 사케의 짧은 한자 이름은 진짜 라벨처럼 세로로 쓴다
export function label(name: string, art: Art, measure: Measure): Txt[] {
  const { box: [y, tall, wide], ink } = LABEL[art], font = /[\u3040-\u30ff\u3400-\u9fff]/.test(name) ? MINCHO : SERIF, words = name.split(' '), w = (s: string) => measure([s], font)[0] / 100;
  const set = (lines: string[], size: number, gap: number): Txt[] => lines.map((text, j) => ({ text, x: 120, y: y + (j - (lines.length - 1) / 2) * size * gap, size, font, color: ink }));
  if (art === 'sake' && /^[\u3005\u3041-\u3096\u30a1-\u30fa\u3400-\u9fff]{2,6}$/.test(name)) return set([...name], Math.min(wide * 0.6, tall / (name.length * 1.05)), 1.05);
  let best: { lines: string[]; size: number } = { lines: [name], size: 0 };
  for (let max = 1; max <= Math.min(5, words.length); max++) {
    // 폭을 조금씩 줄여 가며 max 줄 안에 담기는 가장 좁은 폭을 찾는다
    const wrap = (limit: number) => { const lines: string[] = []; for (const word of words) { const last = lines[lines.length - 1]; if (last && w(`${last} ${word}`) <= limit) lines[lines.length - 1] = `${last} ${word}`; else lines.push(word); } return lines; };
    let limit = w(name); while (wrap(limit * 0.94).length <= max && limit > 0.1) limit *= 0.94;
    const lines = wrap(limit), size = Math.min(58, wide / Math.max(...lines.map(w)), tall / (lines.length * 1.16));
    if (size > best.size * 1.02) best = { lines, size };
  }
  return set(best.lines, best.size, 1.16);
}

// 술 하나의 표지. uri: 받아 둔 상품 사진(없으면 null) · size: 그려 둘 한 변(px) · room: 사진을 읽어 둘 자리.
// 쓸 만한 사진이 없으면 병 그림으로, 그마저 읽지 못하면 null. real 이면 진짜 사진만 쓴다
export function coverOf(star: Star, uri: string | null, size: number, lean: number, room: Uint8Array, { art, picture, measure }: Props, real = false): Shot | null {
  const read = (from: string, limit: number, texts: Txt[] = []): Shot | null => { const [w, h] = picture(from, texts, room, limit), how = w > 2 && h > 2 ? frame(room, w, h, size * 0.9, lean) : null; return how && { px: room, w, h, ...how }; };
  const kind = artOf(star), photo = uri && read(uri, Math.min(READ, Math.round(size * 1.6)));
  return photo || (real ? null : read(art[kind], READ, label(star.label, kind, measure))); // 라벨 자리는 그림의 원래 크기로 재므로 줄여 읽지 않는다
}
