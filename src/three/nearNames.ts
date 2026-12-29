// nearNames.ts — 하늘을 바라볼 때 이름을 띄울 별 고르기. 화면 한가운데에 가깝고 앞에 있는 별부터, 서로 가리지 않게.
// 화면 좌표만 받아 계산한다. 별에 붙여 그리고 서서히 바꾸는 일은 UniverseEngine 이 맡는다.

export const NEAR_NAMES = 5; // 멀리서 하늘을 바라볼 때 띄우는 이름의 수
export interface Box { left: number; top: number; right: number; bottom: number }
// 이름을 놓을 수 있는 높이와, 그 안에서 비켜야 할 자리(길잡이)
export interface NameArea { top: number; bottom: number; hole?: Box }
export interface StarAt { id: string; text: string; x: number; y: number; far: number } // 화면 좌표와 카메라에서의 거리
export interface Named { id: string; o: number } // o 는 이름의 진하기 — 바라보는 곳에서 멀수록 옅다

const MAX_W = 152, TOP = 32, FOOT = 14; // 이름 한 줄의 가장 긴 너비와, 별에서 이름의 위끝·아래끝까지(px)
const EDGE = 10, GAP_X = 12, GAP_Y = 9; // 화면 옆 여백, 이름끼리 띄우는 거리
const DEPTH = 6.5; // 이만큼 더 멀리 있는 별은 화면 끝에 있는 별만큼 멀게 본다
const STAY = 0.3; // 이미 떠 있는 이름은 조금 멀어져도 남긴다 — 하늘이 도는 동안 자꾸 바뀌지 않게

// 이름의 너비 어림 — 13px 글자에서 한글은 넓고 영문·숫자는 좁다
export function nameWidth(text: string): number {
  let w = 0;
  for (const c of text) w += c === ' ' ? 4 : c > '\u2e7f' ? 11.9 : /[ilj.,'’()|]/.test(c) ? 4.4 : /[A-ZmwMW]/.test(c) ? 9.6 : 7.6;
  return Math.min(MAX_W, w);
}
// 이름의 가로 가운데 — 화면 가장자리의 별은 이름만 안쪽으로 당긴다
export const nameX = (x: number, width: number, w: number): number => Math.max(EDGE + width / 2, Math.min(w - EDGE - width / 2, x));
export const nameBox = (s: { x: number; y: number }, width: number, w: number): Box => {
  const x = nameX(s.x, width, w);
  return { left: x - width / 2, right: x + width / 2, top: s.y - TOP, bottom: s.y - FOOT };
};
const near = (a: Box, b: Box, gx: number, gy: number) => a.left < b.right + gx && b.left < a.right + gx && a.top < b.bottom + gy && b.top < a.bottom + gy;

// limit 개까지 고른다. on 은 지금 떠 있는 이름들
export function pickNames(stars: StarAt[], view: { w: number; h: number }, area: NameArea, limit: number, on: ReadonlySet<string>): Named[] {
  const seen = stars.filter((s) => s.x > EDGE && s.x < view.w - EDGE && s.y - TOP >= area.top && s.y + FOOT <= area.bottom);
  const front = seen.reduce((m, s) => Math.min(m, s.far), Infinity);
  const ranked = seen.map((s) => ({ s, away: Math.hypot((s.x - view.w / 2) / (view.w / 2), (s.y - view.h / 2) / (view.h / 2)) + (s.far - front) / DEPTH }))
    .sort((a, b) => a.away - (on.has(a.s.id) ? STAY : 0) - (b.away - (on.has(b.s.id) ? STAY : 0)));
  const placed: Box[] = [], out: Named[] = [], later: typeof ranked = [];
  const put = (list: typeof ranked, second: boolean) => {
    for (const it of list) {
      if (out.length >= limit) return;
      const { s, away } = it, box = nameBox(s, nameWidth(s.text), view.w);
      if ((area.hole && near(box, area.hole, 4, 4)) || placed.some((p) => near(box, p, GAP_X, GAP_Y))) continue;
      // 다른 별이 이름 위에 겹쳐 빛나면 뒤로 미룬다. 자리가 남으면 그래도 띄운다
      if (!second && !on.has(s.id) && seen.some((x) => x !== s && x.x > box.left - 3 && x.x < box.right + 3 && x.y > box.top - 2 && x.y < box.bottom + 2)) { later.push(it); continue; }
      placed.push(box);
      out.push({ id: s.id, o: 1 - 0.42 * Math.min(1, away / 1.7) });
    }
  };
  put(ranked, false); put(later, true);
  return out;
}
