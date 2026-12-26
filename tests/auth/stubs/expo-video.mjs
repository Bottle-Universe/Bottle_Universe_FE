// expo-video 스텁 — 재생은 하지 않는다
const player = { play() {}, pause() {} };
export const useVideoPlayer = () => player;
export const VideoView = () => null;
