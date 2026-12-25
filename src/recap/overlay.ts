// 영상과 별 지도 위의 글자 — 인스타그램 스토리 권장 여백(위 14%, 아래 35%, 양옆 6%)을 피해 제목과 목록은 269~1248px 사이에 둔다.
// 마신 양·도수·순위로 읽힐 말은 쓰지 않는다(Apple 심사 1.4.3). 술은 '병'이 아니라 '종'으로 센다.
import { BU } from '../data/bottles';
import type { Cat, TastedRecord } from '../data/bottles';
import { countryName } from '../data/dogam';
import { tasteProfile } from '../analytics/taste';
import { isFavorite } from '../collection/favorites';
import { C, CAT_INK } from '../theme/tokens';
import { getLang, locale, tr } from '../i18n';
import type { Pic, Txt } from '../../modules/bu-video';
import { kind } from './names';
import type { Star } from './stars';
import { FEW, H, out, ROW, seg, W } from './timeline';
import type { Timeline } from './timeline';

// 글자를 놓을 때 필요한 장면 정보 — RecapScene 이 이 모양을 갖춘다
export interface Stage {
  stars: Star[]; births: number[]; topCat: Cat; time: Timeline;
  homes: { iso: string; t: number }[];
  edges: { a: number; b: number; t: number }[];
  screens(t: number): Float32Array;
}
export interface Options {
  records: TastedRecord[]; loved: string[]; names: boolean;
  art: { logo: string; shade: string; veil: string }; // 그림 파일 uri
  measure: (texts: string[], font: string) => number[]; // 글자 크기 100 일 때의 폭
}

const SB = 'Pretendard-SemiBold', RG = 'Pretendard-Regular', NUM = 'SpaceGrotesk-Bold';
const hex = (c: string) => c.replace('#', '');
const GOLD = hex(C.gold), WHITE = 'ffffff', SOFT = hex(C.muted), PALE = 'e6e5ec';
const catName = (c: Cat) => BU.cats[c].ko;
const stars = (n: number) => tr(`${n} ${n === 1 ? 'star' : 'stars'}`, `별 ${n}개`);
const countries = (n: number) => tr(`${n} ${n === 1 ? 'country' : 'countries'}`, `${n}개 나라`);

// 향미 6축(과일·꽃·오크·스파이스·스모크·단맛) 가운데 가장 큰 축이 은하의 이름이 된다
const galaxies = () => [
  tr('Fruity Galaxy', '과일빛 은하'), tr('Floral Galaxy', '꽃향기 은하'), tr('Oaky Galaxy', '오크빛 은하'),
  tr('Spicy Galaxy', '향신료 은하'), tr('Smoky Galaxy', '연기빛 은하'), tr('Sweet Galaxy', '달콤한 은하'),
];

// 글자 폭은 크기에 비례하므로 크기 100 일 때의 폭만 재서 기억한다
function ruler(measure: Options['measure']) {
  const known = new Map<string, number>();
  return (text: string, size: number) => {
    if (!known.has(text)) known.set(text, measure([text], SB)[0]);
    return (known.get(text)! * size) / 100;
  };
}
type Ruler = ReturnType<typeof ruler>;

// 한 줄에 들어갈 때까지 줄이고, 그래도 길면 두 줄로 나눈다(자르지 않는다)
export function fitLines(text: string, size: number, min: number, max: number, width: Ruler): { lines: string[]; size: number } {
  const all = width(text, 1);
  if (all * min <= max) return { lines: [text], size: Math.min(size, max / all) };
  const words = text.split(' ');
  let best = [text], wide = all;
  for (let i = 1; i < words.length; i++) {
    const pair = [words.slice(0, i).join(' '), words.slice(i).join(' ')], w = Math.max(width(pair[0], 1), width(pair[1], 1));
    if (w < wide) { wide = w; best = pair; }
  }
  return { lines: best, size: Math.min(min, max / wide) };
}

