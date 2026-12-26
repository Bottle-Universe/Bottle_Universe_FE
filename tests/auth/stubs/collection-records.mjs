// 테스트용 collection/records 스텁 — store.tsx 마운트 시 dogam/expo-asset 로드 회피
export const serverToDogam = (p) => ({ id: p.id, ...p.names, cat: 'whisky', cl: '', abv: p.abv ?? null, iso: '' });
// 상품 → 시음 기록. 답이 늦는 상황은 테스트가 record 를 바꿔 끼운다
export const server = { record: async () => null };
export const serverToRecord = (row) => server.record(row);
// 앱에 든 이름 데이터 흉내 — 테스트가 find 를 바꿔 끼운다
export const bundled = { find: async () => [] };
export const bundledNames = (recs) => bundled.find(recs);
export const detailToRecord = () => null;
