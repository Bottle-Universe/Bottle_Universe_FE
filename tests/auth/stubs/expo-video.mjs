// expo-video 스텁 — 재생은 하지 않고, 화면이 정한 값(muted 등)만 담는다
import { useState } from 'react';
export const player = { play() {}, pause() {} };
export const useVideoPlayer = (_uri, setup) => { useState(() => setup?.(player)); return player; };
export const VideoView = () => null;
