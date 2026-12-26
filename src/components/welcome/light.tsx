// 온보딩 장면이 함께 쓰는 빛과 움직임 — 모두 네이티브 드라이버로 움직인다.
import React, { useEffect, useId, useMemo, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { motionReduced } from '../Motion';

export type Num = Animated.Value | Animated.AnimatedInterpolation<number>;

const LAP = Array.from({ length: 33 }, (_, i) => i / 32);
// 0→1 을 일정한 빠르기로 되풀이하는 값. 네이티브에서 혼자 돌아 화면을 다시 그리는 동안에도 끊기지 않는다. 동작 줄이기에서는 0 에 멈춰 있다.
export function useLap(ms: number): Animated.Value {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (motionReduced()) return;
    const a = Animated.loop(Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: true }));
    a.start();
    return () => a.stop();
  }, [v, ms]);
  return v;
}
// 한 바퀴를 곡선으로 읽는다. 되감기는 순간이 보이지 않으려면 f(0) = f(1) 이어야 한다
export const round = (lap: Animated.Value, f: (k: number) => number) => lap.interpolate({ inputRange: LAP, outputRange: LAP.map(f) });
// 0↔1 을 천천히 오간다(가는 데 ms). 가운데에서 시작하고, back 이면 반대쪽으로 먼저 간다
export const sway = (back: boolean) => (k: number) => 0.5 + Math.sin(k * 2 * Math.PI) * (back ? -0.5 : 0.5);
export function useSway(ms: number, back = false): Animated.AnimatedInterpolation<number> {
  const lap = useLap(ms * 2);
  return useMemo(() => round(lap, sway(back)), [lap, back]);
}

// 진행값의 [a, b] 구간에서 from → to 로 부드럽게. 네이티브 드라이버의 보간은 곡선을 받지 못해 여러 점으로 나눠 넘긴다.
export function curve(v: Animated.Value, [a, b]: [number, number], [from, to]: [number, number], ease: (k: number) => number = Easing.inOut(Easing.cubic), n = 12) {
  const ks = Array.from({ length: n + 1 }, (_, i) => i / n);
  return v.interpolate({ inputRange: ks.map((k) => a + (b - a) * k), outputRange: ks.map((k) => from + (to - from) * ease(k)), extrapolate: 'clamp' });
}

// 두 색을 섞는다(#rrggbb). t = 뒤의 색이 차지하는 몫
export const blend = (a: string, b: string, t: number) => '#' + [1, 3, 5].map((i) =>
  Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - t) + parseInt(b.slice(i, i + 2), 16) * t).toString(16).padStart(2, '0')).join('');

const FALL = [[0, 1], [0.12, 0.68], [0.25, 0.4], [0.4, 0.2], [0.55, 0.09], [0.72, 0.03], [0.88, 0.006], [1, 0]];
export const useSvgId = (tag: string) => tag + useId().replace(/[^a-zA-Z0-9_-]/g, ''); // 웹은 문서 전체에서 id 를 함께 쓴다

// 가운데가 밝고 가장자리로 갈수록 스러지는 빛
export function Glow({ r, color, opacity = 1 }: { r: number; color: string; opacity?: number }) {
  const id = useSvgId('g');
  return (
    <Svg width={r * 2} height={r * 2} viewBox="0 0 100 100">
      <Defs>
        <RadialGradient id={id} cx="50" cy="50" r="50" gradientUnits="userSpaceOnUse">
          {FALL.map(([at, a]) => <Stop key={at} offset={at} stopColor={color} stopOpacity={a * opacity} />)}
        </RadialGradient>
      </Defs>
      <Circle cx="50" cy="50" r="50" fill={`url(#${id})`} />
    </Svg>
  );
}