// ── 별 옆 이름표 ─────────────────────────────────────
const TAG = 38; // 글자 크기
interface Side { dx: number; dy: number; align: 'left' | 'right' | 'center' }
const SIDES: Side[] = [
  { dx: 34, dy: 0, align: 'left' }, { dx: -34, dy: 0, align: 'right' },
  { dx: 24, dy: -38, align: 'left' }, { dx: 24, dy: 38, align: 'left' }, { dx: -24, dy: -38, align: 'right' }, { dx: -24, dy: 38, align: 'right' },
  { dx: 0, dy: 50, align: 'center' }, { dx: 0, dy: -50, align: 'center' },
];
interface Tag { i: number; w: number; side: Side; from: number; to: number; cost: number }
type Box = [number, number, number, number];
const overlaps = (a: Box, b: Box, pad: number) => a[0] < b[2] + pad && a[2] > b[0] - pad && a[1] < b[3] + pad && a[3] > b[1] - pad;

// 선분이 상자 안을 지나는 길이(Liang–Barsky)
export function inside(ax: number, ay: number, bx: number, by: number, b: Box): number {
  const dx = bx - ax, dy = by - ay;
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[-dx, ax - b[0]], [dx, b[2] - ax], [-dy, ay - b[1]], [dy, b[3] - ay]]) {
    if (p === 0) { if (q < 0) return 0; continue; }
    if (p < 0) t0 = Math.max(t0, q / p); else t1 = Math.min(t1, q / p);
  }
  return t1 > t0 ? (t1 - t0) * Math.hypot(dx, dy) : 0;
}

// 떠 있는 동안 화면 안에 있고 다른 이름표와 겹치지 않는 쪽 가운데, 별과 선을 가장 덜 가리는 쪽을 고른다. 한번 정한 쪽은 바꾸지 않는다.
function place(stage: Stage, width: Ruler, tags: Tag[], i: number, from: number, to: number, yMin: number, yMax: number, group: Set<number>): Tag | null {
  const w = width(stage.stars[i].name, TAG);
  if (w > 520) return null;
  const box = (g: { i: number; w: number; side: Side }, xy: Float32Array): Box => {
    const x = xy[g.i * 2] + g.side.dx - (g.side.align === 'left' ? 0 : g.side.align === 'right' ? g.w : g.w / 2), y = xy[g.i * 2 + 1] + g.side.dy;
    return [x, y - TAG * 0.6, x + g.w, y + TAG * 0.6];
  };
  const times = [from, (from + to) / 2, to];
  let best: Tag | null = null;
  for (const side of SIDES) {
    const boxes = times.map((t) => box({ i, w, side }, stage.screens(t)));
    const fits = boxes.every((b, k) => b[0] >= 60 && b[2] <= W - 60 && b[1] >= yMin && b[3] <= yMax
      && !tags.some((g) => times[k] >= g.from - 0.05 && times[k] <= g.to + 0.05 && overlaps(b, box(g, stage.screens(times[k])), 14)));
    if (!fits) continue;
    let cost = 0;
    boxes.forEach((b, k) => {
      const t = times[k], xy = stage.screens(t);
      group.forEach((o) => { if (o !== i && stage.births[o] <= t && overlaps(b, [xy[o * 2], xy[o * 2 + 1], xy[o * 2], xy[o * 2 + 1]], 16)) cost += 60; });
      for (const e of stage.edges) if (e.t <= t && group.has(e.a)) cost += inside(xy[e.a * 2], xy[e.a * 2 + 1], xy[e.b * 2], xy[e.b * 2 + 1], [b[0] - 6, b[1], b[2] + 6, b[3]]);
    });
    if (!best || cost < best.cost) best = { i, w, side, from, to, cost };
    if (!cost) break;
  }
  return best;
}
const TOO_MESSY = 900; // 이보다 많이 가리면 이름표를 달지 않는다

// 이름을 먼저 보여 줄 순서 — 고른 다섯, 관심(★), 짧은 이름
const byRank = (loved: string[]) => {
  const score = (s: Star) => (loved.includes(s.id) ? 2 : 0) + (isFavorite(s.id) ? 1 : 0);
  return (a: Star, b: Star) => score(b) - score(a) || a.name.length - b.name.length;
};

