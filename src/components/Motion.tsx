// 공용 모션 — 모두 RN Animated(네이티브 드라이버)로 처리해 3D 렌더링과 프레임을 다투지 않게 한다.
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, PressableProps, StyleProp, View, ViewStyle } from 'react-native';

export const ease = {
  out: Easing.bezier(0.22, 1, 0.36, 1), // 부드럽게 멈추는 기본 곡선
  inOut: Easing.bezier(0.65, 0, 0.35, 1),
};

// 시스템 '동작 줄이기'가 켜져 있으면 이동 없이 페이드만 짧게 한다.
let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled?.().then((v) => { reduceMotion = !!v; }).catch(() => {});
AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v) => { reduceMotion = !!v; });
export const motionReduced = () => reduceMotion;

// 마운트될 때 아래에서 살짝 떠오르며 나타난다. index로 순차 등장(stagger)을 만든다.
// guard 는 늦게 나타나는 버튼용 — 아직 보이지 않는 동안에는 눌리지 않게 한다.
export function Reveal({ children, index = 0, delay = 0, dy = 14, style, guard }: {
  children: React.ReactNode; index?: number; delay?: number; dy?: number; style?: StyleProp<ViewStyle>; guard?: boolean;
}) {
  const v = useRef(new Animated.Value(0)).current;
  const [asleep, setAsleep] = useState(!!guard);
  useEffect(() => {
    if (!guard) return;
    const timer = setTimeout(() => setAsleep(false), reduceMotion ? 60 : delay + Math.min(index, 10) * 55 + 120);
    return () => clearTimeout(timer);
  }, [guard, delay, index]);
  useEffect(() => {
    const a = Animated.timing(v, {
      toValue: 1, duration: reduceMotion ? 160 : 520, delay: reduceMotion ? 0 : delay + Math.min(index, 10) * 55,
      easing: ease.out, useNativeDriver: true,
    });
    a.start();
    return () => a.stop();
  }, [v, index, delay]);
  const ty = reduceMotion ? 0 : v.interpolate({ inputRange: [0, 1], outputRange: [dy, 0] });
  return <Animated.View pointerEvents={asleep ? 'none' : guard ? 'box-none' : undefined} style={[style, { opacity: v, transform: [{ translateY: ty }] }]}>{children}</Animated.View>;
}

// 목록의 한 줄 — 목록을 바꾼 직후(since)에 놓이는 줄만 아래에서 차례로 떠오른다. 스크롤하다 새로 놓이는 줄은 그대로 나온다
export function RowIn({ index, since, children }: { index: number; since: { current: number }; children: React.ReactNode }) {
  const [v] = useState(() => (Date.now() - since.current < 400 ? new Animated.Value(0) : null));
  useEffect(() => {
    if (!v) return;
    const a = Animated.timing(v, { toValue: 1, duration: reduceMotion ? 120 : 340, delay: reduceMotion ? 0 : Math.min(index, 6) * 35, easing: ease.out, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!v) return <View>{children}</View>;
  return <Animated.View style={{ opacity: v, transform: [{ translateY: reduceMotion ? 0 : v.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }}>{children}</Animated.View>;
}

// 눌렀을 때 살짝 줄어들었다 스프링으로 돌아오는 Pressable.
export function PressScale({ children, style, scaleTo = 0.97, ...rest }: Omit<PressableProps, 'style' | 'children'> & {
  children: React.ReactNode; style?: StyleProp<ViewStyle>; scaleTo?: number;
}) {
  const s = useRef(new Animated.Value(1)).current;
  const to = (toValue: number) => Animated.spring(s, { toValue, useNativeDriver: true, speed: 40, bounciness: toValue === 1 ? 7 : 0 }).start();
  return (
    <Pressable {...rest} onPressIn={(e) => { to(scaleTo); rest.onPressIn?.(e); }} onPressOut={(e) => { to(1); rest.onPressOut?.(e); }}>
      <Animated.View style={[style, { transform: [{ scale: s }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

// show가 꺼지면 페이드아웃이 끝난 뒤에 언마운트한다.
// through 는 빈자리를 눌렀을 때 뒤의 화면이 받게 한다.
export function FadePresence({ show, children, style, duration = 360, through }: {
  show: boolean; children: React.ReactNode; style?: StyleProp<ViewStyle>; duration?: number; through?: boolean;
}) {
  const [mounted, setMounted] = useState(show);
  const v = useRef(new Animated.Value(show ? 1 : 0)).current;
  useEffect(() => {
    if (show) setMounted(true);
    const a = Animated.timing(v, { toValue: show ? 1 : 0, duration, easing: ease.inOut, useNativeDriver: true });
    a.start(({ finished }) => { if (finished && !show) setMounted(false); });
    return () => a.stop();
  }, [show, v, duration]);
  if (!mounted) return null;
  return (
    <Animated.View pointerEvents={!show ? 'none' : through ? 'box-none' : 'auto'} style={[style, { opacity: v }]}>{children}</Animated.View>
  );
}

// 언마운트하지 않고 잠시 거뒀다가 되돌린다(뒤에 깔린 화면의 글자와 버튼을 치울 때).
export function Hideable({ hidden, children, style }: { hidden: boolean; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(hidden ? 0 : 1)).current;
  useEffect(() => {
    const a = Animated.timing(v, { toValue: hidden ? 0 : 1, duration: hidden ? 260 : 420, easing: ease.inOut, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [hidden, v]);
  return <Animated.View pointerEvents={hidden ? 'none' : 'auto'} style={[style, { opacity: v }]}>{children}</Animated.View>;
}

// 풀스크린 페이지 — 아래에서 올라오며 나타난다(닫힐 때는 즉시).
export function SheetIn({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.timing(v, { toValue: 1, duration: reduceMotion ? 160 : 420, easing: ease.out, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [v]);
  const ty = reduceMotion ? 0 : v.interpolate({ inputRange: [0, 1], outputRange: [36, 0] });
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY: ty }] }]}>{children}</Animated.View>;
}

// 0 → 1 로 한 번 차오르는 값(진행 바·링 공용).
export function useGrow(delay = 120, duration = 900) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.timing(v, { toValue: 1, duration: reduceMotion ? 0 : duration, delay: reduceMotion ? 0 : delay, easing: ease.out, useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [v, delay, duration]);
  return v;
}
