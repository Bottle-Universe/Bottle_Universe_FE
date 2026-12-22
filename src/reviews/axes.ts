// reviews/axes.ts — 15개 향미 축 (백엔드 bottleuniverse/flavor/axes.py 와 순서·키 동일, main 0f06719 기준). 점수는 0~10 정수.
// 백엔드는 모르는 키가 섞인 점수를 422 로 거절한다(extra="forbid") — 키 이름을 임의로 바꾸지 말 것.
import { tr } from '../i18n';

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
// 현재 언어로 읽히도록 getter (영어 = axes.py 표기)
const axis = (label: string, labelKo: string, lo: string, loKo: string, hi: string, hiKo: string) => ({
  get label() { return tr(label, labelKo); }, get lo() { return tr(lo, loKo); }, get hi() { return tr(hi, hiKo); },
});
export const AXIS_INFO: Record<FlavorAxis, { readonly label: string; readonly lo: string; readonly hi: string }> = {
  sweet: axis('Sweetness', '단맛', 'Dry', '드라이', 'Very sweet', '아주 달콤'),
  acidity: axis('Acidity', '산미', 'None', '없음', 'Very tart', '아주 시큼'),
  umami: axis('Umami', '감칠맛', 'None', '없음', 'Rich, savory', '진하고 풍부'),
  tannin: axis('Tannin', '타닌', 'None', '없음', 'Very grippy', '아주 떫음'),
  body: axis('Body', '바디감', 'Very light', '아주 가벼움', 'Very full', '아주 묵직'),
  carbonation: axis('Carbonation', '탄산', 'Still', '없음', 'Very fizzy', '아주 강한 탄산'),
  alcohol: axis('Alcohol heat', '알코올감', 'None', '없음', 'Strong burn', '강하게 화끈'),
  finish: axis('Finish', '여운', 'Short', '짧음', 'Very long', '아주 긺'),
  fruity: axis('Fruity', '과일향', 'None', '없음', 'Lush fruit', '풍성한 과일'),
  floral_herbal: axis('Floral · Herbal', '꽃 · 허브', 'None', '없음', 'Pronounced', '뚜렷함'),
  nutty_roasted: axis('Nutty · Roast', '견과 · 로스팅', 'None', '없음', 'Deep roast', '진한 로스팅'),
  oak_vanilla: axis('Oak · Vanilla', '오크 · 바닐라', 'None', '없음', 'Heavy oak', '강한 오크'),
  spicy: axis('Spicy', '스파이시', 'None', '없음', 'Peppery', '후추처럼 강함'),
  yeast_earthy: axis('Yeast · Earth', '효모 · 흙', 'None', '없음', 'Pronounced', '뚜렷함'),
  peat_smoky: axis('Peat · Smoke', '피트 · 스모크', 'None', '없음', 'Heavy peat', '강한 피트'),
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
