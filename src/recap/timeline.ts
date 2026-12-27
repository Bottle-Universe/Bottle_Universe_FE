// 내 우주 영상의 시간표 — 세 막이 한 번도 끊기지 않고 이어진다.
// 1막 나의 우주: 한가운데 크게 뜬 제목이 위로 올라가고, 그 자리에서 첫 별이 켜진다. 카메라가 물러나며 별이 하나씩 늘어 별자리로 이어진다.
// 2막 별들의 고향: 별자리의 선이 풀리며 별들이 한꺼번에 떨어진다 → 아래에서 떠오른 지구의 저마다의 고향에 내려앉아 나라에 불을 켠다.
// 3막 숫자로 본 우주: 지구로 내려가 지평선 위에서 몇 종인지 센다 → 내가 만난 술의 카드가 여러 열로 엇갈려 흐르다 멈추고, 주요 술이 한 장씩 벽에서 나와 커진다 → 주종의 띠가 솟아 카드를 덮는다 → 띠가 저마다 말려 내 취향을 이루는 향과 맛의 행성이 된다 → 행성들이 별로 흩어져 내 우주가 되어 천천히 돈다.
// 끝: 아래에 있던 로고가 떠오르며 커지고, 우주는 병 속으로 들어간다. 앱 소개로 마친다.
// 보여 줄 것이 없는 장면은 빼고 뒤를 당긴다. 장면은 모두 배경 음악(score.ts)의 박자에 맞춰 넘어간다.
export const W = 1080, H = 1920;
export const PACE = 1.2; // 시간표의 1초를 영상에서는 이만큼 늘려 보여 준다 — 모든 장면이 같은 비율로 느긋해진다
export const BEAT = 0.6; // 배경 음악의 한 박. 영상에서는 0.72초(1분에 83박)다

// far: 별자리가 화면에 꽉 차게 보이는 거리 · globe: 지구본에서 고향들을 도는 데 걸리는 시간(0이면 지구본 없이) · cast: 크게 보여 줄 주요 술의 수(0이면 카드의 벽 없이) · mix: 주종 비율을 보여 준다 · taste: 내 취향을 이루는 향과 맛을 보여 준다
export interface Plan { far: number; globe: number; cast: number; mix: boolean; taste: boolean }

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
export const VIEW = 0.62, POLE = 1.15; // 1막의 끝에서 별자리를 바라보는 방향(가로각·세로각)
export const FOCUS = H / 2 / Math.tan((25 * Math.PI) / 180); // 거리 1에서 길이 1이 화면에 보이는 크기(px)
export const MIDDLE = 1120; // 지구의 가운데 높이(px)
export const GROW = 1.05; // 끝에서 로고가 다 커지기까지 걸리는 시간
export const COLS = 3; // 술 카드의 벽을 이루는 열의 수

