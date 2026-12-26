// 내 우주 이미지 — 하늘에는 내 별자리, 바다에는 그 별들이 술 이름으로 비친다. 앱 인트로와 같은 바다와 글꼴을 쓴다.
// 바다와 수평선에 선 사람은 assets/recap/sea.jpg 에 있고 별자리는 장면(RecapScene)이 그린다. 여기서는 그 위에 얹을 글자의 자리를 정한다.
import { CAT_INK } from '../theme/tokens';
import { tr } from '../i18n';
import type { Pic, Txt } from '../../modules/bu-video';
import { blend, countries, ruler, stars, titleOf } from './overlay';
import type { Options, Stage } from './overlay';
import { LABEL } from './shapes';
import { H, mix, seg, smooth, W } from './timeline';

const LATIN = 'Baskerville', SERIF = `${LATIN},BUSerifKR,HiraMinProN-W3`; // 인트로의 글꼴 — 영문 · 한글 · 한자와 가나
const WARM = 'f7eee9', ICE = 'ecf0ff'; // 인트로의 글자색 · 바다에 비친 빛의 색

// 바다 — 눈높이에서 내려다본 평면에 이름을 눕힌다. 수평선에서 d(px) 아래에 놓인 글자는 d 에 비례해 커지고, 세로로는 d / LENS 만큼 눌리며, 소실점 쪽으로 기운다
export const HORIZON = 1135, SHORE = 1682; // 수평선 · 가장 가까운 이름의 밑줄(px). 그 아래는 서비스 라벨의 자리
const VANISH = 492, LENS = 530; // 줄들이 모이는 곳 — 수평선에 선 사람 가까이 · 작을수록 위에서 내려다본다
const EM = 0.078, PITCH = 1.4; // 글자 크기(d 에 견준 비율) · 줄 간격(글자 크기에 견준 비율)
const TINY = 6.5, FINE = 13; // 이보다 작아지면 이름 대신 반짝이는 물결만 남긴다 · 이보다 작으면 글자마다 기울이지 않고 이름을 통째로 기울인다
export function waves(): { d: number; size: number }[] {
  const rows = [], near = SHORE - HORIZON;
  for (let k = 0; ; k++) { const d = 1 / (1 / near + (k * EM * PITCH) / LENS), size = d * EM; if (size < TINY) return rows; rows.push({ d, size }); }
}

// 0–1 사이의 고른 값. 같은 글에는 늘 같은 값을 준다 — 다시 만들어도 이름의 자리와 술의 음이 바뀌지 않는다
export function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 2 ** 32;
}

