// 소셜 로그인 버튼 3종(Apple·카카오·Google) 공통 규격:
// - 버튼 최소 높이 44pt 및 로고 크기 19pt(43.18%)는 Apple HIG 권장 비율(≈43%)을 유지한다.
// - 라벨 크기는 Apple HIG 권장 비율(43%, 19pt)보다 작은 16pt(36.36%)로,
//   전후 시안 검토 후 사용자 요청에 따라 시각적 균형을 위해 축소한 의도적 결정이다.
export const SOCIAL_BUTTON_METRICS = {
  height: 44,
  borderRadius: 22,
  fontSize: 16,
  logoSize: 19,
  gap: 8,
} as const;
