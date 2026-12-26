// 술 카드 — 벽을 채울 술과 그 가운데 크게 보여 줄 술을 별자리(주종)마다 골고루 뽑아, 상품 사진을 카드 한 장에 하나씩 담는다. 사진은 오려 내지 않고 있는 그대로 쓴다.
// 사진이 없거나 너무 작으면, 원래 이름을 라벨에 적은 병 그림이 대신 들어간다.
import type { Cat } from '../data/bottles';
import { isFavorite } from '../collection/favorites';
import type { Txt } from '../../modules/bu-video';
import { alike } from './stars';
import type { Star } from './stars';

export const MOST = 3, CROWD = 24; // 크게 보여 줄 술의 최대 수 — 영상이 늘어지지 않으면서 이름을 읽을 시간을 남긴다 · 벽에 쓰는 술의 최대 수
export const CARD = { w: 660, h: 790 }; // 카드의 크기(px)
const READ = 1000, GLANCE = 420; // 사진을 읽어 오는 최대 크기(px) — 크게 보여 줄 술 · 벽에만 있는 술
const SHARP = 2.3; // 사진을 이보다 크게 키우면 흐려 보인다

type Four = [number, number, number, number];
export interface Shot {
  px: Uint8Array; w: number; h: number; // 앞곱 RGBA, 위쪽 행부터
  view: Four; // 카드에 보일 자리 — 사진의 폭과 높이를 1 로 본 왼쪽, 위, 폭, 높이. 사진 밖은 ground 로 채운다
  ground: [number, number, number]; // 사진의 바탕색(0–1)
  plate: boolean; // 바탕이 밝고 고르다 — 바탕을 주종의 색으로 물들인다
}
export interface Card extends Shot { star: number; cat: Cat } // star: 별의 번호
export interface Deck { cards: Card[]; main: number } // 앞의 main 장이 크게 보여 줄 술, 보여 줄 차례대로
export type Art = 'whisky' | 'clear' | 'red' | 'white' | 'spark' | 'beer' | 'sake';
export interface Props {
  photo: (id: string) => Promise<string | null>; // 상품 사진을 받아 둔 파일. 없으면 null
  art: Record<Art, string>; // 사진이 없는 술에 쓰는 병 그림
  picture: (uri: string, texts: Txt[], pixels: Uint8Array, limit: number) => number[]; // 그림을 읽고 [폭, 높이]. 실패하면 []
  measure: (texts: string[], font: string) => number[];
}

// 밝은 바탕이 양옆으로 갈수록 살짝 어두운 사진은 카드에 네모 자국이 남는다 — 줄마다 양 끝을 바탕색에 맞추고, 그 사이도 같은 비율로 밝힌다(px 를 고친다)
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
    for (let x = 0, i = y * w * 4 + c; x < w; x++, i += 4) px[i] = Math.min(255, (px[i] * g) / (a + ((b - a) * x) / (w - 1)));
  });
}

// 사진을 카드에 놓는 방법 — 가장자리가 한 가지 색이면 그 안의 병이 카드에 알맞게 차도록 놓고, 배경까지 찍힌 사진이면 카드를 가득 채운다.
// 지나치게 키워야 하는 작은 사진은 쓰지 않는다(null)
export function frame(px: Uint8Array, w: number, h: number): Omit<Shot, 'px' | 'w' | 'h'> | null {
  const part = (i: number, c: number) => px[i + c] + 255 - px[i + 3]; // 투명한 곳은 흰 바탕으로 본다
  const rim: number[] = [];
  for (let k = 0.01; k < 1; k += 0.02) { const x = Math.floor(k * w), y = Math.floor(k * h); rim.push(w + x, (h - 2) * w + x, y * w + 1, y * w + w - 2); }
  const ground = [0, 1, 2].map((c) => rim.map((i) => part(i * 4, c)).sort((a, b) => a - b)[rim.length >> 1]);
  const apart = (i: number) => Math.max(Math.abs(part(i, 0) - ground[0]), Math.abs(part(i, 1) - ground[1]), Math.abs(part(i, 2) - ground[2]));
  const view = (cx: number, cy: number, k: number): Four => [(cx - CARD.w / k / 2) / w, (cy - CARD.h / k / 2) / h, CARD.w / k / w, CARD.h / k / h]; // k: 사진을 키우는 배율
  const made = (at: Four, plate: boolean) => ({ view: at, ground: ground.map((v) => v / 255) as Shot['ground'], plate });
  if (rim.filter((i) => apart(i * 4) < 14).length < rim.length * 0.72) {
    const k = Math.max(CARD.w / w, CARD.h / h);
    return k > SHARP ? null : made(view(w / 2, h / 2, k * 1.012), false); // 사진의 테두리 선이 카드 끝에 걸리지 않게 살짝 더 키운다
  }
  const plate = Math.min(...ground) > 214;
  if (plate) level(px, w, h, ground);
  let x0 = w, x1 = 0, y0 = h, y1 = 0; // 바탕과 다른 것이 있는 자리
  for (let y = 0; y < h; y += 3) for (let x = 0; x < w; x += 3) if (apart((y * w + x) * 4) > 22) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const wide = x1 - x0 + 3, tall = y1 - y0 + 3, k = Math.min((CARD.w * 0.8) / wide, (CARD.h * 0.87) / tall, SHARP);
  if (x1 <= x0 || Math.max((tall * k) / CARD.h, (wide * k) / CARD.w) < 0.6) return null;
  return made(view((x0 + x1) / 2, (y0 + y1) / 2, k), plate);
}

