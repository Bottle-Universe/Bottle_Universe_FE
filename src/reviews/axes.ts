// reviews/axes.ts — 15개 향미 축 (백엔드 bottleuniverse/flavor/axes.py 와 순서·키 동일, main 0f06719 기준). 점수는 0~10 정수.
// 백엔드는 모르는 키가 섞인 점수를 422 로 거절한다(extra="forbid") — 키 이름을 임의로 바꾸지 말 것.
export const FLAVOR_AXES = [
  'sweet', 'acidity', 'umami', 'tannin', 'body', 'carbonation', 'alcohol', 'finish',
  'fruity', 'floral_herbal', 'nutty_roasted', 'oak_vanilla', 'spicy', 'yeast_earthy', 'peat_smoky',
] as const;

export type FlavorAxis = (typeof FLAVOR_AXES)[number];

// null = 평가하지 않음(정보 없음), 0 = 해당 특성을 느끼지 못함. 둘은 다른 의미다.
export type FlavorScores = Record<FlavorAxis, number | null>;

export const SCORE_MIN = 0;
export const SCORE_MAX = 10;

// 표시용 라벨 + 0점↔10점 앵커 (axes.py LABELS/ANCHORS 영어 표기)
export const AXIS_INFO: Record<FlavorAxis, { label: string; lo: string; hi: string }> = {
  sweet: { label: 'Sweetness', lo: 'Dry', hi: 'Very sweet' },
  acidity: { label: 'Acidity', lo: 'None', hi: 'Very tart' },
  umami: { label: 'Umami', lo: 'None', hi: 'Rich, savory' },
  tannin: { label: 'Tannin', lo: 'None', hi: 'Very grippy' },
  body: { label: 'Body', lo: 'Very light', hi: 'Very full' },
  carbonation: { label: 'Carbonation', lo: 'Still', hi: 'Very fizzy' },
  alcohol: { label: 'Alcohol heat', lo: 'None', hi: 'Strong burn' },
  finish: { label: 'Finish', lo: 'Short', hi: 'Very long' },
  fruity: { label: 'Fruity', lo: 'None', hi: 'Lush fruit' },
  floral_herbal: { label: 'Floral · Herbal', lo: 'None', hi: 'Pronounced' },
  nutty_roasted: { label: 'Nutty · Roast', lo: 'None', hi: 'Deep roast' },
  oak_vanilla: { label: 'Oak · Vanilla', lo: 'None', hi: 'Heavy oak' },
  spicy: { label: 'Spicy', lo: 'None', hi: 'Peppery' },
  yeast_earthy: { label: 'Yeast · Earth', lo: 'None', hi: 'Pronounced' },
  peat_smoky: { label: 'Peat · Smoke', lo: 'None', hi: 'Heavy peat' },
};

export const emptyScores = (): FlavorScores =>
  FLAVOR_AXES.reduce((m, ax) => { m[ax] = null; return m; }, {} as FlavorScores);

export const ratedCount = (s: Partial<FlavorScores> | null | undefined): number =>
  s ? FLAVOR_AXES.filter((ax) => typeof s[ax] === 'number').length : 0;

// 서버 응답 정규화 — 누락 축은 null, 범위 밖·비정수는 보정
export function normalizeScores(raw: Record<string, unknown> | null | undefined): FlavorScores {
  const out = emptyScores();
  if (!raw) return out;
  FLAVOR_AXES.forEach((ax) => {
    const v = raw[ax];
    if (typeof v === 'number' && isFinite(v)) out[ax] = Math.max(SCORE_MIN, Math.min(SCORE_MAX, Math.round(v)));
  });
  return out;
}
