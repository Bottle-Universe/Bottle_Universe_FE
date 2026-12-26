// 첫 별 — 별가루가 한 점에 모이면 번쩍이며 별이 된다.
import React from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { motionReduced } from '../Motion';
import { Glow, useSvgId, useSway } from './light';

export const BIRTH_MS = 4200;
export const BIRTH_AT = 1640; // 별가루가 다 모여 별이 되는 순간

function Rays({ size, color }: { size: number; color: string }) {
  const id = useSvgId('r');
  const stops = [[0, color, 0], [0.5, '#fff8ec', 0.85], [1, color, 0]] as const;
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120">
      <Defs>
        <LinearGradient id={`${id}h`} x1="0" y1="0" x2="1" y2="0">{stops.map(([o, c, a]) => <Stop key={o} offset={o} stopColor={c} stopOpacity={a} />)}</LinearGradient>
        <LinearGradient id={`${id}v`} x1="0" y1="0" x2="0" y2="1">{stops.map(([o, c, a]) => <Stop key={o} offset={o} stopColor={c} stopOpacity={a} />)}</LinearGradient>
      </Defs>
      <Rect x="8" y="59.4" width="104" height="1.2" fill={`url(#${id}h)`} />
      <Rect x="59.4" y="0" width="1.2" height="120" fill={`url(#${id}v)`} />
    </Svg>
  );
}

const BOX = 520;
// b = 탄생 진행(0→1, BIRTH_MS 동안 일정한 빠르기), x·y = 별이 생기는 자리, style = 하늘로 옮겨 갈 때의 움직임
export const FirstStar = React.memo(function FirstStar({ b, x, y, color, style }: { b: Animated.Value; x: number; y: number; color: string; style: React.ComponentProps<typeof Animated.View>['style'] }) {
  const pulse = useSway(1900);
  const still = motionReduced();
  const at = (ms: number[], outputRange: number[]) => b.interpolate({ inputRange: ms.map((m) => m / BIRTH_MS), outputRange, extrapolate: 'clamp' });
  const T = BIRTH_AT;
  const center = (style: object, children: React.ReactNode) => (
    <Animated.View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }, style]}>{children}</Animated.View>
  );
  const breathe = { transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1.05] }) }] };
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: x - BOX / 2, top: y - BOX / 2, width: BOX, height: BOX }, style]}>
      {/* 모여드는 동안 가운데가 먼저 밝아진다 */}
      {center({ opacity: at([200, T - 200, T + 260], [0, 0.55, 0]) }, <Glow r={46} color={color} />)}
      {!still && center({ opacity: at([T, T + 60, T + 260, T + 850], [0, 0.8, 0.42, 0]) }, <Glow r={250} color="#fff3e2" />)}
      {!still && center({ opacity: at([T, T + 40, T + 500, T + 1100, T + 1700], [0, 0.8, 0.42, 0.13, 0]) }, (
        <Animated.View style={{ width: 330, height: 330, borderRadius: 165, borderWidth: 1.5, borderColor: '#ffeed6',
          transform: [{ scale: at([T, T + 200, T + 500, T + 900, T + 1300, T + 1700], [0.04, 0.34, 0.66, 0.88, 0.97, 1]) }] }} />
      ))}
      {center({ opacity: at([T, T + 420], [0, 1]), transform: [{ scale: at([T, T + 260, T + 650], [0.35, 1.12, 1]) }] }, (
        <Animated.View style={[{ width: 260, height: 260, alignItems: 'center', justifyContent: 'center' }, breathe]}>
          <View style={styles.mid}><Glow r={129} color={color} opacity={0.62} /></View>
          <View style={styles.mid}><Rays size={122} color={color} /></View>
          <View style={styles.mid}><Glow r={33} color="#fff8ee" /></View>
          <View style={{ width: 8.6, height: 8.6, borderRadius: 4.3, backgroundColor: '#fff' }} />
        </Animated.View>
      ))}
    </Animated.View>
  );
});

const styles = StyleSheet.create({ mid: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' } });