export function makeOverlay(stage: Stage, o: Options): (t: number) => { texts: Txt[]; pics: Pic[] } {
  const { stars: list, births, time: T } = stage, width = ruler(o.measure), rank = byRank(o.loved);
  const profile = tasteProfile(o.records), first = list[0], n = list.length;
  const top = list.filter((s) => s.cat === stage.topCat);
  const families: Record<string, number> = {};
  top.forEach((s) => { families[s.cl] = (families[s.cl] || 0) + 1; });
  const family = BU.clusters[Object.entries(families).sort((a, b) => b[1] - a[1])[0][0]]?.ko;
  const peak = Math.max(0, ...(profile.radar ?? []));
  const galaxy = peak > 0 ? galaxies()[profile.radar!.indexOf(peak)] : tr(`${catName(stage.topCat)} Galaxy`, `${catName(stage.topCat)} 은하`);
  const loved = o.loved.map((id) => list.find((s) => s.id === id)).filter((s): s is Star => !!s);

  const opener = fitLines(o.names ? first.name : kind(first), 104, 72, 950, width);
  const lovedFit = loved.map((s) => fitLines(s.name, 58, 44, 806, width));
  const day = first.at ? new Date(first.at).toLocaleDateString(locale(), { year: 'numeric', month: getLang() === 'ko' ? 'numeric' : 'short', day: 'numeric' }).replace(/\.$/, '') : '';
  const dated = list.filter((s) => s.at), years = new Set(dated.map((s) => new Date(s.at).getFullYear())).size > 1;
  const month = (at: number) => new Date(at).toLocaleDateString(locale(), { month: 'long', ...(years && { year: 'numeric' }) });

  const everyone = new Set(list.map((_, i) => i));
  const byName = (ids: number[]) => ids.sort((a, b) => rank(list[a], list[b]));
  // 커지는 우주 — 0.4초마다 한 별씩 이름이 켜진다. 별이 몇 개뿐이면 모두 이름을 달고 장면이 끝날 때까지 둔다
  const born: Tag[] = [], few = n <= FEW;
  if (o.names && few) for (const i of byName([...everyone])) {
    // 태어날 때 화면 밖이면, 카메라가 물러나 별이 들어오는 때부터 단다
    for (let from = Math.max(births[i] + 0.08, T.grow + 0.45); from < T.grown - 0.5; from += 0.2) {
      const tag = place(stage, width, born, i, from, T.grown + 0.15, 600, 1640, everyone);
      if (tag && tag.cost < TOO_MESSY) { born.push(tag); break; }
    }
  }
  for (let slot = T.grow + 0.45; o.names && !few && slot < T.grown - 0.3; slot += 0.4) {
    const near = byName([...everyone].filter((i) => i > 0 && Math.abs(births[i] - slot) < 0.36 && births[i] < T.grown - 0.7 && !born.some((g) => g.i === i))).slice(0, 12);
    let pick: Tag | null = null;
    for (const i of near) {
      const tag = place(stage, width, born, i, births[i] + 0.08, Math.min(T.grown + 0.15, births[i] + 1.3), 600, 1640, everyone);
      if (tag && tag.cost < (pick?.cost ?? TOO_MESSY)) pick = tag;
      if (pick && !pick.cost) break;
    }
    if (pick) born.push(pick);
  }
  // 가장 빛나는 별자리 — 성도처럼 별 옆에 이름을 단다. 깨끗한 자리를 일곱까지 먼저 쓰고, 모자라면 다섯까지만 조금 가리는 자리를 쓴다
  const chart: Tag[] = [];
  const group = new Set([...everyone].filter((i) => list[i].cat === stage.topCat));
  if (o.names && T.chart < T.end) for (const [limit, mess] of [[7, 1], [5, TOO_MESSY]]) {
    for (const i of byName([...group]).slice(0, 40)) {
      if (chart.length >= limit) break;
      if (chart.some((g) => g.i === i)) continue;
      const tag = place(stage, width, chart, i, T.chart + 0.5 + chart.length * 0.12, T.chartEnd - 0.1, 645, 1600, group);
      if (tag && tag.cost < mess) chart.push(tag);
    }
  }
  // 별들의 고향 — 도는 동안 세 번, 그때 켜진 나라 중 기록이 가장 많은 곳과 그곳의 술 하나
  const homes: { from: number; to: number; text: string }[] = [];
  const homeText = (iso: string, from: Star[]) => {
    const more = from.length - 1;
    if (!o.names) return `${countryName(iso)} · ${stars(from.length)}`;
    const lines = from.sort(rank).map((s) => `${countryName(iso)} · ${s.name}${more ? tr(` +${more} more`, ` 외 ${more}종`) : ''}`);
    return lines.find((x) => width(x, 48) <= 900) ?? lines.sort((a, b) => width(a, 48) - width(b, 48))[0];
  };
  const span = 2.2 / 3;
  for (let k = 0; k < 3; k++) {
    const from = T.land + k * span;
    const c = stage.homes.filter((x) => x.t >= from - 0.25 && x.t < from + span - 0.1)
      .map((x) => ({ ...x, stars: list.filter((s) => s.iso === x.iso) })).sort((a, b) => b.stars.length - a.stars.length)[0];
    if (!c) continue;
    const at = Math.max(from, c.t);
    if (homes.length) homes[homes.length - 1].to = at; // 다음 나라가 켜질 때까지 남겨 둔다
    homes.push({ from: at, to: T.back, text: homeText(c.iso, c.stars) });
  }
  const signs = profile.catMix.filter((c) => c.count > 1).length; // 별이 둘은 있어야 이어진 별자리다
  const summary = [tr(stars(n), `별 ${n}`), signs ? tr(`${signs} ${signs === 1 ? 'constellation' : 'constellations'}`, `별자리 ${signs}`) : '',
    stage.homes.length ? tr(countries(stage.homes.length), `나라 ${stage.homes.length}`) : ''].filter(Boolean).join('  ·  ');

  return (t) => {
    const texts: Txt[] = [];
    // a초에 떠올라 b초에 사라지는 글자
    const put = (text: string, y: number, size: number, font: string, color: string, a: number, b: number, more: Partial<Txt> = {}) => {
      const alpha = Math.min(out(seg(t, a, a + 0.35)), 1 - seg(t, b - 0.28, b));
      if (text && alpha > 0) texts.push({ text, x: W / 2, y: y + (1 - out(seg(t, a, a + 0.45))) * 26, size, font, color, alpha, maxWidth: 950, ...more });
    };
    const tags = (from: Tag[]) => {
      const xy = stage.screens(t);
      for (const g of from) {
        const alpha = Math.min(out(seg(t, g.from, g.from + 0.25)), 1 - seg(t, g.to - 0.22, g.to));
        if (alpha <= 0) continue;
        const push = 1 + ((1 - alpha) * 10) / Math.hypot(g.side.dx, g.side.dy); // 별에서 살짝 떨어졌다가 붙는다
        texts.push({ text: list[g.i].name, x: xy[g.i * 2] + g.side.dx * push, y: xy[g.i * 2 + 1] + g.side.dy * push, size: TAG, font: SB, color: WHITE, alpha, align: g.side.align });
      }
    };
    texts.push({ text: 'Bottle Universe', x: 456, y: 293, size: 32, font: NUM, color: WHITE, alpha: 0.9, align: 'left' });
    // 첫 문장
    const hello = 1 - seg(t, 0.85, 1.12);
    if (hello > 0) [tr('Every universe', '모든 우주는'), tr('starts with one star', '별 하나에서 시작돼요')]
      .forEach((text, i) => texts.push({ text, x: W / 2, y: 420 + i * 98, size: 74, font: SB, color: WHITE, alpha: hello, maxWidth: 950 }));
    // 첫 별
    const two = opener.lines.length > 1, under = two ? 462 + opener.size * 1.18 + 88 : 580;
    put(day, 384, 44, NUM, GOLD, T.born, 2.85, { tracking: 2 });
    opener.lines.forEach((line, i) => put(line, two ? 462 + i * opener.size * 1.18 : 478, opener.size, SB, WHITE, 1.3 + i * 0.05, 2.85));
    put(tr('My first star', '나의 첫 별'), under, 44, RG, SOFT, 1.4, 2.85);
    // 커지는 우주
    if (t > T.grow && t < T.grown + 0.4) {
      let k = 1; while (k < n && births[k] <= t) k++;
      const at = list[k - 1].at;
      put(at ? month(at) : '', 384, 44, SB, GOLD, T.grow + 0.3, T.grown + 0.3);
      put(stars(k), 478, 104, SB, WHITE, T.grow + 0.3, T.grown + 0.3);
      tags(born);
    }
    // 가장 빛나는 별자리
    put(tr('Brightest constellation', '가장 빛나는 별자리'), 384, 44, SB, GOLD, T.chart + 0.05, T.chartEnd + 0.15);
    put(catName(stage.topCat), 480, 110, SB, WHITE, T.chart + 0.15, T.chartEnd + 0.15);
    put([stars(top.length), family].filter(Boolean).join(' · '), 584, 44, RG, SOFT, T.chart + 0.25, T.chartEnd + 0.15);
    if (t > T.chart + 0.4 && t < T.chartEnd) tags(chart);
    // 별들의 고향
    if (t > T.globe && t < T.back + 0.1) {
      put(tr('Where my stars come from', '별들의 고향'), 384, 44, SB, GOLD, T.globe + 0.25, T.back + 0.1);
      put(countries(Math.max(1, stage.homes.filter((c) => c.t <= t).length)), 480, 110, SB, WHITE, T.globe + 0.4, T.back + 0.1);
      for (const c of homes) {
        const alpha = Math.min(out(seg(t, c.from, c.from + 0.12)), 1 - seg(t, c.to - 0.08, c.to));
        if (alpha > 0) texts.push({ text: c.text, x: W / 2, y: 590, size: 48, font: SB, color: WHITE, alpha, maxWidth: 950 });
      }
    }
    // 내가 아끼는 별 — 별이 자리에 서면 이름이 켜진다
    put(tr('Stars I treasure', '내가 아끼는 별'), 392, 56, SB, GOLD, T.loved + 0.25, T.lovedEnd + 0.15);
    loved.forEach((s, i) => {
      const at = T.loved + 0.7 + i * 0.13, until = T.lovedEnd + 0.15, y = ROW.y + i * ROW.gap, f = lovedFit[i], twin = f.lines.length > 1;
      f.lines.forEach((line, j) => put(line, twin ? y - 26 + j * 47 : y, twin ? Math.min(42, f.size) : f.size, SB, WHITE, at, until, { x: 206, align: 'left', maxWidth: 830 }));
      put(kind(s), y + (twin ? 66 : 56), twin ? 33 : 36, RG, hex(CAT_INK[s.cat]), at + 0.06, until, { x: 206, align: 'left', maxWidth: 800 });
    });
    // 마무리
    const stay = T.end + 9;
    put(tr('My universe is a', '나의 우주는'), 384, 44, SB, GOLD, T.card + 0.1, stay);
    put(galaxy, 484, 118, SB, WHITE, T.card + 0.2, stay);
    put(summary, 592, 46, RG, PALE, T.card + 0.4, stay);
    return { texts, pics: [{ uri: o.art.logo, x: 390, y: 262, w: 58, h: 58, alpha: 0.95 }] };
  };
}

