import React, { useEffect, useRef } from 'react';
import { Animated, Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { C } from '../theme/tokens';

const sky = require('../../assets/milky-way.png');
const BG_BLUR = 14;

// 한 장의 원본을 화면 용도에 맞춰 배치한다.
// 우주(sky) 화면은 사진 없이 빈 밤하늘만 깐다 — 고정된 배경이 회전하는 별자리와 따로 놀지 않게.
// 우주 탭 배경 — 별자리는 인디고, 지구본은 검은 밤하늘. 모드가 바뀌면 두 색을 교차한다.
function SkyBase({ globe }: { globe: boolean }) {
  const indigo = useRef(new Animated.Value(globe ? 0 : 1)).current;
  useEffect(() => {
    Animated.timing(indigo, { toValue: globe ? 0 : 1, duration: 420, useNativeDriver: true }).start();
  }, [globe, indigo]);
  return (
    <View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, { backgroundColor: C.night }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: C.space, opacity: indigo }]} />
    </View>
  );
}

export const Cosmos = React.memo(function Cosmos({ scene = 'reading', globe = false }: { scene?: 'intro' | 'reading' | 'sky'; globe?: boolean }) {
  const { width, height } = useWindowDimensions();
  const intro = scene === 'intro';
  const w = Math.max(width, height * (intro ? 2 / 3 : 1.26));
  if (scene === 'sky') return <SkyBase globe={globe} />;
  return (
    <View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, { overflow: 'hidden', backgroundColor: C.night }]}>
      {/* 인트로는 일러스트를 선명하게 두고, 나머지 화면은 배경을 흐려 별·카드·글자가 떠 보이게 한다. */}
      <Image source={sky} fadeDuration={0} accessible={false} blurRadius={intro ? 0 : BG_BLUR}
        style={{ position: 'absolute', width: w, height: w * 1.5, left: (width - w) * (intro ? 0.88 : 0.125),
          top: intro ? (height - w * 1.5) * 0.58 : -height * 0.055, opacity: intro ? 1 : 0.235 }} />
      <LinearGradient style={StyleSheet.absoluteFill}
        colors={intro ? ['#03040a36', '#04050b00', '#04050b05', '#06060bd9', C.night]
          : ['#06070bba', '#06070b20', '#06070b22', '#06070bba', C.night]}
        locations={intro ? [0, 0.25, 0.6, 0.80, 1] : [0, 0.32, 0.5, 0.82, 1]} />
    </View>
  );
});
