// 레퍼런스 인라인 SVG path 이식 — Phosphor duotone 스타일, viewBox 0 0 256 256
import React from 'react';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';

interface IconProps { size?: number; color: string }

export function ScanTabIcon({ size = 22, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" fill="none">
      <Path d="M88 40H64a24 24 0 0 0-24 24v24M168 40h24a24 24 0 0 1 24 24v24M88 216H64a24 24 0 0 1-24-24v-24M168 216h24a24 24 0 0 0 24-24v-24" stroke={color} strokeWidth={16} strokeLinecap="round" />
      <Circle cx={128} cy={128} r={40} fill={color} opacity={0.3} />
      <Circle cx={128} cy={128} r={40} stroke={color} strokeWidth={14} />
    </Svg>
  );
}

export function UniverseTabIcon({ size = 22, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" fill="none">
      <Circle cx={128} cy={128} r={60} fill={color} opacity={0.28} />
      <Circle cx={128} cy={128} r={60} stroke={color} strokeWidth={14} />
      <Ellipse cx={128} cy={128} rx={112} ry={36} transform="rotate(-18 128 128)" stroke={color} strokeWidth={12} />
      <Circle cx={214} cy={66} r={10} fill={color} />
    </Svg>
  );
}

// 탐색 — 나침반. 우주 화면 오른쪽 위의 돋보기(내 별 검색)와 구별되게 한다
export function FindTabIcon({ size = 22, color }: IconProps) {
  const needle = 'M172 84L146 146L84 172L110 110Z';
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" fill="none">
      <Circle cx={128} cy={128} r={92} stroke={color} strokeWidth={14} />
      <Path d={needle} fill={color} opacity={0.3} />
      <Path d={needle} stroke={color} strokeWidth={13} strokeLinejoin="round" />
    </Svg>
  );
}

export function AcctTabIcon({ size = 22, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" fill="none">
      <Circle cx={128} cy={98} r={42} fill={color} opacity={0.3} />
      <Circle cx={128} cy={98} r={42} stroke={color} strokeWidth={14} />
      <Path d="M54 208c15-37 42-56 74-56s59 19 74 56" stroke={color} strokeWidth={14} strokeLinecap="round" />
    </Svg>
  );
}

export function SearchIcon({ size = 16, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" fill="none">
      <Circle cx={112} cy={112} r={72} stroke={color} strokeWidth={18} />
      <Path d="M164 164l54 54" stroke={color} strokeWidth={18} strokeLinecap="round" />
    </Svg>
  );
}

export function FilterIcon({ size = 16, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" fill="none">
      <Path d="M40 68h176M76 128h104M108 188h40" stroke={color} strokeWidth={18} strokeLinecap="round" />
    </Svg>
  );
}

