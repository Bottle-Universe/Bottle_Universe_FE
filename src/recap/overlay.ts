// 영상과 별 지도 위의 글자 — 인스타그램 스토리 권장 여백(위 14%, 양옆 6%)을 피해 제목은 269px 아래에 둔다. 서비스 라벨은 늘 맨 아래에 둔다.
// 마신 양·도수·순위로 읽힐 말은 쓰지 않는다(Apple 심사 1.4.3). 술은 '병'이 아니라 '종'으로 센다.
import { BU } from '../data/bottles';
import type { Cat, TastedRecord } from '../data/bottles';
import { countryName } from '../data/dogam';
import { radarAxes, tasteShift } from '../analytics/taste';
import { isFavorite } from '../collection/favorites';
import { C, CAT_INK } from '../theme/tokens';
import { locale, tr } from '../i18n';
import type { Pic, Txt } from '../../modules/bu-video';
import type { Card } from './cast';
import { kind } from './names';
import type { Orb } from './palate';
import { AROMA, LABEL, logoAt, TONES } from './shapes';
import { FOOT } from './wall';
import type { Look } from './shapes';
import type { Star } from './stars';
import { FEW, glide, H, mix, out, seg, W } from './timeline';
import type { Timeline } from './timeline';
import type { Home } from './tour';

// 글자를 놓을 때 필요한 장면 정보 — RecapScene 이 이 모양을 갖춘다
export interface Stage {
  stars: Star[]; births: number[]; cats: { cat: Cat; count: number }[]; time: Timeline;
  homes: Home[];
  cast: Card[]; // 넘겨 볼 카드, 보여 주는 순서대로
  orbs: Orb[]; // 내 취향을 이루는 향과 맛, 센 것부터
  edges: { a: number; b: number; t: number }[];
  screens(t: number): Float32Array;
  look(t: number): Look | null;
}
export interface Options {
  records: TastedRecord[]; names: boolean;
  nickname: string | null; // 제목에 쓸 이름. 없으면 '나의 우주'
  art: { logo: string; shade: string; veil: string }; // 그림 파일 uri
  measure: (texts: string[], font: string) => number[]; // 글자 크기 100 일 때의 폭
}

const SB = 'Pretendard-SemiBold', RG = 'Pretendard-Regular', NUM = 'SpaceGrotesk-Bold';
const hex = (c: string) => c.replace('#', '');
const GOLD = hex(C.gold), WHITE = 'ffffff', SOFT = hex(C.muted), PALE = 'e6e5ec';
const catName = (c: Cat) => BU.cats[c].ko;
const stars = (n: number) => tr(`${n} ${n === 1 ? 'star' : 'stars'}`, `별 ${n}개`);
const blend = (a: string, b: string, k: number) => [0, 2, 4].map((i) => Math.round(mix(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), k)).toString(16).padStart(2, '0')).join('');
const countries = (n: number) => tr(`${n} ${n === 1 ? 'country' : 'countries'}`, `${n}개 나라`);

