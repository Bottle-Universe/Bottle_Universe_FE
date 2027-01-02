// 내 우주 영상의 장면들 — 로고로 열고, 저마다 한 가지씩만 말하고, 로고로 맺는다: 날짜별로 만난 술 · 내 별자리 · 별들의 고향 · 몇 종 · 주인공들 · 내 취향 · 카드 한 장.
// 장면은 끊기지 않는다(film.ts). 앞 장면에 있던 것이 다음 장면의 것이 된다 — 큰 로고가 내려가 이름표가 되고, 빛줄기를 지나온 끝의 빛이 첫 별이 되고, 하늘이 위로 물러난 자리로 지구가 쫀득하게 떠오르고, 지구 속으로 날아 들어가면 그 테두리가 물결로 퍼지고, 숫자가 올라가 제목이 되고, 사진들을 스쳐 지나가면 육각형이 퍼져 나오고, 그 육각형이 멈춰 그래프의 눈금이 되고, 그래프가 돌아서며 카드가 되고, 이름표가 올라와 다시 로고가 된다. 화면을 비웠다가 새로 시작하는 곳은 두지 않는다.
// 여기서는 시각마다 바탕(ground)과 그 위에 놓을 것(marks)만 정한다. 시각은 그 장면이 시작하는 때가 0이다. 그리는 일은 engine.ts, 소리는 score.ts 가 맡는다.
// 인스타그램 스토리 권장 여백(위 14%, 양옆 6%)을 피해 글자는 269px 아래에 둔다.
import { Platform } from 'react-native';
import { BU } from '../data/bottles';
import { countryName } from '../data/dogam';
import { reach, SIDES } from '../data/myTaste';
import { josa, tr } from '../i18n';
import { chartOf, DIVE, glowsOf, HOTTEST, rimOf, STAY, TRIP } from './earth';
import type { Trip } from './earth';
import type { Face, Ground } from './engine';
import { comets } from './fields';
import { BODY, BOLD, BRAND, FINE, HEAVY, NAME, SEMI, show } from './marks';
import type { Mark, Measure, Pen, Run, Style, Word } from './marks';
import { kind } from './names';
import { SKY } from './night';
import type { Night } from './night';
import { blend, CARD as PLASTIC, LOOKS, rgb, RING, WHITE } from './palette';
import type { Palate } from './palate';
import { catsOf, daysOf, facing, FEW, homesOf, linksOf, VIEW } from './stars';
import type { Star } from './stars';
import { B, back, BEAT, clamp, glide, H, inout, mix, out, pulse, seg, smooth, throb, W } from './time';
import { calendar, countries, drinks, ownerOf, stars as starsOf, titleOf } from './words';

export interface Story { // 영상에 담을 내 우주
  stars: Star[]; // 기록한 차례대로
  heroes: number[]; // 주인공으로 고른 별의 번호, 보여 줄 차례대로
  crowd: number[]; // 주인공 뒤에 흩어 놓을 다른 별의 번호
  palate: Palate | null; nickname: string | null; measure: Measure;
}
export type SceneId = keyof typeof LOOKS;
export interface Cues { lands?: { star: number; at: number }[]; births?: { star: number; at: number; x: number }[]; tags?: { star: number; at: number; x: number; stays: boolean }[]; rings?: number[]; grow?: number; kinds?: number; list?: number; off?: number; heroes?: number; trip?: number; stops?: number; homes?: number; wide?: number } // 소리가 맞춰 울릴 때. x: 화면의 왼쪽(-1)–오른쪽(1)
export interface Scene {
  long: number; stills?: number[]; // long: 다음 장면이 시작할 때까지(초) · stills: 이미지로 남길 때 — 말할 것이 모두 나온 뒤의 가장 보기 좋은 순간. 로고만 나오는 장면에는 없고, 하나씩 보여 주는 장면에는 여럿이다
  open: [number, number]; late?: number; // open: 바탕이 앞 장면의 것을 대신하기 시작하는 때와 다 대신한 때 · late: 다음 장면이 시작한 뒤에도 움직이며 남는 시간
  ground: (t: number) => Ground; marks: (t: number) => Mark[];
  chart?: (t: number) => Uint8Array | null; face?: Face; brand?: (t: number) => number; // 지구의 지도(바뀐 때만) · 카드의 앞면 · 서비스 이름표가 화면 가운데로 올라와 커진 정도(0–1)
  cues: Cues;
}
export interface Room { story: Story; p: Pen; night: Night | null; trip: Trip | null; prev: SceneId | null; next: SceneId | null } // 장면을 만들 때 함께 쓰는 것. prev, next: 앞뒤의 장면 — 무엇에서 이어받아 무엇으로 바뀌는지

const MIDDLE = W / 2, TAU = Math.PI * 2, ROOM = 950, TUNNEL = 928, SUN = 1140, SHAPE = 1016, FACE = 884; // 화면의 가운데 · 가운데에 놓는 글자의 최대 폭 · 빛줄기가 뻗어 나오는 곳, 제목 아래에 놓이는 작은 빛, 내 취향의 모양, 카드의 가운데 높이
const faint = (list: Word[], k: number) => list.map((m) => ({ ...m, alpha: m.alpha * k }));
const ask = (p: Pen, lines: string[], y: number, t: number, from: number, to: number, style: Style) => { const size = Math.min(...lines.map((l) => p.fit(l, 96, ROOM))); return lines.flatMap((text, i) => p.line(text, MIDDLE, y + i * 118, size, { ...style, ...show(t, from + 0.12 * i, to) })); }; // 장면을 여는 두 줄의 물음. to 에 사라진다
const pan = (t: number) => 1700 * glide(seg(t, -0.5, 0.65)); // 다음 것이 아래에서 올라올 때 앞 장면이 함께 위로 밀려 올라간 만큼(px). t: 다음 장면의 시각
const FAR = 1900, rise = (t: number) => FAR * smooth(seg(t, -0.8, 0.1)); // 지구가 떠오를 때 하늘이 한 장처럼 위로 물러난 만큼(px). 카메라가 고개를 숙이듯 차분하게 — 쫀득한 것은 지구뿐이다. 둘 사이는 내내 비슷하게 벌어져 있다
// 카메라가 앞으로 나아가며 스쳐 지나가는 모습 — 모두 가운데(y)에서 바깥으로 살짝 커지며 스러진다. 다가오는 빛을 끊지 않게 글자가 먼저 스러진다. k: 지나간 정도(0–1)
const pass = (marks: Mark[], k: number, y: number): Mark[] => {
  if (k <= 0 || k >= 1) return k <= 0 ? marks : [];
  const z = 1 + 0.2 * k * k, at = <T extends { x: number; y: number; alpha: number }>(m: T, end: number): T => ({ ...m, x: MIDDLE + (m.x - MIDDLE) * z, y: y + (m.y - y) * z, alpha: m.alpha * (1 - smooth(seg(k, 0, end))) });
  return marks.map((m) => (m.kind === 'word' ? { ...at(m, 0.5), scale: m.scale * z, size: m.size * z, wide: m.wide * z } : m.kind === 'photo' ? { ...at(m, 0.85), size: m.size * z } : m));
};
const LS = -0.03; // 큰 제목과 숫자의 글자 사이

