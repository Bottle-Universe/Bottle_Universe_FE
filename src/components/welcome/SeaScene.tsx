// 별의 바다 — 로그인 영상과 같은 곳에서 빛줄기만 그친 모습.
import React, { useMemo } from 'react';
import { Animated, Image, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { C } from '../../theme/tokens';
import { SEA } from '../../theme/seaFrame';
import { hazePath } from './dustPath';
import type { Num } from './light';
import type { WelcomeLayout } from './layout';

const sea = require('../../../assets/onboarding-sea.jpg');

// veil = 별가루가 돋보이게 하늘의 잔별을 가라앉힌 정도(0~1)
export const SeaScene = React.memo(function SeaScene({ layout: L, veil }: { layout: WelcomeLayout; veil: Num }) {
  const { sea: f } = L;
  const px = (v: number) => v * f.scale;
  const stars = useMemo(() => [[70, 0.2], [34, 0.42], [12, 0.75]].map(([n, o]): [string, number] => [hazePath(n, { x: 0, y: 0, w: L.w, h: L.h }, n), o]), [L.w, L.h]);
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
      </View>
    </>
  );
});

const styles = StyleSheet.create({ fill: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' } });
