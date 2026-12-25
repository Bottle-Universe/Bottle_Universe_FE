// 내 우주 영상의 시간표 — 보여 줄 것이 없는 장면은 빼고, 뒤 장면과 카메라를 그만큼 앞으로 당긴다.
// 모든 장면이 있을 때 19.6초. 인스타그램 스토리에 한 번에 올릴 수 있는 20초를 넘기지 않는다.
export const W = 1080, H = 1920;
// '내가 아끼는 별' 목록에서 별이 서는 자리(px)
export const ROW = { x: 128, y: 516, gap: 138 };

// 있을 때만 나오는 장면: 가장 빛나는 별자리 · 별들의 고향(지구본) · 내가 아끼는 별(이름 목록)
export interface Plan { chart: boolean; globe: boolean; loved: boolean }

const clamp = (v: number) => Math.max(0, Math.min(1, v));
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
export const smooth = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);
export const out = (x: number) => 1 - (1 - x) ** 3;

// [시각, 거리, 가로각, 세로각, 첫 별을 보는 정도, 화면 세로 밀기(px), 대표 별자리를 보는 정도]
type Key = [number, number, number, number, number, number, number];
const NEVER = 1e6; // 빠진 장면의 시각

export type Timeline = ReturnType<typeof timeline>;
export function timeline(plan: Plan) {
  const globe = plan.chart ? 0 : 2.9, loved = globe + (plan.globe ? 0 : 3.3), card = loved + (plan.loved ? 0 : 2.9);
  // 지구본이 한 바퀴 도는 동안 돌아간 만큼을 채워, 지구본이 없을 때 카메라가 홱 돌지 않게 한다
  const turn = plan.globe ? 0 : 3.9;
  const move = (keys: Key[], shift: number, th = 0): Key[] => keys.map(([t, r, a, ...rest]) => [t - shift, r, a + th, ...rest]);
  const keys: Key[] = [
    [0, 5.0, 2.3, 1.32, 1, -40, 0],
    [1.4, 4.6, 2.45, 1.3, 1, -40, 0],
    [2.6, 5.4, 2.6, 1.28, 1, -40, 0],
    [4.7, 12.0, 3.0, 1.2, 0.5, -90, 0],
    [6.8, 20.0, 3.4, 1.15, 0, -130, 0],
    ...(plan.chart ? [[7.8, 14.6, 3.62, 1.13, 0, -130, 0.85], [9.95, 13.6, 3.95, 1.1, 0, -130, 0.85]] as Key[] : []),
    ...(plan.globe ? move([[10.8, 11.4, 3.95, 1.02, 0, -160, 0], [12.1, 11.2, 1.9, 0.86, 0, -160, 0], [13.4, 11.4, 0.05, 0.96, 0, -160, 0]], globe) : []),
    ...(plan.loved ? move([[14.5, 17.5, 0.12, 1.05, 0, -100, 0], [16.6, 18.5, 0.24, 1.1, 0, -100, 0]], loved, turn) : []),
    ...move([[17.7, 23.5, 0.4, 1.13, 0, -100, 0], [19.6, 26.5, 0.62, 1.16, 0, -100, 0]], card, turn),
  ];
  // 키프레임을 매끄럽게 잇는다(Catmull-Rom, 시간 간격 보정).
  const track = (t: number, col: number) => {
    let i = 0; while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
    const p0 = keys[Math.max(0, i - 1)], p1 = keys[i], p2 = keys[i + 1], p3 = keys[Math.min(keys.length - 1, i + 2)];
    const h = p2[0] - p1[0], u = clamp((t - p1[0]) / h);
    const m1 = ((p2[col] - p0[col]) / (p2[0] - p0[0])) * h, m2 = ((p3[col] - p1[col]) / (p3[0] - p1[0])) * h;
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * p1[col] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2[col] + (u3 - u2) * m2;
  };
  return {
    keys,
    // 시각 t 의 카메라
    camera: (t: number) => ({ r: track(t, 1), th: track(t, 2), ph: track(t, 3), first: track(t, 4), shift: track(t, 5), group: track(t, 6) }),
    born: 1.2, grow: 2.5, grown: 6.8,
    chart: plan.chart ? 7.2 : NEVER, chartEnd: plan.chart ? 9.95 : NEVER,
    globe: plan.globe ? 10.1 - globe : NEVER, land: plan.globe ? 10.75 - globe : NEVER, landed: plan.globe ? 13.1 - globe : NEVER, back: plan.globe ? 13.4 - globe : NEVER,
    loved: plan.loved ? 13.5 - loved : NEVER, lovedEnd: plan.loved ? 16.6 - loved : NEVER,
    card: 16.9 - card, end: 19.6 - card,
  };
}

// 별마다 태어나는 시각 — 처음엔 하나씩, 뒤로 갈수록 빠르게.
// 별이 몇 개뿐이면 카메라가 조금 물러난 뒤 하나씩 태어나고, 마지막 별의 이름까지 읽을 틈을 남긴다.
export const FEW = 6;
export function birthTimes(n: number, time: Timeline): number[] {
  const last = n > FEW ? time.grown : Math.min(time.grown - 0.8, time.grow + 1.3 + 0.9 * (n - 1));
  return Array.from({ length: n }, (_, i) => (i === 0 ? time.born : time.grow + (last - time.grow) * (i / (n - 1)) ** (1 / 1.4)));
}