// 정렬 — 오르내리는 두 화살표
export function SortIcon({ size = 16, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" fill="none">
      <Path d="M88 208V48M48 88l40-40 40 40M168 48v160M208 168l-40 40-40-40" stroke={color} strokeWidth={16} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// 지난 기록 — 거꾸로 도는 시계
export function HistoryIcon({ size = 16, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" fill="none">
      <Path d="M48 128a80 80 0 1 0 24-57M48 56v36h36M128 84v46l32 20" stroke={color} strokeWidth={17} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// 공유 — 상자에서 위로 나가는 화살표
export function ShareIcon({ size = 16, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" fill="none">
      <Path d="M128 148V34M88 74l40-40 40 40M86 106H68a16 16 0 0 0-16 16v84a16 16 0 0 0 16 16h120a16 16 0 0 0 16-16v-84a16 16 0 0 0-16-16h-18" stroke={color} strokeWidth={18} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// 저장 — 받침으로 내려오는 화살표
export function SaveIcon({ size = 16, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" fill="none">
      <Path d="M128 40v112M88 114l40 40 40-40M52 176v24a16 16 0 0 0 16 16h120a16 16 0 0 0 16-16v-24" stroke={color} strokeWidth={18} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// 우주 화면 전환 — 지구본
export function GlobeFabIcon({ size = 21, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" fill="none">
      <Circle cx={128} cy={128} r={88} stroke={color} strokeWidth={13} />
      <Ellipse cx={128} cy={128} rx={38} ry={88} stroke={color} strokeWidth={11} />
      <Path d="M44 100h168M44 156h168" stroke={color} strokeWidth={11} />
    </Svg>
  );
}

// 우주 화면 전환 — 별자리
export function StarFabIcon({ size = 21, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" fill="none">
      <Path d="M128 34l20 58 60 20-60 20-20 58-20-58-60-20 60-20z" fill={color} />
      <Circle cx={206} cy={52} r={11} fill={color} />
      <Circle cx={56} cy={204} r={9} fill={color} />
    </Svg>
  );
}

export function CheckIcon({ size = 14, color = '#0088b0' }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" fill="none">
      <Path d="M216 72 104 184l-56-56" stroke={color} strokeWidth={26} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// 좋아요 — on 이면 속을 채운다
export function HeartIcon({ size = 16, color, on }: IconProps & { on?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" fill="none">
      <Path d="M128 218C62 176 28 140 28 98A52 52 0 0 1 128 78A52 52 0 0 1 228 98C228 140 194 176 128 218Z" fill={on ? color : 'none'} stroke={color} strokeWidth={18} strokeLinejoin="round" />
    </Svg>
  );
}

// 관심 — 아직 마시지 않은 술에 누르는 ☆
export function StarIcon({ size = 16, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" fill="none">
      <Path d="M128 26l31 66 71 8-53 49 15 71-64-36-64 36 15-71-53-49 71-8z" stroke={color} strokeWidth={18} strokeLinejoin="round" />
    </Svg>
  );
}

// 리뷰 쓰기
export function PenIcon({ size = 16, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" fill="none">
      <Path d="M44 212l10-46L170 50a18 18 0 0 1 26 0l10 10a18 18 0 0 1 0 26L90 202zM148 72l36 36" stroke={color} strokeWidth={18} strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  );
}

// 배지
export function MedalIcon({ size = 16, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" fill="none">
      <Path d="M128 28a68 68 0 1 1 0 136 68 68 0 1 1 0-136zM88 151l-16 77 56-29 56 29-16-77" stroke={color} strokeWidth={18} strokeLinejoin="round" strokeLinecap="round" />
    </Svg>
  );
}

export function BadgeStarIcon({ size = 10, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" fill="none">
      <Path d="M128 20l27 64 69 6-52 46 15 68-59-36-59 36 15-68-52-46 69-6z" fill={color} />
    </Svg>
  );
}

// 배지와 목록 줄의 아이콘 — f: 면(30% 불투명), s: 획
export const QIC: Record<string, { f: string; s: string }> = {
  scan: { f: 'M128 96a32 32 0 1 1 0 64 32 32 0 1 1 0-64z', s: 'M80 44H60a16 16 0 0 0-16 16v20M176 44h20a16 16 0 0 1 16 16v20M80 212H60a16 16 0 0 1-16-16v-20M176 212h20a16 16 0 0 0 16-16v-20M128 96a32 32 0 1 1 0 64 32 32 0 1 1 0-64z' },
  flask: { f: 'M92 164h72l20 42a6 6 0 0 1-5 6H77a6 6 0 0 1-5-6z', s: 'M100 40h56M112 40v52l-48 100a14 14 0 0 0 13 20h102a14 14 0 0 0 13-20L144 92V40' },
  wine: { f: 'M82 54h92c-2 26-10 44-22 56H104C92 98 84 80 82 54z', s: 'M76 40h104c0 60-20 88-44 96v56h28v20H92v-20h28v-56c-24-8-44-36-44-96z' },
  news: { f: 'M40 64h140v128H56a16 16 0 0 1-16-16z', s: 'M40 64h140v128H56a16 16 0 0 1-16-16zM180 100h20a16 16 0 0 1 16 16v60a16 16 0 0 1-16 16M64 100h64M64 128h64M64 156h44' },
  globe: { f: 'M128 44a84 84 0 1 1 0 168 84 84 0 1 1 0-168z', s: 'M128 44a84 84 0 1 1 0 168 84 84 0 1 1 0-168zM44 128h168M128 44c-40 48-40 120 0 168M128 44c40 48 40 120 0 168' },
  plates: { f: 'M48 48h68v68H48zM140 140h68v68h-68z', s: 'M48 48h68v68H48zM140 48h68v68h-68zM48 140h68v68H48zM140 140h68v68h-68z' },
  barrel: { f: 'M66 96h124v60H66z', s: 'M92 36h72M92 220h72M84 36C66 62 66 194 84 220M172 36c18 26 18 158 0 184M60 92h136M60 164h136' },
  flame: { f: 'M100 168a28 28 0 0 0 56 0c0-22-28-26-28-48-16 14-28 26-28 48z', s: 'M152 36s20 26 20 50c0 10-5 18-5 18s29 10 29 52a68 68 0 0 1-136 0c0-50 40-64 40-102 0 0 30 16 30 42' },
  gauge: { f: 'M36 160a92 92 0 0 1 184 0z', s: 'M36 160a92 92 0 0 1 184 0M128 160l44-52M56 160H36M220 160h-20' },
  flag: { f: 'M60 48c46-22 90 22 136 2v96c-46 20-90-24-136-2z', s: 'M60 220V44M60 48c46-22 90 22 136 2v96c-46 20-90-24-136-2' },
};

export function QuestIcon({ ic, size = 17, color }: { ic: string; size?: number; color: string }) {
  const p = QIC[ic] || QIC.scan;
  return (
    <Svg width={size} height={size} viewBox="0 0 256 256" fill="none">
      <Path d={p.f} fill={color} opacity={0.3} />
      <Path d={p.s} stroke={color} strokeWidth={15} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function AtlasTabIcon({ size = 22, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M12 6Q7 3 2 5V19Q7 17 12 20Q17 17 22 19V5Q17 3 12 6V20" stroke={color} strokeWidth={1.7} strokeLinejoin="round" />
    </Svg>
  );
}

export function ChevronIcon({ size = 14, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M9 5l7 7-7 7" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

// 설정 톱니 — 프로필 탭 머리의 설정 버튼
export function SettingsIcon({ size = 18, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"
        stroke={color} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={1.7} />
    </Svg>
  );
}

export function CloseIcon({ size = 22, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M6 6l12 12M18 6L6 18" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

// 재생 — 멈춰 둔 영상
export function PlayIcon({ size = 14, color }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M8 5.2v13.6L19 12z" fill={color} stroke={color} strokeWidth={2.4} strokeLinejoin="round" />
    </Svg>
  );
}

export function SoundIcon({ size = 18, color, off }: IconProps & { off?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M3.5 9.6v4.8h3.4l4.6 4V5.6l-4.6 4z" fill={color} stroke={color} strokeWidth={1.8} strokeLinejoin="round" />
      <Path d={off ? 'M16 9.4l5.2 5.2M21.2 9.4L16 14.6' : 'M15.4 9.2a4 4 0 0 1 0 5.6M18.2 6.6a7.6 7.6 0 0 1 0 10.8'} stroke={color} strokeWidth={1.9} strokeLinecap="round" />
    </Svg>
  );
}
