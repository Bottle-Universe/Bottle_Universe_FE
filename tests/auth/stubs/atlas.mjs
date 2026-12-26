// 테스트용 data/atlas 스텁 — dogam 에셋 로드를 피하고 스토어 테스트에 필요한 최소 인터페이스만 제공
export function clearAtlasListCache() {}
export async function refreshAtlas() {
  return { source: 'local', total: 0, countryCount: 0, countries: {} };
}
export function atlasIndex() {
  return { source: 'local', total: 0, countryCount: 0, countries: {} };
}
export function atlasTotal() { return 0; }
export function cachedCountryList() { return null; }
export const lists = { rows: [] }; // 나라의 바틀 목록 — 테스트가 채운다
export async function loadCountryList() { return { source: 'local', rows: lists.rows, cursor: null, total: 0 }; }
export async function previewCountryList() { return { source: 'local', rows: [], cursor: null, total: 0 }; }
