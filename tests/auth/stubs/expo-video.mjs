// expo-video 스텁 — 재생은 하지 않고, 화면이 정한 값(muted 등)과 재생 중인지만 담는다. players 는 지금 화면에 올라 있는 영상들(uri → player), tick(초) 는 거기까지 재생된 것으로, end() 는 끝까지 재생된 것으로 친다(되풀이하면 처음으로 돌아간다)
import { useEffect, useState } from 'react';
export const players = new Map();
const makePlayer = () => {
  const heard = {}, tell = (type, what) => [...(heard[type] ?? [])].forEach((fn) => fn(what)), turn = (on) => { if (p.playing !== on) { p.playing = on; tell('playingChange', { isPlaying: on }); } };
  const p = {
    playing: false, currentTime: 0, play: () => turn(true), pause: () => turn(false), end: () => { if (p.loop) return p.tick(0); turn(false); tell('playToEnd'); },
    tick: (t) => { p.currentTime = t; tell('timeUpdate', { currentTime: t }); },
    addListener: (type, fn) => { (heard[type] ??= new Set()).add(fn); return { remove: () => heard[type].delete(fn) }; },
  };
  return p;
};
export const useVideoPlayer = (uri, setup) => {
  const [player] = useState(() => { const p = makePlayer(); setup?.(p); return p; });
  useEffect(() => { players.set(uri, player); return () => { if (players.get(uri) === player) players.delete(uri); }; }, [uri, player]);
  return player;
};
export const VideoView = () => null;
