import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { C } from '../theme/tokens';

// 우주 탭의 별자리 화면처럼 어두운 하늘에 작은 별만 둔 이미지(scripts/render-sky.mjs)
const sky = require('../../assets/sky.jpg');

// 우주 탭을 뺀 모든 화면의 배경 — 실시간 3D 없이 같은 밤하늘을 이어 준다.
export const Cosmos = React.memo(function Cosmos() {
  return (
    <View pointerEvents="none" accessible={false} style={[StyleSheet.absoluteFill, { overflow: 'hidden', backgroundColor: C.night }]}>
      <Image source={sky} fadeDuration={0} accessible={false} resizeMode="cover" style={{ width: '100%', height: '100%', opacity: 0.8 }} />
    </View>
  );
});