// 사진이 없는 술의 병 — 라벨 자리[가운데 높이, 높이, 폭]는 병 그림(240×792) 위의 px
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
export function label(name: string, art: Art, measure: Props['measure']): Txt[] {
  const { box: [y, tall, wide], ink } = LABEL[art], font = /[\u3040-\u30ff\u3400-\u9fff]/.test(name) ? MINCHO : SERIF, words = name.split(' '), w = (s: string) => measure([s], font)[0] / 100;
  const set = (lines: string[], size: number, gap: number): Txt[] => lines.map((text, j) => ({ text, x: 120, y: y + (j - (lines.length - 1) / 2) * size * gap, size, font, color: ink, alpha: 1, shadow: 0 }));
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

// 자리 나누기 — 주종마다 별의 수에 비례하되, 자리가 되는 한 하나씩은 준다
export function seats(counts: number[], total: number): number[] {
  const all = counts.reduce((a, b) => a + b, 0), share = counts.map((c) => (c * total) / all), out = counts.map((c, k) => (k < total ? Math.min(c, Math.max(1, Math.floor(share[k]))) : 0));
  for (;;) {
    const left = total - out.reduce((a, b) => a + b, 0), order = counts.map((_, k) => k).sort((a, b) => share[b] - out[b] - (share[a] - out[a]));
    const k = left > 0 ? order.find((i) => out[i] < counts[i]) : left < 0 ? order.reverse().find((i) => out[i] > 1) : undefined;
    if (k === undefined) return out;
    out[k] += Math.sign(left);
  }
}

// 카드를 준비한다. 크게 보여 줄 술은 주종 안에서 관심(★) → 사진이 있는 술 → 내 취향과 닮은 술 차례로 고른다.
// 별이 적은 주종부터 보여 주고, 별이 가장 많은 주종의 술이 마지막에 남는다
export async function dress(stars: Star[], cats: { cat: Cat; count: number }[], radar: number[] | null, props: Props): Promise<Deck> {
  const counts = cats.map((c) => c.count), places = seats(counts, Math.min(MOST, stars.length)), crowd = seats(counts, Math.min(CROWD, stars.length)), star = (i: number) => Number(isFavorite(stars[i].id));
  const room = new Uint8Array(READ * READ * 4);
  const read = (uri: string, limit: number, texts: Txt[] = []): Shot | null => {
    const [w, h] = props.picture(uri, texts, room, limit), how = w > 2 && h > 2 ? frame(room, w, h) : null;
    return how && { px: room.slice(0, w * h * 4), w, h, ...how };
  };
  const rows = await Promise.all(cats.map(async ({ cat }, k) => {
    const own = stars.flatMap((s, i) => (s.cat === cat ? [i] : [])).sort((a, b) => star(b) - star(a) || alike(stars[b], radar) - alike(stars[a], radar) || b - a).slice(0, crowd[k]);
    const found = await Promise.all(own.map(async (i) => ({ i, uri: await props.photo(stars[i].id).catch(() => null) })));
    const card = (i: number, shot: Shot | null): Card[] => { // 사진이 없으면 병 그림
      const art = artOf(stars[i]), made = shot ?? read(props.art[art], READ, label(stars[i].label, art, props.measure)); // 라벨 자리는 그림의 원래 크기로 재므로 줄여 읽지 않는다
      return made ? [{ ...made, star: i, cat }] : [];
    };
    const main: { i: number; shot: Shot | null }[] = [], order = found.slice().sort((a, b) => star(b.i) - star(a.i) || Number(!!b.uri) - Number(!!a.uri));
    for (const { i, uri } of order) { if (main.length === places[k]) break; const shot = uri ? read(uri, READ) : null; if (shot || star(i)) main.push({ i, shot }); }
    for (const { i } of order) if (main.length < places[k] && !main.some((p) => p.i === i)) main.push({ i, shot: null });
    const rest = found.filter(({ i }) => !main.some((p) => p.i === i)).map(({ i, uri }) => ({ i, shot: uri ? read(uri, GLANCE) : null }));
    return { main: main.flatMap(({ i, shot }) => card(i, shot)), rest: [true, false].map((photo) => rest.filter(({ shot }) => !!shot === photo).flatMap(({ i, shot }) => card(i, shot))) };
  }));
  const main = Array.from({ length: MOST }, (_, n) => rows.flatMap((r) => (r.main[n] ? [r.main[n]] : []))).flat().reverse(); // 주종을 번갈아
  return { cards: [...main, ...rows.flatMap((r) => r.rest[0]), ...rows.flatMap((r) => r.rest[1])], main: main.length }; // 사진이 있는 술이 벽의 가운데에 놓이도록 앞에 둔다
}
