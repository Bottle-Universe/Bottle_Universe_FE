// 확대·축소 범위와 거리에 따른 안개·배경 — 카메라 거리(r)만으로 정해지는 순수 계산.
export type SkyMode = 'space' | 'globe';

export const START_R: Record<SkyMode, number> = { space: 13.2, globe: 11.7 };
// 별자리 24 — 세로 화면(폭/높이 0.46)에서도 좌우 끝(±4.4)의 별까지 들어오는 거리
const RANGE: Record<SkyMode, [number, number]> = { space: [4.8, 24], globe: [3.2, 18] };

export function clampZoom(mode: SkyMode, r: number): number {
  const [min, max] = RANGE[mode];
  return Math.min(max, Math.max(min, r));
}

// 별자리는 기본 거리보다 멀어진 만큼 안개도 뒤로 물려, 축소해도 별이 흐려지지 않게 한다.
export function fogRange(mode: SkyMode, r: number): { near: number; far: number } {
  const back = mode === 'space' ? Math.max(0, r - START_R.space) : 0;
  return { near: 11 + back, far: 32 + back };
}

// 배경 별·성운은 중심에서 18~31 거리에 있다. 카메라가 그 안으로 들어가 구름이 화면을 덮지 않게
// 18보다 멀어지면 배경도 같은 비율로 밀어낸다.
export const backdropScale = (r: number): number => Math.max(1, r / 18);
