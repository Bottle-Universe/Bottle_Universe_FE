// 별가루 — 길잡이가 끌려간 자리에 남아 반짝이다 스러진다. 알갱이는 정해 둔 수만 두고 돌려 쓰며, 저마다 제 쪽으로 흩어진다.
import React from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

export const STAR = 'M0 -1C.1 -.28 .28 -.1 1 0C.28 .1 .1 .28 0 1C-.1 .28 -.28 .1 -1 0C-.28 -.1 -.1 -.28 0 -1Z', COLORS = ['#ffe9b8', '#ffd27a', '#ffc2a8'];
const MOTES = Array.from({ length: 18 }, (_, i) => {
  const x = new Animated.Value(0), y = new Animated.Value(0), t = new Animated.Value(1); // 뿌린 자리, 뿌린 뒤 0 → 1
  const way = i * 2.4, far = 14 + ((i * 7) % 5) * 4, star = i % 3 !== 1, r = star ? 4.5 + ((i * 5) % 4) * 1.3 : 1.6 + (i % 4) * 0.4;
  const on = (inputRange: number[], outputRange: number[]) => t.interpolate({ inputRange, outputRange, extrapolate: 'clamp' });
  const drift = (by: number) => on([0, 0.3, 1], [0, by * 0.6, by]);
  return { x, y, t, way, r, star, color: COLORS[i % 3], style: {
    opacity: on([0, 0.1, 0.45, 1], [0, 1, 0.85, 0]),
    transform: [{ translateX: x }, { translateY: y }, { translateX: drift(Math.cos(way) * far) }, { translateY: drift(Math.sin(way) * far + 6) }, { scale: on([0, 0.18, 1], [0.3, 1, 0.35]) }],
  } };
});
let turn = 0;
// (x, y) 둘레 r 만큼 떨어진 곳에 한 알 뿌린다
export function sprinkle(x: number, y: number, r: number, ms = 780) {
  const m = MOTES[turn++ % MOTES.length];
  m.t.setValue(0); m.x.setValue(x + Math.cos(m.way) * r); m.y.setValue(y + Math.sin(m.way) * r);
  Animated.timing(m.t, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: true }).start();
}
export const Trail = React.memo(function Trail() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {MOTES.map(({ r, star, color, style }, i) => (
        <Animated.View key={i} style={{ position: 'absolute', left: -r, top: -r, width: r * 2, height: r * 2, ...(!star && { borderRadius: r, backgroundColor: color }), ...style }}>
          {star && <Svg width={r * 2} height={r * 2} viewBox="-1 -1 2 2"><Path d={STAR} fill={color} /></Svg>}
        </Animated.View>
      ))}
    </View>
  );
});
