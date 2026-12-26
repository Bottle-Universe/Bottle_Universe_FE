// 별들의 고향 — 지구본이 도는 길과, 별이 내려앉아 나라가 켜지는 차례.
// 첫 별의 고향을 보며 시작해, 고향들이 한 번씩 앞에 올 만큼만 한쪽으로 돈다. 이름을 보여 줄 나라가 길잡이라, 이름이 뜰 때 그 나라가 화면에 있다.
import type { Star } from './stars';
import { BEAT } from './timeline';
import type { Timeline } from './timeline';

const TAU = Math.PI * 2;
const wrap = (a: number) => ((a % TAU) + TAU) % TAU;
export const gap = (a: number, b: number) => Math.abs(wrap(a - b + Math.PI) - Math.PI); // 두 경도의 차이(0–π)
export const lonOf = (p: number[]) => Math.atan2(-p[2], p[0]);
const latOf = (p: number[]) => Math.asin(p[1] / Math.hypot(p[0], p[1], p[2]));
const FRONT = 0.7; // 마주 보는 경도에서 이만큼(라디안) 안이면 앞에 온 것이다
const LEAD = 0.75; // 앞에 오기 이만큼 전에, 막 보이기 시작할 때 켜져서 눈길을 이끈다
const LEAST = 0.5; // 한 나라뿐이어도 이만큼은 돈다
const NAMED = 4; // 술 이름을 보여 줄 나라 수
const HOLD = 0.3, READ = 0.56, FAST = 3; // 처음에 지구가 밝아지는 동안(초) · 이름 하나를 읽을 틈(초) · 다음 나라로 도는 빠르기(초당 라디안)

export interface Home { iso: string; t: number; named: boolean }
export interface Tour {
  view: (t: number) => number; // 그 순간 카메라를 마주 보는 경도
  lat: number; // 고향들의 평균 위도
  lands: number[]; // 별마다 고향에 내려앉는 시각. 고향을 모르면 NaN
  homes: Home[]; // 나라가 켜지는 차례
}

// 점들을 지나는, 뒤로 가지 않는 매끄러운 곡선(단조 3차 보간). 양 끝에서는 멈춰 있다
function through(points: { t: number; p: number }[]) {
  const n = points.length, rise = points.slice(1).map((q, i) => (q.p - points[i].p) / (q.t - points[i].t));
  const slope = points.map((_, i) => (i === 0 || i === n - 1 || rise[i - 1] * rise[i] <= 0 ? 0 : (2 * rise[i - 1] * rise[i]) / (rise[i - 1] + rise[i])));
  return (t: number) => {
    if (t <= points[0].t) return points[0].p;
    if (t >= points[n - 1].t) return points[n - 1].p;
    let i = 0; while (t > points[i + 1].t) i++;
    const h = points[i + 1].t - points[i].t, u = (t - points[i].t) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * points[i].p + (u3 - 2 * u2 + u) * h * slope[i] + (3 * u2 - 2 * u3) * points[i + 1].p + (u3 - u2) * h * slope[i + 1];
  };
}

