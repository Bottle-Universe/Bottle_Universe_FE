import React from 'react';
import { Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { C } from '../theme/tokens';

const sky = require('../../assets/login-cosmos.jpg');
const BG_BLUR = 16;
// 블러 처리 시 화면 가장자리가 어둡게 번지는 현상을 막기 위한 여백
const BLEED = 28;

// 로그인·인트로와 같은 별의 바다 이미지를 흐리게 깔아 앱 전체의 배경 톤을 통일한다.
export const Cosmos = React.memo(function Cosmos({ scene = 'reading' }: { scene?: 'intro' | 'reading' }) {
  const { width, height } = useWindowDimensions();
  const intro = scene === 'intro';
  const bleed = intro ? 0 : BLEED;
  return (
    <View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, { overflow: 'hidden', backgroundColor: C.night }]}>
      <Image source={sky} fadeDuration={0} accessible={false} resizeMode="cover" blurRadius={intro ? 0 : BG_BLUR}
        style={{ position: 'absolute', left: -bleed, top: -bleed, width: width + bleed * 2, height: height + bleed * 2,
          opacity: intro ? 1 : 0.28 }} />
      <LinearGradient style={StyleSheet.absoluteFill}
        colors={intro ? ['#03040a36', '#04050b00', '#04050b05', '#06060bd9', C.night]
          : ['#06070bcc', '#06070b4d', '#06070b52', '#06070bcc', C.night]}
        locations={intro ? [0, 0.25, 0.6, 0.80, 1] : [0, 0.26, 0.56, 0.86, 1]} />
    </View>
  );
});
