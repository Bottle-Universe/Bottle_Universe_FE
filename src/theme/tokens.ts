// 별빛과 유리 표면. 강조색은 기록과 주종을 구분할 때 사용한다.
export const C = {
  bg: '#090a0f',
  night: '#06070b',
  text: '#ffffff',
  accent: '#fbf8f4',
  accent2: '#f1b194',
  card: 'rgba(242,239,255,0.085)',
  solid: '#1a1b20', // card 를 밤하늘 위에 놓은 색 그대로. 뒤의 별이 글자나 그래프에 비치면 안 되는 상자에 쓴다
  sheet: 'rgba(25,25,33,0.96)',
  elevated: 'rgba(243,242,255,0.115)',
  accent100: 'rgba(255,239,216,0.15)',
  accent700: '#ffe3c4',
  accent800: '#fff1e1',
  accent2_100: '#452d35',
  accent2_700: '#ffc5b0',
  accent2_800: '#ffdbd0',
  neutral200: 'rgba(245,243,255,0.095)',
  neutral300: 'rgba(245,243,255,0.19)',
  neutral400: '#acabb5',
  neutral600: '#9898a6',
  muted: '#c7c6ce',
  gold: '#ffc98e',
  goldSoft: 'rgba(255,201,142,0.3)',
  goldTint: 'rgba(255,214,170,0.13)',
  goldSolid: '#3a3028', // 옅은 금색을 밤하늘 위에 놓은 색 그대로 — 버튼 안에 뒤의 별이 점처럼 비치지 않게
  green: '#83dfbd',
  sea: '#101b31',
  land: '#253149',
  border: '#8594ad',
  unkInk: '#cad5e5',
  labelInk: '#201e1d', // 스캔 화면 예시 병의 밝은 라벨에 적힌 글씨
  mat: 'rgba(65,45,5,0.2)', // 흰 종이에 놓은 술 사진을 통째로 덮는 옅은 색 — 흰 바탕이 차분한 종이색(#d9d5cd)이 된다
} as const;

// 카테고리 색 — 다크 위 브라이트 (칩·점·통계 공용)
export const CAT_INK = { sake: '#86d5e8', wine: '#e58aa8', beer: '#e9d987', whisky: '#f2c078' } as const;
export const GINK = CAT_INK;
// 네온 (우주/다크 별)
export const NEON = CAT_INK;

export const radius = 22;

// 잉크(밝은 글자) / 페이퍼(어두운 면) 알파 헬퍼
export const ink = (pct: number) => `rgba(248,247,255,${(pct / 100).toFixed(2)})`;
export const paper = (pct: number) => `rgba(15,15,22,${(pct / 100).toFixed(2)})`;

// Space Grotesk — 우주 무드의 기하학적 산세리프. 이탤릭 미지원 → regular로 대체.
export const font = {
  regular: 'SpaceGrotesk_400Regular',
  medium: 'SpaceGrotesk_500Medium',
  semibold: 'SpaceGrotesk_700Bold',
  italic: 'SpaceGrotesk_400Regular',
} as const;

// 인트로·로그인의 부제 — 한글 명조(나눔명조 서브셋, scripts/subset-serif-kr.py)
export const brand = { serif: 'BUSerifKR' } as const;

// 타입 스케일 — 크기·자간·행간의 단일 기준 (Space Grotesk 최적화)
// title: 화면 제목 / sub: 제목 아래 보조 / body: 본문 / caption: 메타·힌트 / overline: 상단 라벨
export const type = {
  overline: { fontSize: 10, letterSpacing: 2.6, lineHeight: 16 },
  title: { fontSize: 31, letterSpacing: -0.9, lineHeight: 40 },
  sub: { fontSize: 14, letterSpacing: 0, lineHeight: 21 },
  body: { fontSize: 16, letterSpacing: 0, lineHeight: 24 },
  caption: { fontSize: 12, letterSpacing: 0.1, lineHeight: 18 },
} as const;

export const shadow = {
  sm: { shadowColor: '#000000', shadowOpacity: 0.3, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  md: { shadowColor: '#000000', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 5 },
  lg: { shadowColor: '#000000', shadowOpacity: 0.45, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 10 },
} as const;