// ── 나의 별 지도 ─────────────────────────────────────
// 모든 이름을 담은 이미지. 위는 별자리, 아래는 주종별 이름. 이름이 많으면 글자가 너무 작아지지 않게 여러 장으로 나눈다.
export const POSTER = { shift: 231, zoom: 1.34 }; // 별자리를 위쪽에 크게 두는 카메라
export const PAGE = 60; // 한 장에 담는 이름 수
export interface Poster { only: Set<number> | null; texts: Txt[]; pics: Pic[] }
interface Group { cat: Cat; total: number; ids: number[] }

// 주종 순서로 이어 담고, 한 장에 PAGE 개를 넘지 않게 고르게 나눈다
export function pages(list: Star[]): Group[][] {
  const cats: Cat[] = ['whisky', 'wine', 'beer', 'sake'], of = (cat: Cat, ids: number[]) => ids.filter((i) => list[i].cat === cat);
  const every = list.map((_, i) => i), all = cats.flatMap((cat) => of(cat, every)), size = Math.ceil(all.length / Math.ceil(all.length / PAGE));
  const out: Group[][] = [];
  for (let k = 0; k < all.length; k += size) {
    const ids = all.slice(k, k + size);
    out.push(cats.map((cat) => ({ cat, total: of(cat, every).length, ids: of(cat, ids) })).filter((g) => g.ids.length));
  }
  return out;
}

