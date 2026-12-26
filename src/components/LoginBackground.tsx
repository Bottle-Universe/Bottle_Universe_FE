import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, AppState, Image, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useAtlasInsets } from '../theme/useAtlasInsets';
import { C } from '../theme/tokens';
import { seaFrame } from '../theme/seaFrame';
import { motionReduced } from './Motion';

// 하늘에서 쏟아진 별빛 줄기가 별의 바다로 퍼지는 10초 반복 영상(1080×2340).
// 점 하나하나가 한 주기 안에서 나타났다 사라지도록 렌더링해 반복 이음새가 없다.
const movie = require('../../assets/login-cosmos.mp4');
const poster = require('../../assets/login-cosmos.jpg');

function CosmosVideo() {
  const [ready, setReady] = useState(false);
  const player = useVideoPlayer(movie, p => {
    p.muted = true;
    p.loop = true;
    p.keepScreenOnWhilePlaying = false;
  });

  useEffect(() => {
    const syncPlayback = () => {
      if (AppState.currentState === 'active' && !motionReduced()) player.play();
      else player.pause();
    };
    syncPlayback();
    const app = AppState.addEventListener('change', syncPlayback);
    const motion = AccessibilityInfo.addEventListener('reduceMotionChanged', syncPlayback);
    const status = player.addListener('statusChange', e => {
      if (e.status === 'error') setReady(false);
    });
    return () => { app.remove(); motion.remove(); status.remove(); };
  }, [player]);

  return (
    <VideoView player={player} style={[styles.media, { opacity: ready ? 1 : 0 }]}
      contentFit="cover" nativeControls={false} playsInline allowsVideoFrameAnalysis={false}
      surfaceType="textureView" onFirstFrameRender={() => setReady(true)} />
  );
}

export function LoginBackground({ play = true }: { play?: boolean }) {
  const { width, height } = useWindowDimensions();
  const { headerTop, bottom } = useAtlasInsets();
  // 온보딩의 바다(SeaScene)와 같은 자리 — 가입하면 빛줄기만 잦아들며 그대로 이어진다.
  const frame = seaFrame(Platform.OS === 'web' ? Math.min(width, 402) : width, height, headerTop, bottom);

  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { overflow: 'hidden', backgroundColor: C.night }]}>
      <View style={{ position: 'absolute', top: frame.top, left: 0, right: 0, height: frame.height }}>
        <Image source={poster} resizeMode="cover" style={styles.media} />
        {play && <CosmosVideo />}
      </View>
      {/* 제목 뒤와 게스트 버튼 뒤만 살짝 가라앉혀 글자를 읽기 쉽게 한다. */}
      <LinearGradient style={StyleSheet.absoluteFill} locations={[0, .28, .44, .74, 1]}
        colors={['#06070b59', '#06070b4d', '#06070b00', '#06070b00', '#06070bb3']} />
    </View>
  );
}

const styles = StyleSheet.create({
  media: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
});