// '몇 종'의 큰 숫자 — 다음 장면의 문장 속으로 들어갈 때도 쓴다
const figure = (n: number, p: Pen) => {
  const unit = tr('', '종'), runs = (v: number): Run[] => [...[...String(v)].map((text) => ({ text, font: HEAVY })), ...(unit ? [{ text: ' ', font: SEMI, k: 0.12 }, { text: unit, k: 0.3 }] : [])];
  const size = Math.min(430, ROOM / (runs(n).reduce((sum, r) => sum + p.width(r.text, r.k ?? 1, r.font, 0) + LS, -LS)));
  return (v: number, y: number, o: Style) => p.line(runs(v), MIDDLE, y, size, { ls: LS, ...o });
};
export const MAKERS: Record<SceneId, (room: Room, ink: string) => Scene> = {
  // ── 로고로 열기 ── 크게 흐르는 빛 앞에 로고가 서 있다가, 작아지며 내려가 맨 아래의 이름표가 된다. 영상의 첫 화면이 표지가 되므로 처음부터 다 보인다
  intro({ p }, ink) {
    const motto = tr('Every tasting leaves a star.', '한 잔의 기억이 별이 되는 곳'); // 앱의 첫 화면과 같은 말
    return {
      long: B(4.5), open: [-1, -0.5], late: 0.4, cues: {}, brand: (t) => 1 - glide(seg(t, B(2.6), B(4.8))),
      ground: (t) => ({ field: 'lobes', args: [1 + 0.08 * throb(t), 1 + t * 1.5, 0.5, 0.4 * smooth(seg(t, B(2.5), B(4.6))), 1], soft: 8, rim: 0.1 }),
      marks: (t) => faint(p.line(motto, MIDDLE, BRAND.name + 112, p.fit(motto, 50, 820, BODY), { ink, font: BODY, ...show(t, -1, B(2.75)) }), 0.9),
    };
  },

  // ── 날짜별로 만난 술 ── 빛줄기를 거슬러 가는 길에 술이 날짜 차례로 하나씩 다가왔다가 스쳐 지나간다. 마지막 술이 지나가면 길 끝의 빛이 커지며 다음 장면이 열린다
  days({ story: { stars }, p, next }, ink) {
    const picks = daysOf(stars), k = picks.length, day = calendar(stars).day, STAY = B(3), long = B(k > 1 ? 1 : 3) + STAY * k, land = (i: number) => B(1) + STAY * i; // land: 술마다 앞에 와서 서는 때
    const leave = (i: number) => (i < k - 1 ? land(i + 1) - 0.96 : long - 0.8), away = (i: number, t: number) => (i < k - 1 || next === 'sky' ? seg(t, leave(i), leave(i) + 0.55) : 0); // 떠나기 시작하는 때 · 스쳐 지나간 정도. 다음이 지구나 카드면 제자리에서 넘겨준다
    const items = picks.map((star, i) => { const date = day(stars[star].at), name = p.wrap(stars[star].name, 78, 56, ROOM), what = kind(stars[star]); return { star, date, big: p.fit(date || ' ', 138, ROOM, HEAVY), name, what, on: land(i) - (i ? 0.72 : 0.86) }; });
    const rush = (t: number) => picks.reduce((sum, _, i) => sum + smooth(seg(t, land(i) - 0.9, land(i))), 0) + (next === 'sky' ? 1.6 * seg(t, long - 0.8, long + 0.1) ** 2 : 0), fast = (t: number) => (rush(t + 0.05) - rush(t - 0.05)) / 0.1; // rush: 빛줄기 속을 나아간 거리 · fast: 그 빠르기
    return {
      long, stills: picks.map((_, i) => land(i) + 0.86), open: [-0.6, 0.3], late: 0.65, cues: { lands: picks.map((star, i) => ({ star, at: land(i) })) },
      ground: (t) => { const warp = clamp(fast(t) / 2.2); return { field: 'comets', args: [1, mix(0.5, 0.62, seg(t, 0, 1)), (H / 2 - TUNNEL) / MIDDLE, 1], comets: comets(0.2 + t * 0.09 + 0.7 * rush(t), 0.65 + 1.2 * warp, 0.016), soft: 2, rim: 0.17 + 0.1 * warp + 0.035 * pulse(t), glow: 0.3, carve: 0.95 }; },
      marks: (t) => items.flatMap(({ star, date, big, name, what, on }, i): Mark[] => {
        const u = seg(t, on, land(i)), go = away(i, t); if (u <= 0 || go >= 1) return [];
        const up = next === 'card' ? pan(t - long) : next === 'homes' ? rise(t - long) : 0, bye = leave(i) + (next === 'homes' ? -0.3 : 0.3), at = land(i) - 0.3, r = 306 * mix(0.05, 1, back(smooth(u))) * (1 + 1.7 * go ** 2), alpha = clamp(u * 4) * (1 - smooth(seg(go, 0, 0.62))), y = mix(TUNNEL, 916, u) - up, row = name.size * 1.16;
        return [
          ...pass([
            ...(k < 2 ? p.line(tr('My first star', '내 우주의 첫 별'), MIDDLE, date ? 376 : 446, date ? 52 : 92, { ink, font: date ? SEMI : BOLD, quiet: 1, ...show(t, at, bye) }) : []),
            ...(date ? p.line(date, MIDDLE, 512, big, { ink, font: HEAVY, quiet: 1, ...show(t, at + 0.05, bye) }) : []),
            ...name.lines.flatMap((l, j) => p.line(l, MIDDLE, 1330 + j * row, name.size, { ink, quiet: 1, ...show(t, at + 0.12, bye) })), ...faint(p.line(what, MIDDLE, 1416 + (name.lines.length - 1) * row, p.fit(what, 44, ROOM, BODY), { ink, font: BODY, quiet: 1, ...show(t, at + 0.2, bye) }), 0.86),
          ], go, TUNNEL),
          { kind: 'photo', star, x: MIDDLE, y, size: 2 * r, alpha, zoom: 1.04 + 0.12 * (1 - out(seg(t, land(i) - 0.5, land(i) + 1.6))), round: true }, { kind: 'shape', x: MIDDLE, y, w: 2 * r, h: 2 * r, r, line: 3, color: RING, alpha: 0.9 * alpha ** 2 },
        ];
      }),
    };
  },

  // ── 내 별자리 ── 빛줄기 끝의 작은 빛이 첫 별이 되고, 별이 하나씩 켜져 이어진다(night.ts). 끝에는 제목과 별자리와 이름이 한 장처럼 함께 위로 물러나고, 비워진 자리로 지구가 떠오른다. 둘은 겹치지 않는다
  sky({ story: { stars, nickname }, p, night: sky, next }, ink) {
    const night = sky!, { month } = calendar(stars), side = (i: number, t: number) => clamp((night.at(i, t)[0] - MIDDLE) / MIDDLE, -1, 1), uv = (x: number, y: number) => [(x - MIDDLE) / MIDDLE, (H / 2 - y) / MIDDLE];
    const long = SKY.long + B(next === 'homes' ? 0.5 : 1), fly = next === 'homes', bye = fly ? 1e9 : SKY.long + 0.06;
    // 여는 화면 — 가운데에 제목, 그 아래에 작은 빛 하나. 아주 긴 제목은 두 줄로 나눈다
    const fit = (text: string, size: number) => p.fit(text, size, ROOM, HEAVY, LS), title = titleOf(nickname), one = fit(title, 226), owner = ownerOf(nickname), whole = tr('Universe', '우주');
    const lines = one >= 132 ? [{ text: title, from: one, to: Math.min(150, one), y: [860, 396] }] : [{ text: owner, from: fit(owner, 130), to: fit(owner, 72), y: [700, 316] }, { text: whole, from: fit(whole, 240), to: 112, y: [876, 430] }];
    return {
      long, stills: [SKY.long - 0.8], open: [-0.7, -0.05], late: 0.4, cues: { births: night.births.map((at, star) => ({ star, at, x: side(star, at) })), tags: night.tags.map((g) => ({ ...g, x: side(g.star, g.at) })) },
      ground: (t) => {
        const beat = pulse(t + BEAT, SKY.go - B(2)), [x, y] = night.at(0, t), come = smooth(seg(t, -0.8, 0.2)), shrink = inout(seg(t, SKY.rise - 0.1, SKY.go + 0.06)), after = t - SKY.go; // come: 길 끝의 빛이 다가온 정도 · shrink: 그 빛이 첫 별의 자리로 옮겨 간 정도
        return {
          field: 'sun', args: [...uv(mix(MIDDLE, x, shrink), mix(mix(TUNNEL, SUN, come), y, shrink)), mix((0.1 + 0.018 * beat) * mix(0.15, 1, come), 0.085, shrink), 1.12 * (1 - smooth(seg(t, SKY.go - 0.02, SKY.go + 0.5))), ...uv(x, y), 0.06 + 0.6 * out(clamp(after / 1.6)), after > 0 ? 0.3 * Math.exp(-after * 3) * clamp(after * 6) : 0],
          soft: 1.7, rim: 0.12 + 0.02 * beat,
        };
      },
      marks: (t) => {
        const top = inout(seg(t, SKY.rise - 0.2, SKY.go)), up = fly ? rise(t - long) : 0, count = night.count(t), last = stars[Math.max(0, count - 1)].at; if (up >= FAR) return []; // top: 제목이 위에 자리 잡은 정도
        return [
          night.lights(t, fly ? 1 : 1 - smooth(seg(t, long - 0.4, long + 0.2)), up), ...night.names(t, ink, fly ? 1e9 : SKY.long - 0.02, up),
          ...lines.flatMap(({ text, from, to, y }) => p.line(text, MIDDLE, mix(y[0], y[1], top) - up, mix(from, to, top), { ink, font: HEAVY, ls: LS, px: top < 1 ? from : to, float: up > 0, ...show(t, -0.12, bye, 60) })),
          ...(count ? p.line([month(last), starsOf(count)].filter(Boolean).join(' · '), MIDDLE, (lines.length > 1 ? 536 : 520) - up, 54, { ink, font: SEMI, float: up > 0, ...show(t, SKY.go - 0.1, bye) }) : []),
        ];
      },
    };
  },

  // ── 별들의 고향 ── 아래에서 떠오른 지구가 돌며 술이 많은 나라부터 차례로 찾아가고, 물러나 모두를 보여 준 다음 그 속으로 날아 들어간다(earth.ts)
  homes({ story: { stars }, p, trip }, ink) {
    const { homes, stops, wide, long, view } = trip!, bye = long - 0.46, one = stars.length < 2, only = homes.length < 2;
    const say = stops.map(({ iso, stars: own }) => { // "탈리스커 10년 외 9종" — 좋아요한 술의 이름부터, 한 줄에 들어가는 것으로
      const more = own.length - 1, tail = more ? tr(` +${more} more`, ` 외 ${more}종`) : '', all = own.slice().sort((a, b) => Number(stars[b].loved) - Number(stars[a].loved) || b - a).map((i) => stars[i].name + tail);
      const text = all.find((x) => p.width(x, 46, SEMI) <= ROOM) ?? all.sort((a, b) => a.length - b.length)[0]; return { name: countryName(iso), text, size: p.fit(text, 46, ROOM, SEMI) };
    });
    const total = only ? countryName(homes[0].iso) : countries(homes.length), rows = (() => { // 나라 이름을 석 줄까지 고르게 나눈다. 넘치면 나머지는 수로 적는다
      const names = [...stops, ...homes.filter((h) => !stops.includes(h))].map((h) => countryName(h.iso)), GAP = '   ', w = (l: string[]) => p.width(l.join(GAP), 40, BODY);
      const pack = (max: number) => { const out: string[][] = [[]]; for (const x of names) { const last = out[out.length - 1]; if (last.length && w([...last, x]) > max) out.push([x]); else last.push(x); } return out; };
      let list = pack(930); if (list.length <= 3) { for (let max = 900; max > 200; max -= 20) { const next = pack(max); if (next.length > list.length) break; list = next; } return list.map((l) => l.join(GAP)); }
      list = list.slice(0, 3); let left = names.length - list.flat().length; while (w([...list[2], `+${left}`]) > 930) { list[2].pop(); left++; } return [...list.slice(0, 2), [...list[2], `+${left}`]].map((l) => l.join(GAP));
    })();
    return {
      long, stills: [long - 0.85], open: [-0.85, -0.45], cues: { trip: TRIP, stops: stops.length, homes: homes.length, wide }, chart: chartOf(trip!),
      ground: (t) => { const { r, lon, lat, y } = view(t); return { field: 'globe', args: [r, lon, lat, y, Math.min(HOTTEST, homes.length), smooth(seg(t, long - 0.42, long + 0.02))], homes: glowsOf(trip!, t), soft: 3 }; },
      marks: (t) => [
        ...ask(p, one ? [tr('Where does', '내 첫 별은'), tr('my star come from?', '어디서 왔을까요')] : [tr('Where do my stars', '내 별들은'), tr('come from?', '어디서 왔을까요')], 420, t, 0.5, TRIP - 0.06, { ink }),
        ...say.flatMap(({ name, text, size }, i) => { const at = TRIP + STAY * i, to = at + STAY - 0.06; return [...p.line(name, MIDDLE, 400, p.fit(name, 190, ROOM, HEAVY, LS), { ink, font: HEAVY, ls: LS, ...show(t, at + 0.02, to, 70) }), ...p.line(text, MIDDLE, 536, size, { ink, font: SEMI, ...show(t, at + 0.14, to, 40) })]; }),
        ...p.line(one ? tr('Where my star comes from', '내 별의 고향') : tr('Where my stars come from', '별들의 고향'), MIDDLE, 312, 50, { ink, font: SEMI, ...show(t, wide + 0.2, bye) }),
        ...p.line(total, MIDDLE, 424, p.fit(total, 150, ROOM, HEAVY, -0.025), { ink, font: HEAVY, ls: -0.025, ...show(t, wide + 0.3, bye, 60) }),
        ...(only ? [] : rows.flatMap((text, i) => faint(p.line(text, MIDDLE, 1543 + (i - (rows.length - 1) / 2) * 62, 40, { ink, font: BODY, ...show(t, wide + 0.62 + i * 0.12, bye) }), 0.9))),
      ],
    };
  },

  // ── 몇 종 ── 지구의 테두리가 화면 밖으로 퍼지며 물결을 남기고, 그 안쪽에서 다가온 숫자가 굴러가다 주종마다 나뉜다
  count({ story: { stars }, p, prev, next }, ink) {
    const n = stars.length, kinds = catsOf(stars), number = figure(n, p), month = calendar(stars).month, long = B(7), bye = long - (next === 'card' ? 0.6 : 0.12);
    const met = (() => { // 첫 술에서 가장 최근의 술까지. 날짜를 모르는 기록이 있으면 기간을 빼고 쓴다
      const [from, to] = [stars[0].at, stars[n - 1].at].map(month); if (!from || !to) return tr('Drinks I have met', '지금까지 만난 술');
      return from === to ? tr(`Drinks I met in ${to}`, `${to}에 만난 술`) : tr(`Drinks I met, ${from} – ${to}`, `${from}부터 ${to}까지 만난 술`);
    })();
    return {
      long, stills: [bye - 0.53], open: prev === 'homes' ? [-0.5, 0.2] : [-0.3, 0.15], late: 0.65, cues: { kinds: kinds.length },
      ground: (t) => {
        const b = t / BEAT, whole = Math.floor(b), land = smooth(seg(t, B(2.6), B(3.6))), gone = smooth(seg(t, long - 0.2, long + 0.55)); // 물결은 박마다 한 걸음씩 나아간다. gone: 화면 밖으로 밀려난 정도
        const ring = prev === 'homes' ? rimOf(t) : 2.6 * seg(t, -0.24, DIVE[1]) ** 1.3; // 앞의 지구가 지나가며 남긴 테두리. 지구가 없었으면 별들이 모인 자리에서 퍼진다
        return { field: 'arcs', args: [0.86 + 0.16 * pulse(t), 0.1 * b + 0.34 * (whole + out(clamp((b - whole) * 1.25))) + 1.4 * gone, mix(0.72, 1.02, land) + 1.5 * gone, 0.5, t < DIVE[1] ? ring + 0.12 : 9, 0.9 * (1 - smooth(seg(t, 0.06, 0.5))), ring, 0.07 + 0.09 * smooth(seg(t, -0.4, 0.3))], soft: 7 };
      },
      marks: (t) => {
        const v = Math.max(1, Math.round(n * (1 - (1 - seg(t, 0.1, B(3))) ** 2.6))), hit = t > B(3) ? Math.exp(-(t - B(3)) * 7) : 0, born = seg(t, -0.2, 0.55), up = next === 'card' ? pan(t - long) : 0;
        return [
          ...p.line(met, MIDDLE, 640, p.fit(met, 52, ROOM, SEMI), { ink, font: SEMI, ...show(t, 0.3, bye) }),
          ...(next === 'heroes' && t >= long - TAKE ? [] : number(v, 900 - up, { ink, alpha: smooth(clamp(born * 1.8)) * (1 - smooth(seg(up, 160, 480))), scale: mix(0.55, 1, out(born)) * (1 + 0.075 * hit) })), // 다음이 주인공들이면 거기서 이어받아 그린다
          ...(kinds.length > 1 ? kinds.flatMap(({ cat, count }, i) => {
            const x = MIDDLE + (i - (kinds.length - 1) / 2) * 216, s = show(t, B(3.7) + i * 0.11, bye);
            return [...p.line(String(count), x, 1238, 84, { ink, ...s }), ...faint(p.line(BU.cats[cat].ko, x, 1318, 38, { ink, font: BODY, ...s }), 0.86)];
          }) : []),
        ];
      },
    };
  },

  // ── 주인공들 ── 큰 숫자가 제목으로 올라간 자리에서 사진들이 퍼져 나온다. 그 위로 돋보기가 지나가고, 고른 술이 목록으로 날아온다. 뒤에 깔 사진이 적으면 목록부터 보여 준다
  heroes({ story: { stars, heroes, crowd }, p, next }, ink) {
    const k = heroes.length, wall = crowd.length >= 8, list = B(wall ? 4 : 1), off = wall ? list : 0, long = list + B(k > 2 ? 6 : 4), PITCH = 232; // off: 고른 술이 목록으로 날아가기 시작하는 때
    const SIZES = [[620], [400, 370], [356, 330, 304], [320, 292, 264, 236], [296, 264, 234, 206, 180]][k - 1], tall = SIZES.reduce((a, b) => a + b, 0);
    const seats = SIZES.map((size, i) => (k > 1 ? { x: 128 + size / 2, y: 404 + (1180 - tall) / 2 + SIZES.slice(0, i).reduce((a, b) => a + b, 0) + size / 2, size } : { x: MIDDLE, y: 860, size })); // 목록에서의 자리. 하나뿐이면 가운데에 크게
    const CENTER = [[2, 3], [1, 3], [3, 3], [2, 4], [2, 2]], PATH = [[1.5, 2.7], [3.1, 2.5], [2.9, 4.6], [0.95, 4.7], [2, 3]], step = [5, 7, 3, 11, 1].find((s) => crowd.length % s) ?? 1; // 격자에서 주인공이 앉는 칸 · 돋보기가 지나가는 길 · 같은 사진이 이웃하지 않게 건너뛰는 만큼
    let pick = 0; const cells = wall ? Array.from({ length: 40 }, (_, i) => { const c = i % 5, r = Math.floor(i / 5), hero = CENTER.findIndex((s, j) => j < k && s[0] === c && s[1] === r); return { c, r, hero, star: hero >= 0 ? heroes[hero] : crowd[(pick++ * step + r) % crowd.length] }; }) : [];
    const lens = (u: number) => { const f = clamp(u) * (PATH.length - 1), i = Math.min(PATH.length - 2, Math.floor(f)), v = f - i, at = (j: number) => PATH[clamp(j, 0, PATH.length - 1)]; return [0, 1].map((d) => { const [a, b, c, e] = [at(i - 1)[d], at(i)[d], at(i + 1)[d], at(i + 2)[d]]; return 0.5 * (2 * b + (c - a) * v + (2 * a - 5 * b + 4 * c - e) * v * v + (3 * b - a - 3 * c + e) * v ** 3); }); };
    const names = heroes.map((i, j) => { const x = k > 1 ? 128 + SIZES[j] + 38 : MIDDLE, room = k > 1 ? 1016 - x : ROOM; return { x, ...p.wrap(stars[i].name, k > 1 ? 50 : 72, k > 1 ? 40 : 54, room), kind: kind(stars[i]), room }; });
    // 앞 장면의 큰 숫자가 작아지며 위로 올라가, 제목 "42종이 모인 내 우주의 주인공들"의 42가 된다. 나머지 말은 자리를 잡은 숫자의 뒤에서 이어진다
    const digits = String(stars.length), number = figure(stars.length, p), runs: Run[] = [...[...digits].map((text) => ({ text, font: HEAVY })), ...(tr('', '종') ? [{ text: '종', font: HEAVY }] : []), { text: tr(' drinks, starring', k > 1 ? '이 모인 내 우주의 주인공들' : '이 모인 내 우주의 주인공'), font: SEMI }];
    const size = Math.min(60, ROOM / runs.reduce((sum, r) => sum + p.width(r.text, 1, r.font), 0)), title = (style: Style) => p.line(runs, MIDDLE, 318, size, { quiet: 1, ...style }), sentence = title({ ink });
    const enter = (t: number): Word[] => {
      const u = seg(t, -TAKE, 0.78), v = glide(u), was = number(stars.length, 900, { ink: LOOKS.count.ink }), color = blend(LOOKS.count.ink, ink, v), move = (a: Word, b: Word): Word => ({ ...a, x: mix(a.x, b.x, v), y: mix(a.y, b.y, v), scale: a.scale * mix(1, b.size / a.size, v), size: mix(a.size, b.size, v), wide: mix(a.wide, b.wide, v), quiet: v, color });
      const later = smooth(seg(t, 0.6, 0.95)); if (u >= 1) return title({ ink, ...show(t, -1, next === 'taste' ? 1e9 : long - 0.42) }).map((m, i) => (i < was.length ? m : { ...m, alpha: m.alpha * later }));
      const now = was.map((a, i) => move(a, sentence[i])), [a, b] = [now[now.length - 1], sentence[now.length - 1]], along = a.x + a.wide - b.x - b.wide; // along: 나머지 말은 숫자의 오른쪽에 붙어 따라온다
      return [...now, ...sentence.slice(now.length).map((c) => ({ ...c, x: c.x + along, y: c.y + a.y - b.y, alpha: later }))];
    };
    return {
      long, stills: [long - B(1.2)], open: [-0.2, 0.8], late: 0.9, cues: { list, off, heroes: k, wide: wall ? 1 : 0 },
      ground: (t) => { const on = smooth(seg(t, list, list + 0.9)); return { field: 'lobes', args: [1.02 + 0.05 * pulse(t), t * 0.55, 0.55, wall ? 0.62 - 0.3 * on : 0.3], soft: 8, rim: 0.09 * (1 - on * 0.5) }; },
      marks: (t) => {
        const one = k < 2, end = next === 'taste' ? 1e9 : long - 0.42, marks: Mark[] = [];
        const photo = (star: number, x: number, y: number, s: number, alpha: number) => { if (alpha > 0.003 && s > 1) marks.push({ kind: 'photo', star, x, y, size: s, alpha }); };
        const fly = (i: number) => inout(seg(t, off + i * 0.055, off + 0.72 + i * 0.055)), beat = (i: number) => { const a = t - list - B(1.9 + i * 0.5); return a > 0 ? 1 + 0.035 * Math.exp(-a * 7) : 1; }; // 목록이 된 뒤 하나씩 살짝 뛴다
        const seat = (i: number, star: number, x: number, y: number, s: number, a: number) => {
          const u = fly(i), to = seats[i], up = next === 'card' ? pan(t - long) : 0;
          photo(star, mix(x, to.x, u), mix(y, to.y, u) - Math.sin(u * Math.PI) * 40 - up, mix(s, to.size, u) * beat(i), mix(a, 1, u));
        };
        if (t > -0.1 && wall) {
          const [lx, ly] = lens(smooth(seg(t, 0.2, B(3.6)))), open = out(seg(t, -0.1, 1)), gone = smooth(seg(t, list - 0.1, list + 0.4)), big = smooth(seg(t, 0.1, 0.9)), from = mix(0.5, 1, open); // from: 숫자가 있던 자리에서 퍼져 나온 정도
          const seen = cells.map((q) => { const dx = q.c - lx, dy = q.r - ly, g = Math.exp(-(dx * dx + dy * dy) / 1.25) * big, y = 940 + (q.r - 3) * PITCH + dy * g * 66; return { ...q, g, x: MIDDLE + ((q.c - 2) * PITCH + dx * g * 66) * from, y: mix(900, y, from), s: (74 + 236 * g) * mix(0.4, 1, open), a: (0.17 + 0.83 * clamp(g * 1.7)) * clamp(open * 1.4) * smooth(seg(y, 330, 470)) }; }).sort((a, b) => a.g - b.g); // g: 돋보기에 가까운 정도. 제목 뒤로는 놓지 않는다
          for (const q of seen) if (q.hero < 0) photo(q.star, q.x, q.y, q.s * (1 - 0.3 * gone), q.a * (1 - gone));
          for (const q of seen.filter((x) => x.hero >= 0).sort((a, b) => b.hero - a.hero)) seat(q.hero, q.star, q.x, q.y, q.s, q.a);
        } else for (let i = k - 1; i >= 0; i--) seat(i, heroes[i], MIDDLE, 900, seats[i].size * 0.4, 0); // 숫자가 비운 자리에서 바로 나온다
        names.forEach(({ x, lines, size: s, kind: what }, i) => {
          const at = show(t, off + (wall ? 0.5 : 0.75) + i * 0.09, end, 30), row = s * 1.16, y = one ? 1262 : seats[i].y, style = { ink, quiet: 1, align: one ? 'center' : 'left', ...at } as const, top = one ? y : y - 25 - ((lines.length - 1) * row) / 2;
          lines.forEach((l, j) => marks.push(...p.line(l, x, top + j * row, s, style)));
          marks.push(...faint(p.line(what, x, one ? top + (lines.length - 1) * row + 84 : y + 33 + ((lines.length - 1) * row) / 2, one ? 42 : 36, { ...style, font: BODY }), 0.82));
        });
        return pass([...marks, ...(t < -TAKE ? [] : enter(t))], next === 'taste' ? seg(t, long - 0.68, long + 0.02) : 0, SHAPE);
      },
    };
  },

  // ── 내 취향 ── 가운데의 빛에서 육각형이 잇따라 퍼져 나간다. 마지막 셋은 느려지다 멈춰 그래프의 눈금이 되고, 그 안에서 내 모양이 자라난다. 갈래와 말과 눈금은 앱의 내 취향과 같다
  taste({ story: { palate }, p }, ink) {
    const sides = palate!.sides.map(reach), top = Math.max(...sides), arms = sides.map((v) => 0.84 * (0.34 + 0.66 * (v / top) ** 2.8)), { likes } = tasteWords(palate!), HEX = 0.7; // 갈래의 길이(번지는 빛까지 눈금 안에 들게) · 육각형의 크기
    const lines = p.wrap(likes, 86, 58, ROOM), grow = B(3.5), long = B(9), bye = long - 0.6, GAP = BEAT * 0.7, SPREAD = 5, born = (n: number) => (n < SPREAD ? -0.78 + GAP * n : -0.78 + GAP * SPREAD + 0.22 * (n - SPREAD)); // grow: 내 모양이 자라나기 시작하는 때 · SPREAD: 화면 밖까지 퍼져 나가는 육각형의 수 · born: 육각형마다 태어나는 때. 눈금이 될 셋은 바짝 이어 나온다
    const lattice = [1, 2 / 3, 1 / 3], set = (i: number) => born(SPREAD + i) + 1.05; // 눈금이 될 육각형의 크기 · 다 멈추는 때
    const rings = (t: number) => { // 육각형마다 꼭짓점까지의 거리, 굵기, 세기
      const all = new Float32Array(36).fill(1);
      for (let n = 0; n < 12; n++) {
        const age = t - born(n), i = n - SPREAD, stop = lattice[i]; let ring = [0, 1, 0];
        if (n < SPREAD && age > 0 && age < 2.6) { const far = 1.45 * age + 0.2 * age * age; ring = [far, 0.1 + 0.075 * far, 0.92 * smooth(seg(far, 0.1, 0.9)) * mix(1, 0.7, seg(far, 1.4, 3.4))]; }
        else if (stop && age > 0) { const u = seg(t, born(n), set(i)), far = stop * out(u); ring = [far, mix(0.12, 0.03, u), 0.8 * smooth(seg(far, 0.08, 0.3)) * (1 - smooth(seg(t, set(i) - 0.35, set(i) + 0.3)))]; } // 선(marks)으로 이어 받는다
        all.set(ring, n * 3);
      }
      return all;
    };
    return {
      long, stills: [bye - 0.5], open: [-0.85, 0], late: 0.1, cues: { rings: Array.from({ length: SPREAD + 3 }, (_, n) => born(n)), grow },
      ground: (t) => {
        const core = 0.17 * mix(0.4, 1, smooth(seg(t, -0.85, 0))) * (1 + 0.2 * Math.max(0, ...Array.from({ length: SPREAD + 3 }, (_, n) => (t > born(n) ? Math.exp((born(n) - t) * 7) : 0)))), turn = Math.max(0.05, Math.cos((Math.PI / 2) * seg(t, long - 0.5, long) ** 2.4)), lift = glide(seg(t, long - 0.7, long)); // core: 가운데의 빛. 육각형을 내보낼 때마다 뛴다 · turn: 끝에 옆으로 돌아선다
        return {
          field: 'taste', args: [1.04, t, (H / 2 - mix(SHAPE, FACE, lift)) / MIDDLE, HEX * mix(1, 1.16, lift), 0.016 + 0.02 * pulse(t), 0, 0, turn, ...arms.map((v, i) => mix(core, v, glide(seg(t, grow - 0.1 + i * 0.03, grow + 0.8 + i * 0.03)))), mix(0.7, 1.04, smooth(seg(t, -0.85, 0)))], rings: rings(t),
          soft: 9, rim: 0.035, dither: 0.034,
        };
      },
      marks: (t) => [
        { kind: 'lights', dots: [], links: lattice.flatMap((size, i) => { // 그래프의 눈금
          const alpha = [0.62, 0.4, 0.36][i] * smooth(seg(t, set(i) - 0.4, set(i) + 0.3)) * (1 - smooth(seg(t, bye - 0.26, bye))), far = MIDDLE * HEX * size * out(seg(t, born(SPREAD + i), set(i))), at = (k: number) => [MIDDLE + Math.sin((k * TAU) / 6) * far, SHAPE - Math.cos((k * TAU) / 6) * far];
          return alpha > 0 ? Array.from({ length: 6 }, (_, k) => { const [[x0, y0], [x1, y1]] = [at(k), at(k + 1)]; return { x0, y0, x1, y1, color: rgb(ink), alpha }; }) : [];
        }) },
        ...p.line(tr('My taste', '내 취향은'), MIDDLE, 300, 50, { ink, font: SEMI, quiet: 1, ...show(t, 0.3, bye) }),
        ...SIDES.flatMap(({ label }, i) => {
          const th = (i * TAU) / 6, r = MIDDLE * HEX * 1.13, side = Math.sin(th), half = p.width(label, 42, SEMI) / 2, x = MIDDLE + side * r + (Math.abs(side) > 0.1 ? Math.sign(side) * half * 0.45 : 0);
          return p.line(label, clamp(x, 66 + half, W - 66 - half), SHAPE - Math.cos(th) * r + (Math.cos(th) < 0 ? 44 : -44 - Math.max(0, half - 80) * 0.7 * Number(Math.abs(side) > 0.1)), 42, { ink: WHITE, font: SEMI, ...show(t, grow + 0.3 + i * 0.07, bye, 20) });
        }),
        ...lines.lines.flatMap((text, i) => p.line(text, MIDDLE, 398 + i * lines.size * 1.16, lines.size, { ink, ...show(t, grow + 0.7, bye) })),
      ],
    };
  },

  // ── 카드 한 장 ── 옆으로 돌아선 육각형의 빛이 그대로 돌며 내 우주를 요약한 카드가 된다. 앱을 내려받는 안내도 여기에서만 한다
  card({ story: { stars, palate, nickname }, p, prev }, ink) {
    const on = prev === 'taste' ? -0.035 : -0.5; // 카드가 나타나는 때. 취향의 빛이 옆으로 돌아선 순간에 이어받고, 지구 속에서는 멀리서 다가오고, 그 밖에는 앞 장면을 밀며 올라온다
    const pose = (t: number): Mark => {
      const k = out(seg(t, prev === 'taste' ? 0 : on, B(3.2))), idle = Math.max(0, t - B(2.4)), ry = -1.5 * Math.PI * (1 - k) + 0.3 * Math.sin(idle * 0.95) * smooth(seg(t, B(2.4), B(4)));
      const [y, scale, lit] = prev === 'taste' ? [FACE, mix(0.72, 1, out(seg(t, 0, 1.6))), 0.78 * (1 - smooth(seg(t, 0, 0.4)))] : prev === 'homes' ? [FACE, mix(0.05, 1, inout(seg(t, on, 0.95))), 1 - smooth(seg(t, 0.1, 0.7))] : [FACE + 1700 - pan(t), 1, 0];
      return { kind: 'card', y: y - pan(t - CARD), turn: [0.05 * Math.sin(t * 0.8), ry, mix(0, -0.045, k) + 0.02 * Math.sin(t * 0.7)], scale, sheen: 0.7 + 1.9 * Math.sin(ry * 1.2 + 0.25), lit };
    };
    const head = tr('My universe on one card', '내 우주가 카드 한 장으로');
    return {
      long: CARD, stills: [B(4.4)], open: [-0.4, 0.6], late: 0.65, cues: {}, face: faceOf(stars, palate, nickname, p),
      ground: (t) => ({ field: 'marble', args: [1, 0.6 + t * 0.34, 0.47 + 0.02 * pulse(t), 0.3, -1.22], soft: 11, glow: 0.14, carve: smooth(seg(t, 0.2, 0.9)) }),
      marks: (t) => [
        ...(t > on ? [pose(t)] : []), ...p.line(head, MIDDLE, 306, p.fit(head, 58, ROOM), { ink, ...show(t, B(2), CARD - 0.3) }),
      ],
    };
  },

  // ── 로고로 맺기 ── 카드가 위로 물러나고, 내내 아래에 있던 이름표가 올라오며 큰 로고가 된다. 앱을 내려받는 안내는 여기에서만 한다
  outro({ p }) {
    const [store, legal] = Platform.OS === 'ios'
      ? [tr('Download on the App Store', 'App Store에서 다운로드'), tr('App Store is a service mark of Apple Inc., registered in the U.S. and other countries.', 'App Store는 미국 및 다른 국가에 등록된 Apple Inc.의 서비스 마크입니다.')]
      : [tr('Get it on Google Play', 'Google Play에서 다운로드'), tr('Google Play is a trademark of Google LLC.', 'Google Play는 Google LLC의 상표입니다.')]; // Apple 규칙: 'App Store'는 한국어 문장에서도 영어로 쓰고, 이 이름이 나온 영상은 상표 안내를 보여 준다
    return {
      long: B(6), open: [-0.65, 0], cues: {}, brand: (t) => glide(seg(t, -0.6, TOAST)),
      ground: (t) => { const wide = smooth(seg(t, -0.3, 1.1)), swell = Math.exp(-Math.max(0, t - TOAST) * 2) * smooth(seg(t, TOAST - 0.1, TOAST + 0.12)); return { field: 'lobes', args: [1 + 0.08 * throb(t) + 0.2 * swell, 4 + t * 1.5, 0.5, 0.5 * (1 - wide) - 0.1 * swell, 1], soft: 8, rim: 0.1 + 0.14 * swell, glow: 0.14 * (1 - wide), carve: 1 - wide }; }, // 로고가 다 커지는 순간 가장자리의 빛이 한 번 부풀었다 가라앉는다
      marks: (t) => [...p.line(store, MIDDLE, 1384, p.fit(store, 54, ROOM), { ink: WHITE, quiet: 1, ...show(t, TOAST + 0.25) }), ...faint(p.line(legal, MIDDLE, 1470, p.fit(legal, 23, ROOM, FINE), { ink: WHITE, font: FINE, quiet: 1, ...show(t, TOAST + 0.35) }), 0.6)],
    };
  },
};
const CARD = B(8), TOAST = 1.032; // 카드 장면의 길이 · 로고가 다 커지는 때 — 음악에서 잔이 부딪히는 순간(scripts/film-sound/render.mjs 의 FULL)
const TAKE = 0.08; // 큰 숫자를 다음 장면이 이어받는 때 — 그 장면이 시작하기 조금 전