// 이름을 줄바꿈하며 흘려 넣고, 높이에 맞는 가장 큰 글자 크기를 고른다
const DOT = '  ·  ', HEAD = 40, SKIP = 16, LINE = 1.5;
export function flow(groups: string[][], measure: Options['measure'], tall = 735, wide = 956) {
  const gap = measure([DOT], RG)[0] / 100, widths = groups.map((g) => measure(g, RG).map((w) => w / 100));
  const wrap = (size: number) => groups.map((names, j) => {
    const lines: string[] = []; let line = '', used = 0;
    names.forEach((name, i) => {
      const w = widths[j][i] * size;
      if (line && used + gap * size + w > wide) { lines.push(line); line = name; used = w; } else { used += (line ? gap * size : 0) + w; line = line ? line + DOT + name : name; }
    });
    return [...lines, line];
  });
  const height = (rows: string[][], size: number) => rows.reduce((sum, r) => sum + HEAD + r.length * size * LINE, 0) + (groups.length - 1) * SKIP;
  let size = 44, rows = wrap(size);
  while (height(rows, size) > tall && size > 8) { size -= 0.5; rows = wrap(size); }
  return { size, rows, height: height(rows, size) };
}

function period(list: Star[]): string {
  const at = list.map((s) => s.at).filter(Boolean);
  if (!at.length) return '';
  const a = new Date(at[0]), b = new Date(at[at.length - 1]), year = (d: Date) => d.getFullYear();
  const en = (d: Date) => d.toLocaleDateString('en-US', { month: 'short' });
  if (year(a) !== year(b)) return tr(`${en(a)} ${year(a)} – ${en(b)} ${year(b)}`, `${year(a)}년 ${a.getMonth() + 1}월 – ${year(b)}년 ${b.getMonth() + 1}월`);
  if (a.getMonth() === b.getMonth()) return tr(`${en(a)} ${year(a)}`, `${year(a)}년 ${a.getMonth() + 1}월`);
  return tr(`${en(a)} – ${en(b)} ${year(a)}`, `${year(a)}년 ${a.getMonth() + 1}–${b.getMonth() + 1}월`);
}

