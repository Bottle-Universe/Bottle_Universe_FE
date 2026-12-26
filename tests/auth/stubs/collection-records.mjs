// 테스트용 collection/records 스텁 — store.tsx 마운트 시 dogam/expo-asset 로드 회피
export const serverToDogam = () => null;
export const serverToRecord = async () => null;
// 앱에 든 이름 데이터 흉내 — 테스트가 find 를 바꿔 끼운다
export const bundled = { find: async () => [] };
export const bundledNames = (recs) => bundled.find(recs);
