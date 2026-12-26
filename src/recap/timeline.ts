// 내 우주 영상의 시간표 — 세 막이 한 번도 끊기지 않고 이어진다.
// 1막 나의 우주: 한가운데 크게 뜬 제목이 위로 올라가고, 그 자리에서 첫 별이 켜져 은하로 자란다.
// 2막 별들의 고향: 은하가 지구로 모이고, 별들이 저마다의 고향에 내려앉아 나라에 불을 켠다.
// 3막 숫자로 본 우주: 지구로 내려가 지평선 위에서 몇 종인지 센다 → 내가 만난 술의 카드가 여러 열로 엇갈려 흐르다 멈추고, 주요 술이 한 장씩 벽에서 나와 커진다 → 주종의 띠가 솟아 카드를 덮는다 → 띠가 저마다 말려 내 취향을 이루는 향과 맛의 행성이 된다 → 행성들이 별로 흩어져 내 우주가 되어 천천히 돈다.
// 끝: 아래에 있던 로고가 떠오르며 커지고, 우주는 병 속으로 들어간다. 앱 소개로 마친다.
// 보여 줄 것이 없는 장면은 빼고 뒤를 당긴다.
export const W = 1080, H = 1920;
export const PACE = 1.2; // 시간표의 1초를 영상에서는 이만큼 늘려 보여 준다 — 모든 장면이 같은 비율로 느긋해진다

// globe: 지구본에서 고향들을 도는 데 걸리는 시간(0이면 지구본 없이) · cast: 크게 보여 줄 주요 술의 수(0이면 카드의 벽 없이) · mix: 주종 비율을 보여 준다 · taste: 내 취향을 이루는 향과 맛을 보여 준다
export interface Plan { globe: number; cast: number; mix: boolean; taste: boolean }

const clamp = (v: number) => Math.max(0, Math.min(1, v));
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
export const smooth = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);
export const out = (x: number) => 1 - (1 - x) ** 3;
export const glide = (x: number) => (x < 0.5 ? 8 * x ** 4 : 1 - (2 - 2 * x) ** 4 / 2); // 천천히 떠나 빠르게 지나고 천천히 닿는다
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;

// [시각, 거리, 세로각, 첫 별을 보는 정도, 화면 세로 밀기(px)]
type Key = [number, number, number, number, number];
const NEVER = 1e6; // 빠진 장면의 시각
const TURN = 0.115; // 카메라가 우주를 도는 빠르기(초당 라디안). 끝까지 같은 빠르기로 천천히 돈다
export const VIEW = 0.62; // 은하가 나선으로 펼쳐져 보이는 방향 — 1막의 끝과 별 지도를 여기서 본다
export const MIDDLE = 1120; // 지구의 가운데 높이(px)
export const GROW = 1.05; // 끝에서 로고가 다 커지기까지 걸리는 시간
export const COLS = 3; // 술 카드의 벽을 이루는 열의 수

