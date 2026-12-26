// expo 스텁 — 로컬 네이티브 모듈(modules/*)이 없는 환경. 쓰는 쪽은 null 이면 기능을 숨긴다.
// 테스트가 앱 코드를 읽기 전에 native 에 넣어 둔 모듈은 있는 것으로 본다.
export const native = {};
export const requireOptionalNativeModule = (name) => native[name] ?? null;
