// 기능 켜고 끄기
// 1) 이메일 로그인·가입 — 지금은 Google·카카오·Apple 소셜 로그인만 연다.
//    이메일 로그인·가입 화면과 로직은 그대로 두었으니, 다시 열 때는 이 값만 true 로 바꾸면 된다.
export const EMAIL_AUTH_ENABLED = false;

// 2) 다른 사용자 공개 리뷰 목록(GET /v1/products/{id}/reviews) — 1.0 App Store 심사에서
//    가이드라인 1.2(UGC 신고·차단) 적용을 피하기 위해 타인이 작성한 리뷰·닉네임을 숨긴다.
//    내 리뷰 작성·수정·삭제와 프로필 탭의 내 리뷰는 이 플래그와 무관하게 유지하며,
//    신고·차단 기능을 넣은 다음 버전에서 true 로 되돌리면 전체 리뷰 목록이 다시 열린다.
export const PUBLIC_REVIEWS_ENABLED = false;

// 3) 상품 설명(description)·출처(source) 자유 텍스트 — 외부 고객 리뷰 원문(Master of Malt,
//    BeerAdvocate 등)이 섞여 있을 수 있어 1.0 에서는 서버 응답·번들 도감·기기에 저장된 시음 기록의
//    설명을 앱 어디에서도 렌더링하지 않는다. 이름·생산자·지역·도수·향미 축 같은 구조화 필드는 유지한다.
export const PRODUCT_DESCRIPTION_ENABLED = false;

// 4) 설정의 데모·관리 도구(인사이트 콘솔·데모 시음 기록) — 발표 때 쓰려고 만든 것이라 스토어에 올리는 앱에서는 숨긴다.
//    데모 시음 기록은 누른 사람의 계정에 술 수십 병을 실제로 등록한다.
//    발표할 때 다시 쓰려면 이 값만 true 로 바꾸면 된다.
export const DEMO_TOOLS_ENABLED = false;