export type Timeline = ReturnType<typeof timeline>;
export function timeline(plan: Plan) {
  const land = plan.globe > 0;
  const rise = 1, born = 1.45, on = (beats: number) => born + BEAT * beats; // 제목이 올라가기 시작하는 때 · 첫 별이 켜지는 때. 음악의 첫 박이다
  const grow = on(2), grown = on(5); // 다음 별들이 켜지기 시작하는 때 · 별자리가 다 이어진 때
  const fall = land ? on(5.5) : NEVER, globe = land ? on(8) : NEVER; // 별들이 떨어지기 시작하는 때 · 첫 별이 고향에 닿는 때
  let at = land ? globe + BEAT * Math.max(4, Math.ceil((plan.globe + 1.91) / BEAT - 1e-6)) : on(8.5); // 여기까지 이어 붙였다 — 고향들을 다 돌고, 지평선으로 내려가 몇 종인지 셀 만큼
  const count = at - 0.76, dive = count - 0.65, landed = land ? dive - 0.42 : NEVER; // 지평선 위에 닿은 때, 이 뒤에서 장면을 갈아 끼운다 · 지평선으로 내려가기 시작하는 때 · 마지막 나라가 켜지는 때
  const cast = plan.cast ? at : NEVER, each = BEAT * (plan.cast > 1 ? 2 : 3.5); // 카드의 열들이 흐르기 시작하는 때 · 주요 술 하나를 보는 시간
  const stops = Array.from({ length: COLS }, (_, k) => cast + BEAT * (3 + k / 4)); // 열이 왼쪽부터 하나씩 멈추는 때
  const zoom = cast + BEAT * (plan.cast > 1 ? 4 : 0.5), turns = Array.from({ length: Math.max(0, plan.cast - 1) }, (_, k) => zoom + each * (k + 1)); // 첫 카드가 벽에서 나와 커지기 시작하는 때 · 다음 카드로 옮겨 가는 때들
  if (plan.cast) at = zoom + each * plan.cast;
  const bands = plan.mix ? at : NEVER; if (plan.mix) at = bands + BEAT * 2.5; // 지평선이 주종의 띠로 갈라지는 때
  const taste = plan.taste ? at : NEVER; if (plan.taste) at = taste + BEAT * 3.5; // 띠가 행성으로 말리는 때
  const finale = at, outro = finale + BEAT * 8, end = outro + BEAT * 6; // 내 우주가 떠올라 도는 때 · 로고가 커지기 시작하는 때 · 스토어 안내까지 다 읽고 끝나는 때
  const near = 4.6, back = (k: number) => near * (plan.far / near) ** k; // 첫 별에서 물러나는 거리. k: 0 = 첫 별, 1 = 별자리 전체
  const home = 11.9, down = (k: number) => plan.far * (home / plan.far) ** k; // 거기서 지구로 다가가는 거리. k: 0 = 별자리 전체, 1 = 지구
  const before: Key[] = [
    [0, 5.3, 1.32, 1, -40], [born, near, 1.3, 1, -40], [born + 0.45, back(0.1), 1.28, 0.95, -46], [grow, back(0.54), 1.24, 0.5, -76], [grow + 0.5, back(0.88), 1.19, 0.14, -108], [grow + 1, back(0.985), 1.16, 0.02, -119], [grown, back(1), POLE, 0, -120],
    ...(land ? [
      [fall, plan.far, POLE, 0, -120], [fall + 0.25, down(0.2), 1.155, 0, -123], [fall + 0.6, down(0.67), 1.17, 0, -133], [fall + 1, down(0.95), 1.19, 0, -148],
      [globe, home, 1.2, 0, 960 - MIDDLE], [dive, 11.4, 1.2, 0, 960 - MIDDLE], [count, 11.2, 1.2, 0, 960 - MIDDLE],
    ] : [[count, plan.far * 1.04, POLE, 0, -120]]) as Key[],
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
  const zoomed = before.map(([t, r, ...rest]) => [t, Math.log(r), ...rest] as Key); // 물러나고 다가가는 빠르기가 고르게 느껴지도록 거리는 곱으로 잇는다
  return {
    plan, before,
    // 시각 t 의 카메라(지평선에 닿기 전까지)
    camera: (t: number) => ({ r: Math.exp(track(zoomed, t, 1)), th: VIEW + TURN * (t - grown), ph: track(before, t, 2), first: track(before, t, 3), shift: track(before, t, 4) }),
    rise, born, grow, grown, fall, globe, landed, dive, count, cast, stops, zoom, turns, bands, taste, finale, outro, end,
    film: end * PACE, // 영상의 길이(초)
  };
}

export const FEW = 6; // 별이 이만큼 이하면 하나하나 이름을 보여 준다
// 별이 하늘에 켜지는 시각 — 처음엔 하나씩, 뒤로 갈수록 빠르게. 다 모인 개수와, 별이 몇 개뿐이면 마지막 별의 이름까지 읽을 틈을 남긴다.
export function birthTimes(n: number, { born, grow, grown }: Timeline): number[] {
  const last = n > FEW ? grown - 0.5 : Math.min(grown - 0.8, grow + 0.9 * (n - 2));
  return Array.from({ length: n }, (_, i) => (i === 0 ? born : grow + (last - grow) * (n > 2 ? (i - 1) / (n - 2) : 0) ** (1 / 1.4)));
}
