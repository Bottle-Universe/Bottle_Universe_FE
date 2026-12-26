// 별의 바다 — 로그인 영상과 같은 곳에서 빛줄기만 그친 모습. 첫 별이 뜨면 그 빛이 물 위에 비친다.
import React, { useMemo } from 'react';
import { Animated, Image, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { C } from '../../theme/tokens';
import { SEA } from '../../theme/seaFrame';
import { hazePath } from './dustPath';
import { Glow, useSway } from './light';
import type { Num } from './light';
import type { WelcomeLayout } from './layout';

const sea = require('../../../assets/onboarding-sea.jpg');
// 물에 비친 빛 두 장 — 번갈아 밝아져 물결처럼 일렁인다(흰색 그림이라 주종 색을 입힐 수 있다).
const glints = [require('../../../assets/onboarding-glint-a.png'), require('../../../assets/onboarding-glint-b.png')];
const GLINT = { left: 220, top: 1340, width: 640, height: 800 }; // 바다 그림 안에서의 자리

// warm = 별빛이 물에 비친 정도, veil = 별가루가 돋보이게 하늘의 잔별을 가라앉힌 정도(둘 다 0~1)
export const SeaScene = React.memo(function SeaScene({ layout: L, color, warm, veil }: { layout: WelcomeLayout; color: string; warm: Num; veil: Num }) {
  const { sea: f } = L;
  const wave = useSway(2300);
  const px = (v: number) => v * f.scale;
  const stars = useMemo(() => [[70, 0.2], [34, 0.42], [12, 0.75]].map(([n, o]): [string, number] => [hazePath(n, { x: 0, y: 0, w: L.w, h: L.h }, n), o]), [L.w, L.h]);
  const shine = [wave.interpolate({ inputRange: [0, 1], outputRange: [0.95, 0.4] }), wave.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0.9] })];
  return (
    <>
      {/* 바다가 내려가면서 생기는 위쪽 빈자리 — 그림 속 하늘처럼 잔별을 흩어 둔다 */}
      <View style={{ position: 'absolute', left: 0, right: 0, top: -L.h, height: L.h + f.top + 2, backgroundColor: C.night }}>
        <Svg width={L.w} height={L.h}>{stars.map(([d, o]) => <Path key={o} d={d} fill="#e2e6f4" opacity={o} />)}</Svg>
      </View>
      <View style={{ position: 'absolute', top: f.top, left: f.left, width: px(SEA.width), height: f.height }}>
        <Image source={sea} resizeMode="cover" fadeDuration={0} style={styles.fill} />
        <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: px(SEA.horizon), opacity: veil }}>
          <LinearGradient style={StyleSheet.absoluteFill} locations={[0, 0.55, 1]} colors={['#06070be0', '#06070bb8', '#06070b00']} />
        </Animated.View>
        <Animated.View style={{ position: 'absolute', left: px(GLINT.left), top: px(GLINT.top), width: px(GLINT.width), height: px(GLINT.height), opacity: warm }}>
          {glints.map((g, i) => (
            <Animated.Image key={i} source={g} fadeDuration={0} tintColor={color} resizeMode="stretch" style={[styles.fill, { opacity: shine[i] }]} />
          ))}
        </Animated.View>
        <Animated.View style={{ position: 'absolute', left: px(SEA.width / 2) - 170, top: px(SEA.horizon) - 60, width: 340, height: 120, alignItems: 'center', justifyContent: 'center', opacity: warm, transform: [{ scaleY: 0.34 }] }}>
          <Glow r={170} color={color} opacity={0.34} />
        </Animated.View>
      </View>
    </>
  );
});

const styles = StyleSheet.create({ fill: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' } });
