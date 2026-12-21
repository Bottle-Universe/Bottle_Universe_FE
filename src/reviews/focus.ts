// reviews/focus.ts — 간단 리뷰 화면의 순수 규칙. 화면(ReviewSheet)과 분리해 테스트한다.
import type { Cat } from '../data/bottles';
import { AXIS_INFO, FLAVOR_AXES, SCORE_MAX, SCORE_MIN } from './axes';
import { tr } from '../i18n';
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

// 슬라이더 막대에서 누르거나 끈 가로 위치 → 점수(0~10 정수). 폭을 모르면 null(평가하지 않음).
export function scoreAt(x: number, width: number): number | null {
  if (!(width > 0) || !isFinite(x)) return null;
  const v = Math.round((x / width) * (SCORE_MAX - SCORE_MIN) + SCORE_MIN);
  return Math.max(SCORE_MIN, Math.min(SCORE_MAX, v));
}

// '다음' 버튼이 넘어갈 향미 — 지금 항목 뒤에서부터 한 바퀴 돌며 아직 평가하지 않은 첫 항목. 없으면 null(완료).
export function nextUnrated(order: readonly FlavorAxis[], scores: FlavorScores, from: FlavorAxis): FlavorAxis | null {
  // 목록에 없으면 i = -1 이라 처음(0번)부터 본다
  const i = order.indexOf(from);
  for (let k = 1; k <= order.length; k++) {
    const ax = order[(i + k) % order.length];
    if (ax !== from && scores[ax] == null) return ax;
  }
  return null;
}

// 처음 연 상태에서 바뀐 게 있는지 — 닫기 전 확인을 띄울지 정한다. 본문은 앞뒤 공백을 무시한다.
export function isDraftDirty(
  initial: { scores: FlavorScores; body: string },
  current: { scores: FlavorScores; body: string },
): boolean {
  if (FLAVOR_AXES.some((ax) => (initial.scores[ax] ?? null) !== (current.scores[ax] ?? null))) return true;
  return initial.body.trim() !== current.body.trim();
}

// 점수에 따라 바뀌는 세기 표현 — 슬라이더를 움직이면 숫자 옆 말이 같이 바뀐다.
// 0·10은 AXIS_INFO 의 양 끝 표현(lo·hi)을 그대로 쓰고, 그 사이 세 구간(1–3·4–6·7–9)만 여기서 정한다.
type Mid = readonly [en: string, ko: string];
const MID: Record<FlavorAxis, readonly [Mid, Mid, Mid]> = {
  sweet: [['Off-dry', '살짝 달콤'], ['Sweet', '달콤'], ['Quite sweet', '꽤 달콤']],
  acidity: [['Gentle', '은은한 산미'], ['Fresh', '상큼'], ['Tart', '새콤']],
  umami: [['Subtle', '은은'], ['Savory', '감칠맛 있음'], ['Rich', '진함']],
  tannin: [['Soft', '부드러움'], ['Medium', '적당히 떫음'], ['Firm', '떫음']],
  body: [['Light', '가벼움'], ['Medium', '중간'], ['Full', '묵직']],
  carbonation: [['Light fizz', '약한 탄산'], ['Fizzy', '적당한 탄산'], ['Lively', '강한 탄산']],
  alcohol: [['Subtle', '은은'], ['Warming', '따뜻함'], ['Hot', '화끈']],
  finish: [['Brief', '짧은 편'], ['Medium', '중간'], ['Long', '긴 편']],
  fruity: [['Hint', '은은한 과일'], ['Fruity', '과일향'], ['Juicy', '진한 과일']],
  floral_herbal: [['Hint', '은은'], ['Present', '느껴짐'], ['Clear', '선명']],
  nutty_roasted: [['Hint', '은은'], ['Nutty', '고소함'], ['Toasty', '진한 고소함']],
  oak_vanilla: [['Hint of oak', '은은한 오크'], ['Oaky', '오크'], ['Rich oak', '진한 오크']],
  spicy: [['Hint', '은은'], ['Spiced', '스파이시'], ['Spicy', '맵싸함']],
  yeast_earthy: [['Hint', '은은'], ['Present', '느껴짐'], ['Clear', '선명']],
  peat_smoky: [['Wisp of smoke', '은은한 스모크'], ['Smoky', '스모키'], ['Peaty', '진한 피트']],
};

export function intensityWord(ax: FlavorAxis, v: number): string {
  const info = AXIS_INFO[ax];
  if (v <= SCORE_MIN) return info.lo;
  if (v >= SCORE_MAX) return info.hi;
  const [en, ko] = MID[ax][v <= 3 ? 0 : v <= 6 ? 1 : 2];
  return tr(en, ko);
}
