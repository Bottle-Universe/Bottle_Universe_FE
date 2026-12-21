import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { C } from '../theme/tokens';

// 우주 탭과 같은 색의 별·은하수·성운에 별자리를 더해 미리 구운 하늘(scripts/render-sky.mjs)
const sky = require('../../assets/sky.jpg');

// 우주 탭을 뺀 모든 화면의 배경 — 실시간 3D 없이 별자리 밤하늘을 이어 준다.
export const Cosmos = React.memo(function Cosmos() {
  return (
    <View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, { overflow: 'hidden', backgroundColor: C.night }]}>
      <Image source={sky} fadeDuration={0} accessible={false} resizeMode="cover" style={{ position: 'absolute', width: '100%', height: '100%', opacity: 0.68 }} />
      {/* 제목 뒤와 탭 바 뒤만 살짝 가라앉혀 글자를 읽기 쉽게 한다. */}
      <LinearGradient style={StyleSheet.absoluteFill} locations={[0, 0.2, 0.36, 0.8, 1]}
        colors={['#06070b8c', '#06070b66', '#06070b33', '#06070b33', '#06070ba6']} />
    </View>
  );
});
