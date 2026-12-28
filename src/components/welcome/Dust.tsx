// 별가루 그리기 — 알갱이는 값 하나(t)로 움직이고, 묶음마다 따로 천천히 떠다닌다. 길은 dustPath.ts 가 정한다.
import React, { useMemo } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSway } from './light';
import { LAYERS, hazePath } from './dustPath';
import type { Box, Mote } from './dustPath';

const COLOR = '#ffeed8';

function Layer({ i, t, motes, sky }: { i: number; t: Animated.Value; motes: Mote[]; sky: Box }) {
  const a = useSway(6200 + i * 1100, i % 2 === 1), b = useSway(8300 - i * 900, i % 4 > 1); // 묶음마다 빠르기와 먼저 가는 쪽이 다르다
  const sway = (v: Animated.AnimatedInterpolation<number>, r: number) => v.interpolate({ inputRange: [0, 1], outputRange: [-r, r] });
  const haze = useMemo(() => hazePath(26, sky, 7 + i * 31), [sky, i]);
  const dots = useMemo(() => motes.map((m, k) => {
    const on = (outputRange: number[]) => t.interpolate({ inputRange: m.t, outputRange, extrapolate: 'clamp' });
    return (
      <Animated.View key={k} style={{ position: 'absolute', left: -m.size / 2, top: -m.size / 2, width: m.size, height: m.size, borderRadius: m.size / 2,
        backgroundColor: COLOR, opacity: on(m.o), transform: [{ translateX: on(m.x) }, { translateY: on(m.y) }] }} />
    );
  }), [motes, t]);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateX: sway(a, 8) }, { translateY: sway(b, 7) }] }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: t.interpolate({ inputRange: [0.3, 0.95], outputRange: [0, 0.55], extrapolate: 'clamp' }) }]}>
        <Svg width={sky.x * 2 + sky.w} height={sky.y + sky.h + 4}><Path d={haze} fill={COLOR} /></Svg>
      </Animated.View>
      {dots}
    </Animated.View>
  );
}

export const Dust = React.memo(function Dust({ motes, t, sky }: { motes: Mote[]; t: Animated.Value; sky: Box }) {
  const groups = useMemo(() => Array.from({ length: LAYERS }, (_, i) => motes.filter((m) => m.layer === i)), [motes]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {groups.map((g, i) => <Layer key={i} i={i} t={t} motes={g} sky={sky} />)}
    </View>
  );
});
