// Indigo Night 디자인 시스템 토큰 — 우주(코스모스) 통일 테마.
// 배경은 인디고 밤, 텍스트는 스타라이트, 액센트는 페리윙클 단 하나.
// ink() = 밝은 글자 잉크(스타라이트), paper() = 어두운 배경 면(밤하늘) — 다크 테마 기준으로 역전됨.
export const C = {
  bg: '#101322', // 화면 배경 — 인디고 밤
  text: '#eef0fa', // 본문 — 스타라이트
  accent: '#8b9dff', // 페리윙클 (유일한 주 액센트)
  accent2: '#e57fae', // 로즈 (보조 · 일일과제/와인)
  night: '#0b0e1a', // 우주(3D) 배경 — 화면보다 한 단계 깊게

  card: '#171b30', // 카드/입력 표면
  sheet: '#151931', // 바텀시트/팝업 표면

  accent100: '#252c52', // 페리윙클 틴트 배경 (다크)
  accent700: '#a7b4ff', // 링크/강조 텍스트 (밝음)
  accent800: '#c3ccff', // 틴트 위 텍스트 (더 밝음)
  accent2_100: '#3a2337', // 로즈 틴트 배경
  accent2_700: '#f0a8c8',
  accent2_800: '#f7c5da',

  neutral200: '#262b45', // 헤어라인/보더
  neutral300: '#2e3452', // 입력 보더
  neutral400: '#565c78', // 플레이스홀더
  neutral600: '#8a90ad', // 보조 아이콘

  green: '#4ec98c', // 시음 진행 (다크 위 브라이트)
  sea: '#d6e4ea', // 지구본 지도(라이트 맵 유지)
  land: '#efedeb',
  border: '#9db8c2',
  unkInk: '#201e1d', // 지도 위 미시음 ??? 핀 (라이트 맵 기준)
} as const;

// 카테고리 색 — 다크 위 브라이트 (칩·점·통계 공용)
export const CAT_INK = { sake: '#7dd8e8', wine: '#e57fae', beer: '#f0c96a', whisky: '#eef0fa' } as const;
// 지구본 핀 잉크 — 라이트 맵 위라 진한 잉크 유지 (위스키 앰버, 검정은 ??? 예약)
export const GINK = { sake: '#0088b0', wine: '#d6006c', beer: '#a87f00', whisky: '#8a4517' } as const;
// 네온 (우주/다크 별)
export const NEON = { sake: '#7dd8e8', wine: '#e57fae', beer: '#f0c96a', whisky: '#eef0fa' } as const;

export const radius = 10; // 인디고 시스템 — 부드러운 라운드

// 잉크(밝은 글자) / 페이퍼(어두운 면) 알파 헬퍼
export const ink = (pct: number) => `rgba(238,240,250,${(pct / 100).toFixed(2)})`;
export const paper = (pct: number) => `rgba(16,19,34,${(pct / 100).toFixed(2)})`;

// Space Grotesk — 우주 무드의 기하학적 산세리프. 이탤릭 미지원 → regular로 대체.
export const font = {
  regular: 'SpaceGrotesk_400Regular',
  medium: 'SpaceGrotesk_500Medium',
  semibold: 'SpaceGrotesk_700Bold',
  italic: 'SpaceGrotesk_400Regular',
} as const;

// 타입 스케일 — 크기·자간·행간의 단일 기준 (Space Grotesk 최적화)
// title: 화면 제목 / sub: 제목 아래 보조 / body: 본문 / caption: 메타·힌트 / overline: 상단 라벨
export const type = {
  overline: { fontSize: 10, letterSpacing: 2.2, lineHeight: 14 },
  title: { fontSize: 24, letterSpacing: -0.4, lineHeight: 29 },
  sub: { fontSize: 11.5, letterSpacing: 0, lineHeight: 16 },
  body: { fontSize: 13, letterSpacing: 0, lineHeight: 20 },
  caption: { fontSize: 10.5, letterSpacing: 0.1, lineHeight: 15 },
} as const;

export const shadow = {
  sm: { shadowColor: '#000000', shadowOpacity: 0.3, shadowRadius: 3, shadowOffset: { width: 0, height: 1 }, elevation: 2 },
  md: { shadowColor: '#000000', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 5 },
  lg: { shadowColor: '#000000', shadowOpacity: 0.45, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: 10 },
} as const;