export function makePosters(stage: Stage, o: Options): Poster[] {
  const list = stage.stars, split = pages(list);
  const about = [period(list), tr(stars(list.length), `별 ${list.length}`), ...(stage.homes.length ? [tr(countries(stage.homes.length), `나라 ${stage.homes.length}`)] : [])];
  return split.map((groups, page) => {
    const texts: Txt[] = [], fit = flow(groups.map((g) => g.ids.map((i) => list[i].name)), o.measure);
    const put = (text: string, x: number, y: number, size: number, font: string, color: string, more: Partial<Txt> = {}) => texts.push({ text, x, y, size, font, color, alpha: 1, maxWidth: 1000, ...more });
    put('Bottle Universe', 456, 293, 32, NUM, WHITE, { align: 'left' });
    put(tr('My Star Map', '나의 별 지도'), W / 2, 388, 88, SB, WHITE);
    put([...about, ...(split.length > 1 ? [`${page + 1}/${split.length}`] : [])].filter(Boolean).join('  ·  '), W / 2, 474, 38, RG, PALE);
    let y = 1130 + (735 - fit.height) / 2;
    groups.forEach((g, j) => {
      put(`${catName(g.cat)} ${g.total}`, W / 2, y + 16, 28, SB, hex(CAT_INK[g.cat]));
      y += HEAD;
      for (const line of fit.rows[j]) { put(line, W / 2, y + fit.size * 0.72, fit.size, RG, 'f6f5fa'); y += fit.size * LINE; }
      y += SKIP;
    });
    const { logo, shade, veil } = o.art;
    return {
      only: split.length > 1 ? new Set(groups.flatMap((g) => g.ids)) : null, texts,
      // 글자 뒤만 살짝 가라앉힌다
      pics: [{ uri: veil, x: 0, y: 190, w: W, h: 400, alpha: 0.8 }, { uri: shade, x: 0, y: 1070, w: W, h: H - 1070, alpha: 1 }, { uri: logo, x: 390, y: 262, w: 58, h: 58, alpha: 1 }],
    };
  });
}
