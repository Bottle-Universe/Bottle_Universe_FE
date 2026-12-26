// 별의 바다(로그인 영상·온보딩 배경)를 화면에 놓는 자리.
// 두 화면이 같은 자리에 그려야 빛줄기만 잦아들고 바다와 사람은 그대로인 것처럼 이어진다.
export const SEA = { width: 1080, height: 2340, horizon: 1345, person: 1372 } as const;

export interface SeaFrame {
  top: number; // 그림의 위쪽 끝(화면보다 길면 음수)
  height: number;
  scale: number; // 그림 1px 이 화면에서 차지하는 크기
  left: number; // 가운데 맞춤 때문에 왼쪽으로 잘려 나간 만큼(음수)
  horizon: number; // 화면에서 수평선의 세로 위치
}

export function seaFrame(width: number, height: number, headerTop: number, bottom: number): SeaFrame {
  const full = Math.max(height, (width * SEA.height) / SEA.width);
  // 짧은 화면에서는 위아래를 잘라 인물을 부제 아래와 로그인 버튼 위 사이에 둔다.
  const titleBottom = Math.max(headerTop + 24, height * 0.205) + 104;
  const buttonTop = height - bottom - 14 - 178;
  const top = Math.min(0, Math.max(height - full, (titleBottom + buttonTop) / 2 - (full * SEA.person) / SEA.height));
  const scale = full / SEA.height;
  return { top, height: full, scale, left: (width - SEA.width * scale) / 2, horizon: top + SEA.horizon * scale };
}
