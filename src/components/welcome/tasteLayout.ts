// 맛 별자리의 자리 — 온보딩의 맛 고르기에서 하늘에 흩어진 열두 맛과, 고른 셋이 길잡이에게 모여드는 길.
// 화면과 분리해 테스트한다.
import type { WelcomeLayout } from './layout';
import type { Taste } from '../../data/tastes';

export type XY = [number, number];

// 하늘에 흩어 놓은 열두 맛(너비 300 기준). 비슷한 맛끼리 가까이 두되 줄이 맞아 보이지 않게 했다.
// 가운데 줄의 맛은 양옆보다 충분히 높다 — 양옆의 두 맛을 고르면 이어지는 선이 가운데 맛의 이름을 줄 긋듯 지나가지 않게
const SPOT: Record<Taste, XY> = {
  sweet: [58, 222], carbonation: [163, 192], nutty_roasted: [246, 214], floral_herbal: [48, 287], body: [141, 261], oak_vanilla: [235, 283],
  fruity: [71, 362], umami: [171, 343], peat_smoky: [256, 372], acidity: [50, 436], yeast_earthy: [152, 411], spicy: [231, 435],
};
const SPAN = 244; // 가장 위와 가장 아래 맛의 높이 차이

export interface TasteLayout {
  spots: Record<Taste, XY>;
  hit: { w: number; h: number }; // 맛 하나를 누를 수 있는 넓이
  note: number; // 안내 글의 위치
  horizon: number; // 맛을 고르는 동안 물러나 있는 수평선
}

export function tasteLayout(L: WelcomeLayout): TasteLayout {
  const { w, h } = L, note = L.head + L.titleLine * 2 + 8;
  // 안내 글과 수평선 사이에 펼친다
  const horizon = Math.min(h * 0.815, h - L.bottom - 52 - 24);
  const first = note + 23 + 26, last = horizon - 45;
  const sx = Math.min(w, 480) / 300, sy = Math.min(sx * 1.2, (last - first) / SPAN);
  const y0 = first + (last - first - SPAN * sy) * 0.4;
  const spots = Object.fromEntries(Object.entries(SPOT).map(([t, [x, y]]) => [t, [w / 2 + (x - 150) * sx, y0 + (y - 192) * sy]])) as Record<Taste, XY>;
  return { spots, hit: { w: 74 * sx, h: 62 * sy }, note, horizon };
}

export const MEET_MS = { sky: 1450, list: 1050 }; // 다 모일 때까지 — 우주로 들어갈 때, 탐색 탭으로 돌아갈 때

// 이어진 셋이 한 점(to)에 모이는 길 — 천천히 돌기 시작해, 작아지며 점점 빠르게 빨려 든다. 화면(너비 w) 밖으로 나가지 않는 쪽으로 돈다.
// ks 는 길을 나눌 자리(0 제자리 ~ 1 한 점). 자리마다 셋이 놓이는 곳을 돌려준다
export function gather(from: XY[], to: XY, w: number, ks: number[]): XY[][] {
  const mid = (i: 0 | 1) => from.reduce((sum, p) => sum + p[i], 0) / from.length, cx = mid(0), cy = mid(1);
  const swirl = (side: 1 | -1) => ks.map((k) => {
    const e = 0.36 * (1 - k) * (1 - k) * k + 1.92 * (1 - k) * k * k + k * k * k, lead = e ** 2.6, far = (1 - e) * (1 + 0.05 * Math.sin(Math.PI * e)), turn = side * Math.PI * e ** 1.9;
    const c = Math.cos(turn) * far, s = Math.sin(turn) * far;
    return from.map(([x, y]): XY => [cx + (to[0] - cx) * lead + (x - cx) * c - (y - cy) * s, cy + (to[1] - cy) * lead + (x - cx) * s + (y - cy) * c]);
  });
  const near = (way: XY[][]) => Math.min(...way.flat().map(([x]) => Math.min(x, w - x))); // 화면 옆 가장자리에 가장 가까워지는 거리
  const way = swirl(1), other = near(way) < 6 ? swirl(-1) : way;
  return near(other) > near(way) ? other : way;
}