export type Timeline = ReturnType<typeof timeline>;
export function timeline(plan: Plan) {
  const land = plan.globe > 0;
  const rise = 1, born = 1.45; // 제목이 올라가기 시작하는 때 · 첫 별이 켜지는 때
  const grow = 2.4, grown = 4.1; // 다음 별들이 켜지기 시작하는 때 · 은하가 다 자란 때
  const fall = land ? grown + 0.15 : NEVER, globe = land ? fall + 1.15 : NEVER; // 은하가 지구로 모이기 시작하는 때 · 첫 별이 고향에 닿는 때
  const landed = land ? globe + Math.max(0.3, plan.globe + 0.08) : NEVER; // 마지막 나라가 켜지는 때
  const dive = land ? landed + 0.42 : grown + 0.45; // 지평선으로 내려가기 시작하는 때
  const count = dive + 0.65; // 지평선 위에 닿은 때 — 이 뒤에서 장면을 갈아 끼운다
  let at = count + 0.76; // 여기까지 이어 붙였다
  const cast = plan.cast ? at : NEVER, each = plan.cast > 1 ? 1.2 : 2; // 카드의 열들이 흐르기 시작하는 때 · 주요 술 하나를 보는 시간
  const stops = Array.from({ length: COLS }, (_, k) => cast + 1.4 + 0.18 * k); // 열이 왼쪽부터 하나씩 멈추는 때
  const zoom = cast + (plan.cast > 1 ? stops[COLS - 1] - cast + 0.3 : 0.2), turns = Array.from({ length: Math.max(0, plan.cast - 1) }, (_, k) => zoom + each * (k + 1)); // 첫 카드가 벽에서 나와 커지기 시작하는 때 · 다음 카드로 옮겨 가는 때들
  if (plan.cast) at = zoom + each * plan.cast + 0.06;
  const bands = plan.mix ? at : NEVER; if (plan.mix) at = bands + 1.38; // 지평선이 주종의 띠로 갈라지는 때
  const taste = plan.taste ? at : NEVER; if (plan.taste) at = taste + 2.15; // 띠가 행성으로 말리는 때
  const finale = at, outro = finale + 5, end = outro + 3.3; // 내 우주가 떠올라 도는 때 · 로고가 커지기 시작하는 때 · 스토어 안내까지 다 읽고 끝나는 때
  const before: Key[] = [
    [0, 5.3, 1.32, 1, -40], [born, 4.6, 1.3, 1, -40], [born + 0.45, 5, 1.28, 1, -45], [grow + 0.45, 12.6, 1.22, 0.36, -95], [grow + 1, 17.2, 1.18, 0.1, -118], [grown - 0.35, 19.5, 1.158, 0.015, -128], [grown, 20.2, 1.15, 0, -130],
    ...(land ? [[fall + 0.2, 20.6, 1.15, 0, -130], [globe, 11.9, 1.2, 0, 960 - MIDDLE], [dive, 11.4, 1.2, 0, 960 - MIDDLE], [count, 11.2, 1.2, 0, 960 - MIDDLE]] : [[count, 21, 1.15, 0, -130]]) as Key[],
  ];
  // 키프레임을 매끄럽게 잇는다(Catmull-Rom, 시간 간격 보정).
  const track = (keys: Key[], t: number, col: number) => {
    let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
    const p0 = keys[Math.max(0, i - 1)], p1 = keys[i], p2 = keys[i + 1], p3 = keys[Math.min(keys.length - 1, i + 2)];
    const h = p2[0] - p1[0], u = clamp((t - p1[0]) / h);
    const m1 = ((p2[col] - p0[col]) / (p2[0] - p0[0])) * h, m2 = ((p3[col] - p1[col]) / (p3[0] - p1[0])) * h;
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * p1[col] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2[col] + (u3 - u2) * m2;
  };
  return {
    plan, before,
    // 시각 t 의 카메라(지평선에 닿기 전까지)
    camera: (t: number) => ({ r: track(before, t, 1), th: VIEW + TURN * (t - grown), ph: track(before, t, 2), first: track(before, t, 3), shift: track(before, t, 4) }),
    rise, born, grow, grown, fall, globe, landed, dive, count, cast, stops, zoom, turns, bands, taste, finale, outro, end,
    film: end * PACE, // 영상의 길이(초)
  };
}

export const FEW = 6; // 별이 이만큼 이하면 하나하나 이름을 보여 준다
// 별이 하늘에 켜지는 시각 — 처음엔 하나씩, 뒤로 갈수록 빠르게. 다 모인 개수와, 별이 몇 개뿐이면 마지막 별의 이름까지 읽을 틈을 남긴다.
export function birthTimes(n: number, { born, grow, grown }: Timeline): number[] {
  const last = n > FEW ? grown - 0.35 : Math.min(grown - 0.8, grow + 0.9 * (n - 2));
  return Array.from({ length: n }, (_, i) => (i === 0 ? born : grow + (last - grow) * (n > 2 ? (i - 1) / (n - 2) : 0) ** (1 / 1.4)));
}