// 글자 폭은 크기에 비례하므로 크기 100 일 때의 폭만 재서 기억한다
function ruler(measure: Options['measure'], font = SB) {
  const known = new Map<string, number>();
  return (text: string, size: number) => {
    if (!known.has(text)) known.set(text, measure([text], font)[0]);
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
const TAG = 38, TAG_MIN = 32, TAG_TINY = 26, TAG_LINE = 1.2; // 글자 크기 · 긴 이름은 한 줄에 맞춰 여기까지 줄인다 · 이보다 작으면 읽을 수 없다 · 두 줄일 때 줄 간격
const TAG_WIDE = [520, 360, 260, 700]; // 이 폭을 넘는 이름은 두 줄로 나눈다. 자리가 없으면 더 좁게, 아주 긴 이름은 더 넓게 나눠 본다
interface Side { dx: number; dy: number; align: 'left' | 'right' | 'center' }
const SIDES: Side[] = [
  { dx: 34, dy: 0, align: 'left' }, { dx: -34, dy: 0, align: 'right' },
  { dx: 24, dy: -38, align: 'left' }, { dx: 24, dy: 38, align: 'left' }, { dx: -24, dy: -38, align: 'right' }, { dx: -24, dy: 38, align: 'right' },
  { dx: 0, dy: 50, align: 'center' }, { dx: 0, dy: -50, align: 'center' },
  // 화면 가장자리에 있는 별 — 별 위아래에서 안쪽으로 뻗는다
  { dx: 90, dy: 62, align: 'right' }, { dx: 90, dy: -62, align: 'right' }, { dx: -90, dy: 62, align: 'left' }, { dx: -90, dy: -62, align: 'left' },
];
// 별이 몇 개뿐인데 다닥다닥 모였을 때 — 한두 줄 건너에라도 이름을 단다
const FAR: Side[] = [
  { dx: 40, dy: 84, align: 'left' }, { dx: 40, dy: -84, align: 'left' }, { dx: -40, dy: 84, align: 'right' }, { dx: -40, dy: -84, align: 'right' },
  { dx: 40, dy: 128, align: 'left' }, { dx: -40, dy: 128, align: 'right' }, { dx: 0, dy: 104, align: 'center' }, { dx: 0, dy: -104, align: 'center' },
];
interface Label { i: number; lines: string[]; size: number; w: number; more: number; side: Side } // more: 두 줄일 때 위아래로 더 차지하는 높이
interface Tag extends Label { from: number; to: number; cost: number }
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

// 별이 크게 보이는 만큼 이름표를 떨어뜨린다 — 카메라가 가까울 때와, 별빛을 키워 그리는 마지막 장면
const roomy = (t: number, T: Timeline) => (t < T.count ? 1 + 0.9 * Math.max(0, Math.min(1, (11 - T.camera(t).r) / 7)) : 1.3);
const middle = (g: Label, y: number, far: number) => y + g.side.dy * far + Math.sign(g.side.dy) * g.more; // 이름표의 가운데 높이
function box(g: Label, xy: Float32Array, far: number): Box {
  const x = xy[g.i * 2] + g.side.dx * far - (g.side.align === 'left' ? 0 : g.side.align === 'right' ? g.w : g.w / 2), y = middle(g, xy[g.i * 2 + 1], far), half = g.size * 0.6 + g.more;
  return [x, y - half, x + g.w, y + half];
}
const TOO_MESSY = 900; // 별과 선을 이보다 많이 가리면 이름표를 달지 않는다
// 떠 있는 동안 화면 안에 있고 다른 이름표와 겹치지 않는 쪽 가운데, 별과 선을 가장 덜 가리는 쪽을 고른다. 한번 정한 쪽은 바꾸지 않는다. most: 가리는 정도가 이보다 작아야 한다
function place(stage: Stage, width: Ruler, tags: Tag[], i: number, from: number, to: number, yMin: number, yMax: number, group: Set<number>, sides = SIDES, wide = TAG_WIDE[0], most = TOO_MESSY): Tag | null {
  const { lines, size } = fitLines(stage.stars[i].name, TAG, TAG_MIN, wide, width);
  if (size < TAG_TINY) return null;
  const label = { i, lines, size, w: Math.max(...lines.map((x) => width(x, size))), more: ((lines.length - 1) * size * TAG_LINE) / 2 };
  // 별이 떠오르는 동안은 빠르게 움직이므로 촘촘히(1/15초), 그 뒤로는 드문드문, 우주가 도는 마지막 장면은 0.2초마다 살핀다. 정해진 눈금의 시각만 써서 같은 순간을 두 번 계산하지 않는다
  const times: number[] = [], last = Math.min(to, stage.time.end);
  const step = from < stage.time.grown ? 9 : 3;
  for (let k = Math.floor(from * 15); k / 15 < last; k += k / 15 < stage.time.grown ? 1 : step - (k % step)) times.push(k / 15);
  times.push(last);
  const at = times.map((t) => stage.screens(t)), far = times.map((t) => roomy(t, stage.time));
  const others = tags.map((g) => at.map((xy, k) => (times[k] >= g.from - 0.1 && times[k] <= g.to + 0.1 ? box(g, xy, far[k]) : null))); // 먼저 놓은 이름표가 떠 있을 때의 자리
  let best: Tag | null = null;
  for (const side of sides) {
    const boxes = at.map((xy, k) => box({ ...label, side }, xy, far[k]));
    const fits = boxes.every((b, k) => b[0] >= 60 && b[2] <= W - 60 && b[1] >= yMin && b[3] <= yMax && !others.some((o) => o[k] && overlaps(b, o[k], 14)));
    if (!fits) continue;
    let cost = 0; const least = best?.cost ?? most, every = step === 9 ? 5 : 2; // every: 가리는 정도는 대강만 재도 된다
    for (let k = 0; k < boxes.length && cost < least; k++) {
      if (k % every && k < boxes.length - 1) continue;
      const b = boxes[k], t = times[k], xy = at[k];
      group.forEach((o) => { if (o !== i && stage.births[o] <= t && overlaps(b, [xy[o * 2], xy[o * 2 + 1], xy[o * 2], xy[o * 2 + 1]], 16)) cost += 60; });
      for (const e of stage.edges) if (e.t <= t && group.has(e.a)) cost += inside(xy[e.a * 2], xy[e.a * 2 + 1], xy[e.b * 2], xy[e.b * 2 + 1], [b[0] - 6, b[1], b[2] + 6, b[3]]);
    }
    if (cost < least) best = { ...label, side, from, to, cost };
    if (!cost) break;
  }
  return best;
}

// 이름을 먼저 보여 줄 순서 — 관심(★), 그다음 짧은 이름
const rank = (a: Star, b: Star) => Number(isFavorite(b.id)) - Number(isFavorite(a.id)) || a.name.length - b.name.length;

export function makeOverlay(stage: Stage, o: Options): (t: number) => { texts: Txt[]; pics: Pic[] } {
  const { stars: list, births, cats, time: T } = stage, width = ruler(o.measure), wide = ruler(o.measure, NUM), n = list.length;
  const top = cats[0].cat, tie = cats.filter((c) => c.count === cats[0].count).length > 1;
  const families: Record<string, number> = {};
  list.filter((s) => s.cat === top).forEach((s) => { families[s.cl] = (families[s.cl] || 0) + 1; });
  const family = BU.clusters[Object.entries(families).sort((a, b) => b[1] - a[1])[0][0]]?.ko;
  const owner = o.nickname ? tr(`${o.nickname}'s`, `${o.nickname}의`) : tr('My', '나의'), title = tr(`${owner} Universe`, `${owner} 우주`);
  const years = new Set(list.filter((s) => s.at).map((s) => new Date(s.at).getFullYear())).size > 1;
  const month = (at: number) => new Date(at).toLocaleDateString(locale(), { month: 'long', ...(years && { year: 'numeric' }) });

  // ── 1막: 제목 ── 글자마다 따로 떠오르고, 함께 위로 올라가며 작아진다. 우주가 도는 마지막 장면에서 그 자리에 다시 떠오른다
  const MID = 930, big = fitLines(title, 200, 132, 930, width), small = Math.min(94, 930 / width(title, 1));
  const pace = Math.min(0.045, 0.4 / title.length), tall = big.lines.length > 1; // 긴 제목도 0.4초 안에 모두 떠오르게 한다
  const letters = big.lines.flatMap((line, row) => [...line].map((ch, i, all) => {
    const before = big.lines.slice(0, row).reduce((sum, l) => sum + l.length + 1, 0) + all.slice(0, i).join('').length;
    const left = (text: string, end: number, size: number) => width(text.slice(0, end + ch.length), size) - width(ch, size); // 앞 글자까지의 폭
    return {
      ch, order: before, x0: W / 2 - width(line, big.size) / 2 + left(line, all.slice(0, i).join('').length, big.size), y0: MID + (row - (big.lines.length - 1) / 2) * big.size * 1.16,
      x1: W / 2 - width(title, small) / 2 + left(title, before, small),
    };
  })).filter((c) => c.ch !== ' ');

  // ── 별 옆 이름표 ── 별이 몇 개뿐이면 모두 이름을 단다
  const everyone = new Set(list.map((_, i) => i)), few = n <= FEW, leave = Math.min(T.fall, T.dive) + 0.15;
  const byName = (ids: number[]) => ids.sort((a, b) => rank(list[a], list[b]));
  const born: Tag[] = [];
  const add = (i: number, from: number) => TAG_WIDE.some((max) => {
    const tag = place(stage, width, born, i, from, leave, 610, 1640, everyone, [...SIDES, ...FAR], max);
    return !!tag && born.push(tag) > 0;
  });
  if (o.names && few) for (const i of everyone) for (let from = births[i] + 0.1; from < leave - 0.6; from += 0.2) if (add(i, from)) break; // 그때 화면 밖이면 별이 보이는 때부터 단다
  for (let slot = T.born + 0.1; o.names && !few && slot < T.grown - 0.45; slot += slot < T.grow ? T.grow - slot : 0.3) { // 0.3초마다 갓 켜진 별 하나에 이름을 단다
    const near = byName([...everyone].filter((i) => births[i] <= slot && births[i] > slot - 0.3 && !born.some((g) => g.i === i))).slice(0, 24);
    let pick = null as Tag | null;
    for (const i of near) {
      pick = place(stage, width, born, i, slot, Math.min(leave, slot + 1.3), 610, 1640, everyone, SIDES, TAG_WIDE[0], pick?.cost) ?? pick;
      if (pick && !pick.cost) break;
    }
    if (pick) born.push(pick);
  }
  // 마지막에 우주가 도는 동안에도 이름이 하나둘 떴다 사라진다. 아직 안 나온 이름부터, 주종을 돌아가며 고른다
  const later: Tag[] = [], seen = new Set([...born.map((g) => g.i), ...stage.cast.map((c) => c.star)]);
  for (let k = 0, slot = T.finale + 1.1; o.names && slot < T.outro - 0.9; k++, slot += 0.5) {
    const cat = cats[k % cats.length].cat, first = (i: number) => (seen.has(i) ? 2 : 0) + (list[i].cat === cat ? 0 : 1);
    let pick = null as Tag | null;
    for (const i of byName([...everyone].filter((i) => !later.some((g) => g.i === i))).sort((a, b) => first(a) - first(b)).slice(0, 24)) for (const max of few ? TAG_WIDE : TAG_WIDE.slice(0, 1)) {
      if (pick && !pick.cost) break;
      pick = place(stage, width, later, i, slot, few ? T.outro + 0.1 : Math.min(T.outro + 0.1, slot + 1.5), 440, 1690, everyone, few ? [...SIDES, ...FAR] : SIDES, max, pick?.cost) ?? pick;
    }
    if (pick) later.push(pick);
  }

  // ── 2막: 별들의 고향 ── 이름을 보여 줄 나라가 켜질 때마다 그곳의 술 하나와 함께
  const homes: { from: number; to: number; text: string }[] = [], bye = T.dive + 0.35;
  const homeText = (iso: string, from: Star[]) => {
    const more = from.length - 1;
    if (!o.names) return `${countryName(iso)} · ${stars(from.length)}`;
    const lines = from.sort(rank).map((s) => `${countryName(iso)} · ${s.name}${more ? tr(` +${more} more`, ` 외 ${more}종`) : ''}`);
    return lines.find((x) => width(x, 48) <= 900) ?? lines.sort((a, b) => width(a, 48) - width(b, 48))[0];
  };
  for (const c of stage.homes.filter((x) => x.named)) {
    if (homes.length) homes[homes.length - 1].to = c.t; // 다음 나라가 켜질 때까지 남겨 둔다
    homes.push({ from: c.t, to: bye, text: homeText(c.iso, list.filter((s) => s.iso === c.iso)) });
  }

  // ── 3막: 몇 종 ── 숫자는 자리마다 굴러 멈추고, 다음 장면에서 제목 속의 숫자로 줄어든다
  const digits = [...String(n)], unit = tr('', '종'), gap = unit ? 0.05 : 0, tiny = 0.3; // tiny: 큰 숫자에 견준 단위의 크기
  const huge = Math.min(600, 900 / (digits.reduce((sum, d) => sum + wide(d, 1), 0) + gap + width(unit, tiny)));
  const leads = [ // 제목에서 숫자와 단위 뒤에 오는 말
    ...(T.cast < T.end && n > 1 ? [{ at: T.cast, text: tr(' drinks, starring', '이 모인 내 우주의 주인공들') }] : []),
    ...(T.bands < T.end ? [{ at: T.bands, text: tie ? tr(' drinks make up', '이 이루는') : tr(' drinks · brightest constellation', ' 가운데 가장 빛나는 별자리') }] : []),
  ];
  const met = (() => { // 첫 술에서 가장 최근의 술까지. 날짜를 모르는 기록이 있으면 기간을 빼고 쓴다
    const [from, to] = [list[0].at, list[n - 1].at].map((at) => (at ? month(at) : ''));
    if (!from || !to) return tr('Drinks I have met', '지금까지 만난 술');
    return from === to ? tr(`Drinks I met in ${to}`, `${to}에 만난 술`) : tr(`Drinks I met, ${from} – ${to}`, `${from}부터 ${to}까지 만난 술`);
  })();

  // ── 3막: 내 취향 ── 띠가 말려 여섯 가지 향과 맛의 행성이 된다
  const { orbs } = stage, axes = radarAxes(), clan = (cl: string) => BU.clusters[cl]?.ko ?? cl, turn = tasteShift(o.records);
  const likes = orbs.slice(0, orbs[1] && orbs[1].share >= 0.7 * orbs[0].share ? 2 : 1).map((p) => axes[p.axis]).join(' · '); // 두 번째가 첫 번째에 버금가면 함께 쓴다
  const lately = !turn ? '' : turn.early === turn.recent ? tr(`${clan(turn.recent)} keeps growing`, `${clan(turn.recent)} 취향이 뚜렷해지는 중`) : tr(`Lately, more ${clan(turn.recent)}`, `요즘은 ${clan(turn.recent)} 쪽으로`);

  return (t) => {
    const texts: Txt[] = [];
    const add = (text: string, x: number, y: number, size: number, font: string, color: string, alpha: number, more: Partial<Txt> = {}) => { if (text && alpha > 0.004) texts.push({ text, x, y, size, font, color, alpha, ...more }); };
    // a초에 떠올라 b초에 사라지는 글자
    const put = (text: string, y: number, size: number, font: string, color: string, a: number, b: number, more: Partial<Txt> = {}) =>
      add(text, W / 2, y + (1 - out(seg(t, a, a + 0.5))) * 30, size, font, color, Math.min(out(seg(t, a, a + 0.35)), 1 - seg(t, b - 0.25, b)), { maxWidth: 950, ...more });
    const tags = (from: Tag[]) => {
      const xy = stage.screens(t), far = roomy(t, T);
      for (const g of from) {
        const alpha = Math.min(out(seg(t, g.from, g.from + 0.25)), 1 - seg(t, g.to - 0.22, g.to));
        if (alpha <= 0) continue;
        const push = ((1 - alpha) * 10) / Math.hypot(g.side.dx, g.side.dy); // 별에서 살짝 떨어졌다가 붙는다
        g.lines.forEach((text, j) => add(text, xy[g.i * 2] + g.side.dx * (far + push), middle(g, xy[g.i * 2 + 1], far) + g.side.dy * push + (j - (g.lines.length - 1) / 2) * g.size * TAG_LINE, g.size, SB, WHITE, alpha, { align: g.side.align }));
      }
    };
    const flat = { shadow: 0 }; // 글자를 하나씩 이어 붙이거나 색면 위에 쓸 때는 그림자를 빼야 깨끗하다

    // 1막
    if (t < leave) {
      // 두 줄이던 제목은 옆으로 먼저 벌어진 뒤 한 줄로 모인다 — 가는 길에 서로 겹치지 않는다
      const k = glide(seg(t, T.rise, T.rise + (tall ? 0.7 : 1))), up = tall ? glide(seg(t, T.rise + 0.3, T.rise + 1.1)) : k, bye = 1 - seg(t, leave - 0.3, leave);
      for (const c of letters) {
        const a = out(seg(t, c.order * pace - 0.2, c.order * pace + 0.5));
        add(c.ch, mix(c.x0, c.x1, k), mix(c.y0, 324, up) + (1 - a) * 34, mix(big.size, small, k), SB, WHITE, a * bye, { align: 'left', ...flat });
      }
      put(tr('My first star', '나의 첫 별'), 424, 46, SB, GOLD, T.rise + (tall ? 0.95 : 0.78), n > 1 ? T.grow + 0.02 : leave); // 올라가는 제목이 이 자리를 지나간 뒤에
      if (n > 1 && t > T.grow) { // 달과 별의 수 — 가운뎃점을 기준으로 양쪽에 두어 숫자가 바뀌어도 흔들리지 않는다
        let k2 = 1; while (k2 < n && births[k2] <= t) k2++;
        const at = list[k2 - 1].at, a = out(seg(t, T.grow, T.grow + 0.3)) * bye, dot = W / 2 - (at ? 40 : 0);
        if (at) { add(month(at), dot - 22, 424, 46, SB, GOLD, a, { align: 'right' }); add('·', dot, 424, 46, SB, SOFT, a); }
        add(stars(k2), at ? dot + 22 : W / 2, 424, 46, SB, WHITE, a, { align: at ? 'left' : 'center' });
      }
      tags(born);
    }
    // 2막
    if (t > T.globe - 0.6 && t < bye) {
      put(tr('Where my stars come from', '별들의 고향'), 308, 44, SB, GOLD, T.globe - 0.45, bye);
      put(countries(Math.max(1, stage.homes.filter((c) => c.t <= t).length)), 404, 110, SB, WHITE, T.globe - 0.1, bye);
      for (const c of homes) {
        const alpha = Math.min(out(seg(t, c.from, c.from + 0.12)), 1 - seg(t, c.to - (c === homes[homes.length - 1] ? 0.25 : 0.08), c.to));
        add(c.text, W / 2, 514, 48, SB, WHITE, alpha, { maxWidth: 950 });
      }
    }
    // 3막 — 몇 종. 숫자가 지평선 위로 떠올라 세어 올라간다
    const shrink = Math.min(T.cast, T.bands, T.finale), look = stage.look(t), gone = n > 1 ? Math.min(T.taste, T.finale) : shrink;
    if (t > T.count - 0.5 && t < gone + 0.3) {
      const k = leads.length ? glide(seg(t, leads[0].at - 0.2, leads[0].at + 0.45)) : 0, next = leads.length > 1 ? glide(seg(t, leads[1].at - 0.15, leads[1].at + 0.35)) : 0, small = 44;
      put(met, 328, 60, SB, WHITE, T.count - 0.3, shrink + 0.05);
      const alpha = seg(t, T.count - 0.4, T.count - 0.1) * (1 - seg(t, gone, gone + 0.22)), rise = (1 - out(seg(t, T.count - 0.45, T.count + 0.35))) * 130;
      const size = huge ** (1 - k) * small ** k, y = mix(864, 308, k) + rise, ink = blend(WHITE, GOLD, k);
      const tail = width(unit, small) + (leads.length ? mix(width(leads[0].text, small), width(leads[leads.length - 1].text, small), next) : 0), full = digits.reduce((sum, d) => sum + wide(d, 1), 0);
      let x = mix(W / 2 - ((full + gap + width(unit, tiny)) * huge) / 2, W / 2 - (full * small + tail) / 2, k);
      const value = n * (1 - (1 - seg(t, T.count - 0.45, T.count + 0.52)) ** 4), step = size * 0.74;
      digits.forEach((d, i) => { // 주행계처럼 0에서 세어 올라간다. 윗자리는 아랫자리가 9에서 0으로 넘어갈 때 함께 넘어간다
        const w = wide(d, size), unit10 = 10 ** (digits.length - 1 - i), v = value / unit10, roll = Math.max(0, (v % 1) - (1 - 1 / unit10)) * unit10;
        for (const j of [0, 1]) {
          const dy = (j - roll) * step;
          add(String((Math.floor(v) + j) % 10), x + w / 2, y + dy, size, NUM, ink, Math.max(0, 1 - Math.abs(dy) / (step * 0.72)) * alpha, flat);
        }
        x += w;
      });
      const part = mix(tiny, 1, k) * size, drop = mix(size * 0.346 - part * 0.355, 0, k);
      add(unit, x + mix(gap, 0, k) * size, y + drop, part, SB, ink, alpha * out(seg(t, T.count + 0.2, T.count + 0.5)), { align: 'left', ...flat });
      leads.forEach((l, j) => { // 숫자는 그대로 두고 뒤의 말만 바뀐다
        const from = l.at + (j ? 0.12 : 0.35), to = leads[j + 1]?.at ?? T.end + 9;
        if (k > 0) add(l.text, x + width(unit, part), y, part, SB, GOLD, alpha * seg(t, from, from + 0.3) * (1 - seg(t, to - 0.15, to + 0.05)), { align: 'left', ...flat });
      });
    }
    // 3막 — 주인공들. 카드가 커질 때마다 그 이름이 아래에 뜬다
    if (T.cast < T.end && t > T.cast) {
      const last = Math.min(T.bands, T.finale) + 0.05, ends = [...T.turns, last - 0.36];
      if (n < 2) put(tr('The first drink in my universe', '내 우주를 연 첫 번째 술'), 308, 44, SB, GOLD, T.cast + 0.2, last);
      stage.cast.forEach((c, j) => {
        const s = list[c.star], from = j ? T.turns[j - 1] + 0.42 : T.zoom + 0.46, show = out(seg(t, from, from + 0.28)), alpha = Math.min(show, 1 - seg(t, ends[j] - 0.04, ends[j] + 0.12));
        if (alpha <= 0) return;
        const name = fitLines(s.name, 76, 58, 920, width), line = name.size * 1.16, top = FOOT + 108 + (1 - show) * 24;
        name.lines.forEach((text, i) => add(text, W / 2, top + i * line, name.size, SB, WHITE, alpha));
        add([kind(s), s.at ? tr(`met in ${month(s.at)}`, `${month(s.at)}에 만남`) : ''].filter(Boolean).join('  ·  '), W / 2, top + name.lines.length * line + 2, 42, RG, PALE, 0.8 * alpha, { maxWidth: 920 });
      });
    }
    // 3막 — 주종. 띠마다 이름과 별의 수를 단다
    if (T.bands < T.end && t > T.bands) {
      const gone = Math.min(T.taste, T.finale) + 0.12;
      put(tie ? tr(`${cats.length} constellations`, `별자리 ${cats.length}개`) : catName(top), 410, 122, SB, WHITE, T.bands + 0.4, gone);
      put(tie ? '' : [stars(cats[0].count), family].filter(Boolean).join(' · '), 520, 44, RG, SOFT, T.bands + 0.5, gone);
      if (look && t < gone) cats.forEach((c, k) => {
        const a = T.bands + 0.35 + 0.08 * k, alpha = Math.min(out(seg(t, a, a + 0.35)), 1 - seg(t, gone - 0.22, gone)), arc = look.arcs[k];
        const name = catName(c.cat), count = String(c.count), size = 60, all = width(name, size) + 20 + wide(count, size), y = arc.top + Math.min(arc.deep * 0.5, 112) + (1 - out(seg(t, a, a + 0.5))) * 40;
        add(name, W / 2 - all / 2, y, size, SB, WHITE, alpha, { align: 'left' });
        add(count, W / 2 + all / 2, y, size, NUM, hex(TONES[c.cat][0]), alpha, { align: 'right' });
      });
    }
    // 3막 — 내 취향을 이루는 향과 맛. 행성마다 이름과 몫을 단다
    if (T.taste < T.end && look && t > T.taste && t < T.finale + 0.4) {
      const gone = T.finale + 0.14;
      put(tr('What my taste is made of', '내 취향을 이루는 향과 맛'), 308, 44, SB, GOLD, T.taste + 0.18, gone);
      put(likes, 410, 122, SB, WHITE, T.taste + 0.28, gone);
      put(lately, 520, 44, RG, SOFT, T.taste + 0.7, gone);
      for (const a of look.arcs) {
        const i = orbs.findIndex((p) => p.axis === a.axis), from = T.taste + 0.6 + 0.07 * i, show = out(seg(t, from, from + 0.35)), alpha = Math.min(show, 1 - seg(t, T.finale + 0.02, T.finale + 0.26));
        if (i < 0 || alpha <= 0) continue;
        const name = axes[a.axis], size = Math.max(28, Math.min(a.r * 0.33, 70, (a.r * 1.45) / width(name, 1))) * mix(0.8, 1, show), y = a.top + a.r;
        add(name, a.x, y - size * 0.4, size, SB, WHITE, alpha);
        add(`${Math.round(orbs[i].share * out(seg(t, from, from + 0.7)))}%`, a.x, y + size * 0.68, size * 0.8, NUM, hex(AROMA[a.axis][0]), 0.86 * alpha);
      }
    }
    // 내 우주 — 별들이 돌아와 도는 동안 처음의 제목이 같은 자리에 다시 떠오른다
    const again = T.finale + 0.35;
    if (t > again && t < T.outro + 0.3) for (const c of letters) {
      const a = out(seg(t, again + c.order * pace, again + c.order * pace + 0.5));
      add(c.ch, c.x1, 324 + (1 - a) * 34, small, SB, WHITE, a * (1 - seg(t, T.outro, T.outro + 0.3)), { align: 'left', ...flat });
    }
    if (t > again && t < T.outro + 0.2) tags(later);
    // 서비스 라벨 — 늘 아래에 있다가, 마지막에 떠오르며 커져 앱 소개가 된다
    const logo = logoAt(t, T), k = logoAt(t - 0.07, T).k, brand = 'Bottle Universe'; // 이름은 로고보다 한 박자 늦게 따라간다 — 가는 길에 서로 겹치지 않는다
    add(brand, mix(456 + wide(brand, 32) / 2, W / 2, k), mix(LABEL, 1120, k), 32 * (104 / 32) ** k, NUM, WHITE, mix(0.9, 1, k));
    put(tr('Every tasting leaves a star.', '한 잔의 기억이 별이 되는 곳'), 1236, 52, SB, WHITE, T.outro + 0.84, T.end + 9);
    // Apple 규칙: 'App Store'는 한국어 문장에서도 영어로 쓰고, 이 이름이 나온 영상은 끝에 상표 안내를 보여 준다
    put(tr('Download on the App Store', 'App Store에서 다운로드'), 1400, 44, SB, GOLD, T.outro + 1, T.end + 9);
    put(tr('App Store is a service mark of Apple Inc., registered in the U.S. and other countries.', 'App Store는 미국 및 다른 국가에 등록된 Apple Inc.의 서비스 마크입니다.'), LABEL, 24, RG, hex(C.neutral600), T.outro + 1.2, T.end + 9);
    return { texts, pics: [{ uri: o.art.logo, x: logo.x - logo.size / 2, y: logo.y - logo.size / 2, w: logo.size, h: logo.size, alpha: mix(0.95, 1, k) }] };
  };
}

// ── 나의 별 지도 ─────────────────────────────────────
// 모든 이름을 담은 이미지. 위는 별자리, 아래는 주종별 이름. 이름이 많으면 글자가 너무 작아지지 않게 여러 장으로 나눈다.
export const PAGE = 50; // 한 장에 담는 이름 수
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
const ROOM = { top: 1054, tall: 650 }; // 이름을 적는 자리
export function flow(groups: string[][], measure: Options['measure'], tall = ROOM.tall, wide = 956) {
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
    put('Bottle Universe', 456, LABEL, 32, NUM, WHITE, { align: 'left' });
    put(tr('My Star Map', '나의 별 지도'), W / 2, 312, 88, SB, WHITE);
    put([...about, ...(split.length > 1 ? [`${page + 1}/${split.length}`] : [])].filter(Boolean).join('  ·  '), W / 2, 398, 38, RG, PALE);
    let y = ROOM.top + (ROOM.tall - fit.height) / 2;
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
      pics: [{ uri: veil, x: 0, y: 114, w: W, h: 400, alpha: 0.8 }, { uri: shade, x: 0, y: 994, w: W, h: H - 994, alpha: 1 }, { uri: logo, x: 390, y: LABEL - 31, w: 58, h: 58, alpha: 1 }],
    };
  });
}
