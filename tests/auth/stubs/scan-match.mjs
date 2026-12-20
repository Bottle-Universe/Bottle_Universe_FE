// 테스트용 scan/match 스텁 — recognizer.ts 가 countryToIso 만 호출하므로 expo-asset/JSON 의존 없이 대체한다.
const MAP = {
  scotland: '826',
  uk: '826',
  japan: '392',
  korea: '410',
  usa: '840',
  france: '250',
  germany: '276',
};

export function countryToIso(name) {
  if (!name) return null;
  return MAP[String(name).trim().toLowerCase()] ?? null;
}
