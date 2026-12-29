// RadarChart — 향미 육각 레이더 [과일,꽃,오크,스파이스,스모크,단맛] 0~5. DetailScreen·ReportScreen 공용.
import React from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Polygon, Text as SvgText } from 'react-native-svg';
import { C, font } from '../theme/tokens';
import { tr } from '../i18n';
import { useGrow } from './Motion';

// 축 i: -90+60i° (i0=과일 상단), 값 0~5 → 반경 0~80, 중심(110,95)
function radarPts(v: number[]): string {
  return v.map((val, i) => {
    const a = ((-90 + 60 * i) * Math.PI) / 180;
    const r = (Math.max(0, Math.min(5, val)) / 5) * 80;
    return (110 + r * Math.cos(a)).toFixed(1) + ',' + (95 + r * Math.sin(a)).toFixed(1);
  }).join(' ');
}

const AX: [string, string, number, number, 'start' | 'middle' | 'end'][] = [
  ['Fruit', '과일', 110, 9, 'middle'], ['Floral', '꽃', 186, 53, 'start'], ['Oak', '오크', 186, 143, 'start'],
  ['Spice', '스파이스', 110, 192, 'middle'], ['Smoke', '스모크', 34, 143, 'end'], ['Sweet', '단맛', 34, 53, 'end'],
];

// 눈금과 이름은 처음부터 있고, 내 값만 가운데에서 퍼져 나온다
export default function RadarChart({ values }: { values: number[] }) {
  const v = useGrow(260, 760, true);
  return (
    <View>
      <Svg width={220} height={198} viewBox="0 0 220 198">
        {/* 3단 육각 그리드 */}
        <Polygon points="110,15 179.3,55 179.3,135 110,175 40.7,135 40.7,55" fill="none" stroke={C.neutral300} strokeWidth={1} />
        <Polygon points="110,41.7 156.2,68.3 156.2,121.7 110,148.3 63.8,121.7 63.8,68.3" fill="none" stroke={C.neutral200} strokeWidth={1} />
        <Polygon points="110,68.3 133.1,81.7 133.1,108.3 110,121.7 86.9,108.3 86.9,81.7" fill="none" stroke={C.neutral200} strokeWidth={1} />
        {AX.map(([t, ko, x, y, anchor]) => (
          <SvgText key={t} x={x} y={y} textAnchor={anchor} fontSize={10} fill={C.neutral600} fontFamily={font.regular}>{tr(t, ko)}</SvgText>
        ))}
      </Svg>
      {/* 그래프의 중심은 칸의 한가운데보다 4 위에 있어, 그만큼 옮기며 키워야 중심이 움직이지 않는다 */}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-3.6, 0] }) }, { scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.1, 1] }) }] }]}>
        <Svg width={220} height={198} viewBox="0 0 220 198">
          <Polygon points={radarPts(values)} fill="rgba(155,174,255,0.22)" stroke={C.accent} strokeWidth={1.5} />
        </Svg>
      </Animated.View>
    </View>
  );
}
