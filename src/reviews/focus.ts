// reviews/focus.ts — 간단 리뷰 화면의 순수 규칙. 화면(ReviewSheet)과 분리해 테스트한다.
import type { Cat } from '../data/bottles';
import { FLAVOR_AXES, SCORE_MAX, SCORE_MIN } from './axes';
import type { FlavorAxis, FlavorScores } from './axes';

// 주종별로 먼저 보여 줄 6개. 15개를 한꺼번에 늘어놓으면 부담이 커서 나머지는 '더 보기'로 접는다.
// 앱이 정한 목록이지 집계 결과가 아니다 — 화면에서 "자주 느끼는" 같은 표현을 쓰지 않는다.
// 순서는 서버 축 순서(FLAVOR_AXES)를 따른다.
export const FOCUS_AXES: Record<Cat, readonly FlavorAxis[]> = {
  whisky: ['sweet', 'body', 'alcohol', 'finish', 'oak_vanilla', 'peat_smoky'],
  sake: ['sweet', 'acidity', 'umami', 'body', 'finish', 'fruity'],
  wine: ['sweet', 'acidity', 'tannin', 'body', 'finish', 'fruity'],
  beer: ['sweet', 'body', 'carbonation', 'finish', 'floral_herbal', 'nutty_roasted'],
};

// 주요 항목과 나머지로 나눈다. 주종을 모르면 나누지 않고 전부 주요 항목으로 본다.
export function splitAxes(cat: Cat | null | undefined): { primary: FlavorAxis[]; rest: FlavorAxis[] } {
  const focus = cat ? FOCUS_AXES[cat] : null;
  if (!focus) return { primary: [...FLAVOR_AXES], rest: [] };
  return {
    primary: FLAVOR_AXES.filter((ax) => focus.includes(ax)),
    rest: FLAVOR_AXES.filter((ax) => !focus.includes(ax)),
  };
}

// 나머지 항목 중 이미 점수가 있는 게 있으면 처음부터 펼친다 — 수정할 때 점수가 숨지 않도록.
export const restHasScore = (rest: readonly FlavorAxis[], scores: FlavorScores): boolean =>
  rest.some((ax) => typeof scores[ax] === 'number');

// 평가 전 점선 막대에서 누른 가로 위치 → 첫 점수(0~10 정수). 폭을 모르면 null(평가하지 않음).
export function scoreAt(x: number, width: number): number | null {
  if (!(width > 0) || !isFinite(x)) return null;
  const v = Math.round((x / width) * (SCORE_MAX - SCORE_MIN) + SCORE_MIN);
  return Math.max(SCORE_MIN, Math.min(SCORE_MAX, v));
}

// 처음 연 상태에서 바뀐 게 있는지 — 닫기 전 확인을 띄울지 정한다. 본문은 앞뒤 공백을 무시한다.
export function isDraftDirty(
  initial: { scores: FlavorScores; body: string },
  current: { scores: FlavorScores; body: string },
): boolean {
  if (FLAVOR_AXES.some((ax) => (initial.scores[ax] ?? null) !== (current.scores[ax] ?? null))) return true;
  return initial.body.trim() !== current.body.trim();
}
