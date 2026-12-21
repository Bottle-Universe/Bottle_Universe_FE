// 소셜 로그인 버튼 3종(Apple·카카오·Google) 공통 규격:
// - 버튼 높이 44pt는 권장 높이·터치 영역 기준이다(Apple HIG 커스텀 버튼 최소 높이 안내는 30pt).
// - 로고 크기 19pt는 프로젝트 사양이다(Apple HIG의 약 43% 안내는 커스텀 버튼 제목 크기와 높이의 비율이며 로고 규정이 아님).
// - 라벨 크기 16pt(44pt 대비 약 36.36%)는 Apple HIG 커스텀 버튼 제목 권장 비율(약 43%, 19pt)에서
//   의도적으로 벗어난 사용자 확정 결정이다.
//   근거: https://developer.apple.com/design/human-interface-guidelines/sign-in-with-apple
export const SOCIAL_BUTTON_METRICS = {
  height: 44,
  borderRadius: 22,
  fontSize: 16,
  logoSize: 19,
  gap: 8,
} as const;
