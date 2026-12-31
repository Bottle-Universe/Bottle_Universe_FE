// 테스트용 data/atlas 스텁 — dogam 에셋 로드를 피하고 스토어 테스트에 필요한 최소 인터페이스만 제공
export const LOCAL_ROWS = 300;
export function clearAtlasListCache() {}
export async function refreshAtlas() {
  return { source: 'local', total: 0, countryCount: 0, countries: {} };
}
export function atlasIndex() {
  return { source: 'local', total: 0, countryCount: 0, countries: {} };
}
export function atlasTotal() { return 0; }
export function cachedCountryList() { return null; }
// 나라의 바틀 목록 — 테스트가 채운다. wait 를 넣으면 서버의 답이 그만큼 늦고, wanted 는 앱 데이터에서 계속 찾을지 묻는 함수
export const lists = { rows: [], wait: null, wanted: null };
export async function loadCountryList() { await lists.wait; return { source: 'local', rows: lists.rows, cursor: null, total: 0 }; }
export async function previewCountryList(_iso, _cat, _q, wanted) { lists.wanted = wanted; return { source: 'local', rows: [], cursor: null, total: 0 }; }