// 취향을 한마디로 — 두 번째 갈래가 첫 번째에 버금가면 둘 다 말한다. 갈래의 세기는 육각 그래프에서 뻗은 길이의 제곱으로 견준다
export function tasteWords({ sides }: Palate): { likes: string; short: string } {
  const force = sides.map((d) => reach(d) ** 2), order = sides.map((_, i) => i).sort((a, b) => force[b] - force[a]), strong = order.slice(0, force[order[1]] >= 0.8 * force[order[0]] ? 2 : 1), [one, two] = strong.map((i) => SIDES[i].label), brief = strong.map((i) => SIDES[i].label.split('·')[0]);
  return { likes: two ? tr(`${one} & ${two}`, `${one}${josa(one, '과', '와')} ${two}`) : one, short: brief.join(tr(' · ', '·')) };
}

// 카드의 앞면(660×980) — 노을 속의 별자리, 제목, 네 가지 사실. 모르는 것은 적지 않는다
function faceOf(stars: Star[], palate: Palate | null, nickname: string | null, p: Pen): Face {
  const axes = facing(VIEW), flat = stars.map((s) => [0, 1].map((k) => axes[k].reduce((sum, v, i) => sum + v * s.sky[i], 0))), mid = [0, 1].map((k) => (Math.max(...flat.map((q) => q[k])) + Math.min(...flat.map((q) => q[k]))) / 2), far = Math.max(1.6, ...flat.map((q) => Math.hypot(q[0] - mid[0], q[1] - mid[1])));
  const spots = flat.map((q) => [282 + ((q[0] - mid[0]) / far) * 184, 268 - ((q[1] - mid[1]) / far) * 184]), size = stars.length > FEW ? Math.min(1, (45 / stars.length) ** 0.45) : 1.7, PX = 1.7, white = (text: string, x: number, y: number, size: number, o: Partial<Style> = {}) => p.line(text, x, y, size, { ink: WHITE, align: 'left', px: size * PX, ...o });
  const fit = (text: string, size: number) => p.fit(text, size, 506, HEAVY, LS), title = titleOf(nickname), one = fit(title, 88), owner = ownerOf(nickname), whole = tr('Universe', '우주');
  const isos = homesOf(stars), day = calendar(stars).short(stars[0].at), taste = palate && tasteWords(palate).short;
  const facts = [[tr('Drinks met', '만난 술'), drinksOnly(stars.length)], isos.length ? [tr('From', '고향'), isos.length > 1 ? countries(isos.length) : countryName(isos[0])] : null, day ? [tr('First star', '첫 별'), day] : null, taste ? [tr('Taste', '취향'), taste] : null].filter((x) => !!x);
  const tab = 556 + 54, brand = p.line(NAME, 0, 2, 40, { ink: PLASTIC.tabInk, align: 'left', px: 40 * PX }).map((m) => ({ ...m, x: tab - m.y, y: 44 + 88 + m.x, turn: true })); // 오른쪽 띠에 세로로 눕힌 서비스 이름
  return {
    dots: spots.map(([x, y], i) => [x, y, (stars[i].loved ? 5.4 : 3.6) * size]), links: linksOf(stars).map(([a, b]) => [spots[a][0], spots[a][1], spots[b][0], spots[b][1]]),
    marks: [
      { kind: 'logo', x: tab - 2, y: 80, size: 84, alpha: 1, turn: true }, ...brand,
      ...(one >= 56 ? white(title, 44, 572, one, { font: HEAVY, ls: LS }) : [...white(owner, 44, 526, fit(owner, 44), { font: HEAVY, ls: LS }), ...white(whole, 44, 596, fit(whole, 80), { font: HEAVY, ls: LS })]),
      ...facts.flatMap(([what, value], i) => { const x = 44 + (i % 2) * 262, y = 704 + Math.floor(i / 2) * 132; return [...p.line(what, x, y, 27, { ink: PLASTIC.dim, font: SEMI, align: 'left', px: 27 * PX }), ...white(value, x, y + 47, p.fit(value, 46, 236))]; }),
    ],
  };
}
const drinksOnly = (n: number) => tr(String(n), drinks(n));