// 지구본이 도는 길. 시각은 첫 별이 내려앉은 때부터 센다 — stops: 이름을 보여 줄 나라(guides)를 지나는 때와 자리 · stay: 길을 다 도는 데 걸리는 시간
export function routeOf(stars: Star[]) {
  const here = stars.filter((s) => s.globe), lon = here.map((s) => lonOf(s.globe!)), from = lon[0] ?? 0;
  const ahead = (x: number, dir: number) => { const d = wrap((x - from) * dir); return d > TAU - FRONT ? 0 : d; }; // 도는 쪽으로 얼마나 앞에 있나
  // 고향이 빠짐없이 앞에 올수록, 적게 돌수록, 끝에서 별이 많이 보일수록 좋다. 별 한둘 때문에 멀리 더 돌지는 않는다
  let turn = LEAST, best = Infinity;
  for (let k = 0; k <= 2 * 72; k++) {
    const go = (k % 2 ? -1 : 1) * (LEAST + ((TAU - LEAST) * Math.floor(k / 2)) / 72);
    const share = (of: (x: number) => number) => lon.reduce((sum, x) => sum + of(x), 0) / (lon.length || 1);
    const cost = Math.abs(go) / TAU + 2.2 * share((x) => (ahead(x, Math.sign(go)) > Math.abs(go) + FRONT ? 1 : 0)) - 0.25 * share((x) => Math.max(0, Math.cos(gap(x, from + go))) ** 2);
    if (cost < best - 1e-9) { best = cost; turn = go; }
  }
  const dir = Math.sign(turn), far = Math.abs(turn);

  const [home, ...rest] = [...new Set(here.map((s) => s.iso!))].map((iso) => {
    const own = lon.filter((_, i) => here[i].iso === iso).map((x) => ahead(x, dir)).sort((a, b) => a - b);
    return { iso, n: own.length, at: own[Math.floor(own.length / 2)] }; // at: 길 위의 자리
  });
  const guides = rest.filter((c) => c.at <= far + FRONT).sort((a, b) => b.n - a.n).slice(0, NAMED - 1).sort((a, b) => a.at - b.at);
  // 이름마다 읽을 틈을 주고, 멀리 떨어진 나라로는 휙 지나가지 않게 더 천천히 간다. 나라는 반 박에 맞춰 켜진다
  const stops = [{ t: 0, p: 0 }];
  guides.forEach((c, i) => {
    const last = stops[i], p = Math.max(last.p, Math.min(far, c.at - LEAD));
    stops.push({ t: last.t + (Math.ceil(Math.max(READ, (i ? 0 : HOLD) + (p - last.p) / FAST) / (BEAT / 2) - 1e-6) * BEAT) / 2, p });
  });
  const last = stops[guides.length];
  return { from, dir, far, home, rest, guides, stops, stay: last.t + (far - last.p) / FAST };
}

export function makeTour(stars: Star[], time: Timeline): Tour {
  const here = stars.filter((s) => s.globe), { from, dir, far, home, rest, guides, stops } = routeOf(stars), start = time.globe;
  const path = through([...stops.map(({ t, p }) => ({ t: start + t, p })), { t: time.dive + 0.2, p: far }]); // 지평선으로 내려가면서 천천히 멈춘다
  const lit = new Map<string, number>(guides.map((c, i) => [c.iso, start + stops[i + 1].t]));
  // 돌기 전에도 돌고 난 뒤에도 멈춰 서지 않고 같은 쪽으로 아주 천천히 흐른다
  const view = (t: number) => from + dir * (path(t) + 0.06 * (t - start));

  // 이름을 보여 주지 않는 나라는 화면에 들어오는 대로 하나씩 켜진다
  const when = (p: number) => { let t = start; while (t < time.landed && path(t) < p) t += 0.02; return t; };
  const tight = Math.min(0.16, 2 / (rest.length || 1));
  let last = start;
  rest.filter((c) => !lit.has(c.iso)).sort((a, b) => a.at - b.at).forEach((c) => {
    last = Math.min(time.landed, Math.max(when(c.at - 1), Math.min(last + tight, when(c.at + 0.9))));
    lit.set(c.iso, last);
  });
  const named = new Set(guides.map((c) => c.iso));
  const homes: Home[] = [...lit].map(([iso, t]) => ({ iso, t, named: named.has(iso) })).sort((a, b) => a.t - b.t);
  if (home) { lit.set(home.iso, start); homes.unshift({ iso: home.iso, t: start, named: true }); }
  return {
    view, homes, lat: here.reduce((sum, s) => sum + latOf(s.globe!), 0) / (here.length || 1),
    // 같은 나라의 별은 0.4초에 나누어 내려앉는다
    lands: stars.map((s) => (s === here[0] ? start : s.globe ? Math.min(time.landed + 0.4, lit.get(s.iso!)! + (0.4 * wrap(lonOf(s.globe) * 97)) / TAU) : NaN)),
  };
}
