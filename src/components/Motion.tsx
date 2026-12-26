// 공용 모션 — 모두 RN Animated(네이티브 드라이버)로 처리해 3D 렌더링과 프레임을 다투지 않게 한다.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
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

// 큰 화면이 놓이고 그려지는 동안에는 네이티브 애니메이션도 멈춘다. 바로 시작하면 첫머리를 건너뛰고 번쩍 나타나, 조금 기다렸다 시작한다
export const SHEET_WAIT_MS = 40;
const SHEET_OUT_MS = 240;
// 나갈 때도 이어지는 풀스크린 페이지 — SheetIn 처럼 올라오고, 닫으면 살짝 내려앉으며 사라진다.
// top 은 이 페이지가 맨 위에 보이는 동안 켠다. 위에 다른 페이지가 덮인 채 함께 닫힐 때는 바로 치워, 가려져 있던 화면이 비치지 않게 한다.
export function SheetPresence({ show, top, children, style }: { show: boolean; top: boolean; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const [mounted, setMounted] = useState(show);
  const v = useRef(new Animated.Value(0)).current, wasTop = useRef(top);
  if (show && !mounted) setMounted(true);
  useLayoutEffect(() => {
    if (!show && !wasTop.current) { v.setValue(0); setMounted(false); return; }
    const a = Animated.timing(v, { toValue: show ? 1 : 0, duration: reduceMotion ? 160 : show ? 420 : SHEET_OUT_MS, delay: show ? SHEET_WAIT_MS : 0, easing: show ? ease.out : ease.inOut, useNativeDriver: true });
    a.start(({ finished }) => { if (finished && !show) setMounted(false); });
    return () => a.stop();
  }, [show, v]);
  useLayoutEffect(() => { wasTop.current = top; }, [top]);
  if (!mounted) return null;
  const ty = reduceMotion ? 0 : v.interpolate({ inputRange: [0, 1], outputRange: [36, 0] });
  return (
    <View pointerEvents={show ? 'auto' : 'none'} style={style}>
      <Animated.View style={{ flex: 1, opacity: v, transform: [{ translateY: ty }] }}>{children}</Animated.View>
    </View>
  );
}

// 0에서 목표값까지 숫자가 올라간다.
export function useCountUp(target: number, duration = 900) {
  const [n, setN] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (reduceMotion || target === from.current) { from.current = target; setN(target); return; }
    const v = new Animated.Value(from.current);
    const id = v.addListener(({ value }) => setN(Math.round(value)));
    const a = Animated.timing(v, { toValue: target, duration, easing: ease.out, useNativeDriver: false });
    a.start(() => { from.current = target; });
    return () => { a.stop(); v.removeListener(id); from.current = target; };
  }, [target, duration]);
  return n;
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
