// 기능 켜고 끄기
// 1) 이메일 로그인·가입 — 지금은 Google·카카오·Apple 소셜 로그인만 연다.
//    이메일 로그인·가입 화면과 로직은 그대로 두었으니, 다시 열 때는 이 값만 true 로 바꾸면 된다.
export const EMAIL_AUTH_ENABLED = false;

// 2) 다른 사용자 공개 리뷰 목록(GET /v1/products/{id}/reviews) — 1.0 App Store 심사에서
//    가이드라인 1.2(UGC 신고·차단) 적용을 피하기 위해 타인이 작성한 리뷰·닉네임을 숨긴다.
//    내 리뷰 작성·수정·삭제와 MyReviewsScreen 은 이 플래그와 무관하게 유지하며,
//    신고·차단 기능을 넣은 다음 버전에서 true 로 되돌리면 전체 리뷰 목록이 다시 열린다.
export const PUBLIC_REVIEWS_ENABLED = false;
