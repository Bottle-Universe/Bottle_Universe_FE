// 내 우주 영상의 시간표 — 기록으로 말할 수 있는 장면만 골라, 끊기지 않는 한 편으로 잇는다: 로고 → 날짜별로 만난 술 → 내 별자리 → 별들의 고향 → 몇 종 → 주인공들 → 내 취향 → 카드 한 장 → 로고.
// 이웃한 장면은 한 박쯤 겹친다. 그동안 바탕은 두 장면의 빛을 더해 칠하고, 앞 장면의 것이 다음 장면의 것으로 바뀌며 움직인다(scenes.ts). 서비스 이름표는 큰 로고에서 내려와 내내 맨 아래에 있다가, 끝에 다시 올라온다.
import { tr } from '../i18n';
import { tripOf } from './earth';
import type { Face, Picture } from './engine';
import { pen } from './marks';
import { makeNight } from './night';
import { blend, LOOKS } from './palette';
import type { Look } from './palette';
import { MAKERS } from './scenes';
import type { Room, Scene, SceneId, Story } from './scenes';
import { homesOf } from './stars';
import { mix, seg, smooth } from './time';

export interface Shown extends Scene { id: SceneId; at: number } // at: 영상에서 이 장면이 시작하는 때(초)
export interface Film {
  long: number; scenes: Shown[]; // long: 영상의 길이(초)
  frame: (t: number) => Picture;
  chart: (t: number) => Uint8Array | null; // 지구의 지도. 바뀐 때만
  face: Face; // 카드의 앞면
}

// 기록으로 말할 수 있는 이야기만 고른다
export function scenesOf({ stars, heroes, palate }: Pick<Story, 'stars' | 'heroes' | 'palate'>): SceneId[] {
  const n = stars.length, has: Record<SceneId, boolean> = { intro: n > 0, days: n > 0, sky: n > 1, homes: homesOf(stars).length > 0, count: n > 1, heroes: n > 2 && heroes.length > 0, taste: !!palate, card: n > 0, outro: n > 0 };
  return (Object.keys(has) as SceneId[]).filter((id) => has[id]);
}
// 장면의 이름 — 저장하고 공유하는 이미지의 이름이 된다. 로고만 나오는 장면은 이미지로 남기지 않는다
export const nameOf = (id: SceneId): string => ({
  intro: '', outro: '', days: tr('Drinks by date', '날짜별로 만난 술'), sky: tr('My constellation', '내 별자리'), homes: tr('Where my stars come from', '별들의 고향'), count: tr('Drinks I have met', '지금까지 만난 술'),
  heroes: tr('Starring in my universe', '내 우주의 주인공들'), taste: tr('My taste', '내 취향'), card: tr('My universe card', '내 우주 카드'),
})[id];

const FOOT = 0.9; // 이름표 둘레를 어둡게 하는 정도. 로고가 커져 올라가면 걷힌다
const between = (a: Look, b: Look, k: number): Look => (k <= 0 ? a : k >= 1 ? b : { ink: blend(a.ink, b.ink, k), colors: a.colors.map((c, i) => blend(c, b.colors[i], k)), stops: a.stops.map((v, i) => mix(v, b.stops[i], k)) });

export function filmOf(story: Story): Film {
  const p = pen(story.measure), ids = scenesOf(story), room = { story, p, night: ids.includes('sky') ? makeNight(story.stars, p) : null, trip: ids.includes('homes') ? tripOf(story.stars) : null };
  let at = 0; const scenes = ids.map((id, i): Shown => { const made = MAKERS[id]({ ...room, prev: ids[i - 1] ?? null, next: ids[i + 1] ?? null } satisfies Room, LOOKS[id].ink), here = at; at += made.long; return { id, at: here, ...made }; });
  scenes.forEach((s, i) => { s.late = Math.max(s.late ?? 0, scenes[i + 1]?.open[1] ?? 0); }); // 다음 장면의 빛으로 다 바뀔 때까지 남는다. 먼저 사라지면 색이 튄다
  const on = (s: Shown, t: number) => t >= s.at + Math.min(s.open[0], -0.1) && t < s.at + s.long + s.late!, taken = (s: Shown, t: number) => (s === scenes[0] ? 1 : smooth(seg(t - s.at, ...s.open))); // taken: 앞 장면의 바탕을 대신한 정도
  return {
    long: at, scenes, face: scenes.find((s) => s.face)!.face!,
    chart: (t) => { const s = scenes.find((x) => x.chart); return s && on(s, t) ? s.chart!(t - s.at) : null; },
    frame: (t) => {
      const now = scenes.filter((s) => on(s, t)), parts = now.map((s, i) => now.slice(i + 1).reduce((left, x) => left * (1 - taken(x, t)), taken(s, t))), look = now.reduce((from: Look | null, s) => (from ? between(from, LOOKS[s.id], taken(s, t)) : LOOKS[s.id]), null)!;
      const big = Math.max(...now.map((s) => s.brand?.(t - s.at) ?? 0));
      return { look, foot: FOOT * (1 - seg(big, 0, 0.4)), grounds: now.flatMap((s, i) => (parts[i] > 0.002 ? [{ ...s.ground(t - s.at), part: parts[i] }] : [])), marks: [...now.flatMap((s) => s.marks(t - s.at)), ...p.label(look.ink, big)] };
    },
  };
}
