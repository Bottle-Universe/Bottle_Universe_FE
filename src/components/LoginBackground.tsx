import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, AppState, Image, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useAtlasInsets } from '../theme/useAtlasInsets';
import { C } from '../theme/tokens';
import { motionReduced } from './Motion';

// 하늘에서 쏟아진 별빛 줄기가 별의 바다로 퍼지는 10초 반복 영상(1080×2340).
// 점 하나하나가 한 주기 안에서 나타났다 사라지도록 렌더링해 반복 이음새가 없다.
const movie = require('../../assets/login-cosmos.mp4');
const poster = require('../../assets/login-cosmos.jpg');
const ASPECT = 2340 / 1080;
// 영상 속 인물이 선 자리(빛줄기가 바다에 닿는 곳)의 세로 위치
const FOCUS = 1372 / 2340;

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
  const frameWidth = Platform.OS === 'web' ? Math.min(width, 402) : width;
  const videoHeight = Math.max(height, frameWidth * ASPECT);
  // 짧은 화면에서는 위아래를 잘라 인물을 부제 아래와 로그인 버튼 위 사이에 둔다.
  const titleBottom = Math.max(headerTop + 24, height * .205) + 104;
  const buttonTop = height - bottom - 14 - 178;
  const top = Math.min(0, Math.max(height - videoHeight, (titleBottom + buttonTop) / 2 - videoHeight * FOCUS));

  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[StyleSheet.absoluteFill, { overflow: 'hidden', backgroundColor: C.night }]}>
      <View style={{ position: 'absolute', top, left: 0, right: 0, height: videoHeight }}>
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
