// 테스트용 data/dogam 스텁(collection/records.ts·data/atlas.ts) — 일본과 한국에 이름이 붙어 있고, 불러온 나라를 기록한다.
// 한국은 파일을 읽지 못하는 나라다(진짜 loadCountry 도 이때 빈 배열을 돌려준다)
export const loaded = [];
export const dogamIndex = { meta: {}, countries: { 392: { ko: '일본', total: 2, cats: {}, named: 1 }, 410: { ko: '한국', total: 1, cats: {}, named: 1 }, 826: { ko: '영국', total: 1, cats: {} } } };
const DATA = {
  392: [
    { id: 'sake_0474', n: '獺祭', nk: '닷사이', ne: 'Dassai', cat: 'sake', rg: '야마구치현' },
    { id: 'sake_0232', n: '久保田', nk: '쿠보타', ne: 'Kubota', na: ['구보타'], cat: 'sake', rg: '니가타현' },
    { id: 'sake_9999', n: '未訳', cat: 'sake', rg: '야마구치현' },
    { id: 'beer_1', n: 'アサヒ', nk: '아사히', ne: 'Asahi', cat: 'beer' },
  ],
  826: [{ id: 'whisky_1', n: 'Ardbeg 10' }],
};
export const loadCountry = async (iso) => { loaded.push(iso); return DATA[iso] ?? []; };
export const regionEn = (rg) => ({ 야마구치현: 'Yamaguchi', 니가타현: 'Niigata' })[rg] ?? null;
