// 리뷰 한 줄에 적는 말 — 매긴 향미와 쓴 날. 상세의 모두의 리뷰와 프로필 탭의 내 리뷰가 함께 쓴다.
import { locale } from '../i18n';
import type { Review } from './api';
import { AXIS_INFO, FLAVOR_AXES } from './axes';

// 점수가 높은 축 순으로 최대 n개 — "Sweetness 7, Oak · Vanilla 6"
export function topNotes(r: Review, n = 4): string {
  return FLAVOR_AXES.filter((a) => r.scores[a] != null)
    .sort((a, b) => (r.scores[b] as number) - (r.scores[a] as number))
    .slice(0, n)
    .map((a) => `${AXIS_INFO[a].label} ${r.scores[a]}`)
    .join(', '); // 향미 이름에 가운뎃점이 들어 있어(피트 · 스모크) 쉼표로 나눈다
}

export const shortDate = (t: number | null | undefined) =>
  t ? new Date(t).toLocaleDateString(locale(), { year: 'numeric', month: 'short', day: 'numeric' }) : '';