export function makePoster(stage: Stage, o: Options): { texts: Txt[]; pics: Pic[] } {
  const list = stage.stars, width = ruler(o.measure, SERIF), texts: Txt[] = [];
  const put = (text: string, x: number, y: number, size: number, alpha: number, more: Partial<Txt> = {}) => texts.push({ text, x, y, size, font: SERIF, color: WARM, alpha, ...more });
  const dim = (d: number) => mix(1, 0.3, smooth(seg(d, 440, SHORE - HORIZON + 20))); // 라벨에 가까운 물결은 어둠에 잠긴다

  // 글자마다 기우는 정도가 다르므로 이름을 글자로 나누고, 그 글자까지의 폭(크기 1일 때)을 재 둔다
  const cuts = list.map((s) => [...s.name.normalize('NFC')]), ends = cuts.map((chars) => o.measure(chars.map((_, i) => chars.slice(0, i + 1).join('')), SERIF).map((w) => w / 100));

  // 이름을 놓는 차례 — 영상의 주인공부터. 읽기 좋은 줄의 가운데부터 채우고, 이름이 모자라면 되풀이해 바다를 다 채운다
  const lead = stage.cast.map((c) => c.star), rest = list.map((_, i) => i).filter((i) => !lead.includes(i)).sort((a, b) => hash(list[a].id) - hash(list[b].id));
  const rows = waves(), held = rows.map(() => new Set<number>()), clear = rows.map(({ d, size }) => size * dim(d)); // 줄마다 놓은 이름 · 읽기 좋은 정도
  let queue = [...lead, ...rest];
  for (const r of rows.map((_, r) => r).sort((a, b) => clear[b] - clear[a])) {
    const { d, size } = rows[r], gap = size * 1.5, kern = size * 0.045, y = HORIZON + d, near = d / (SHORE - HORIZON), flat = d / LENS;
    const middle = 500 + 200 * (hash(`${d}`) - 0.5); // 빛이 비치는 자리의 가운데. 줄마다 조금씩 어긋나 이름이 세로로 줄을 맞추지 않는다
    const cut: number[] = []; // 화면 끝에서 잘린 이름 — 다음 줄들에 먼저 놓아 온전히 보이게 한다
    let left = middle, right = middle, first = true; // 왼쪽 이름이 끝날 자리 · 오른쪽 이름이 시작할 자리
    while (left > 0 || right < W) {
      if (!queue.length) queue = cut.splice(0);
      const fresh = queue.findIndex((i) => !held.slice(Math.max(0, r - 2), r + 3).some((row) => row.has(i))), i = queue.splice(Math.max(0, fresh), 1)[0]; // 가까운 줄에는 같은 이름을 되풀이하지 않는다
      const w = ends[i][ends[i].length - 1] * size + kern * (cuts[i].length - 1);
      if (first) { right = middle - w / 2; left = right - gap; first = false; }
      const ahead = left <= 0 || (right < W && right - middle <= middle - left), x = ahead ? right : left - w; // 가운데에 가까운 쪽부터
      if (ahead) right += w + gap; else left -= w + gap;
      held[r].add(i);
      (x < 0 || x + w > W ? cut : queue).push(i);
      const at = x + w / 2, side = Math.exp(-(((at - 500) / (230 + 420 * near)) ** 2)), pool = Math.exp(-(((at - 470) / (70 + 230 * near)) ** 2)); // 사람 아래로 비치는 빛에 가까울수록 밝다
      const alpha = Math.min(1, (0.12 + 0.62 * side + 0.3 * pool) * (0.72 + 0.5 * hash(`${d}·${x}`)) * dim(d));
      const lay = (text: string, from: number, wide: number) => put(text, from, y, size, alpha, {
        color: blend(ICE, CAT_INK[list[i].cat].slice(1), 0.42), align: 'left', tracking: kern, shadow: 0, glow: size > FINE ? 0.35 : 0, flat, lean: (from + wide / 2 - VANISH) / LENS,
      });
      if (size < FINE) lay(cuts[i].join(''), x, w);
      else cuts[i].forEach((ch, k) => { const a = (k ? ends[i][k - 1] : 0) * size + kern * k; if (ch !== ' ') lay(ch, x + a, ends[i][k] * size + kern * k - a); });
    }
    queue.unshift(...cut);
  }

  // 제목 · 별과 나라의 수 · 서비스 이름
  const title = titleOf(o.nickname).replace(/'/g, '’'), track = 2;
  put(title, W / 2, 300, Math.min(98, (860 - track * title.length) / width(title, 1)), 1, { tracking: track });
  const facts = [stars(list.length), ...(stage.homes.length ? [tr(countries(stage.homes.length), `${stage.homes.length}개국`)] : [])];
  const wide = facts.map((x) => width(x, 34) + 3 * (x.length - 1)), dot = 34; // dot: 가운뎃점 앞뒤로 비우는 폭
  let x = W / 2 - (wide.reduce((sum, w) => sum + w, 0) + dot * (facts.length - 1)) / 2;
  facts.forEach((text, i) => {
    if (i) put('·', x - dot / 2, 388, 34, 0.7, { font: 'Pretendard-Regular' }); // 세리프의 가운뎃점은 글자 폭의 한쪽에 치우쳐 있다
    put(text, x, 388, 34, 0.82, { align: 'left', tracking: 3 });
    x += wide[i] + dot;
  });
  // 앱 아이콘과 이름. 아이콘은 assets/icon.png 을 둥글게 자르고 가는 테두리를 두른 것 — 앱 아이콘이 바뀌면 함께 바꾼다
  const brand = 'Bottle Universe', name = 46, tight = -1.2, icon = 72, space = 20, all = icon + space + ruler(o.measure, LATIN)(brand, name) + tight * (brand.length - 1), start = (W - all) / 2;
  put(brand, start + icon + space, LABEL, name, 0.94, { font: LATIN, tracking: tight, align: 'left' });
  return { texts, pics: [{ uri: o.art.icon, x: start, y: LABEL - icon / 2, w: icon, h: icon, alpha: 1 }] };
}
