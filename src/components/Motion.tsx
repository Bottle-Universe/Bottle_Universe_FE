// 공용 모션 — 모두 RN Animated(네이티브 드라이버)로 처리해 3D 렌더링과 프레임을 다투지 않게 한다.
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Dimensions, Easing, Keyboard, LayoutAnimation, Platform, Pressable, StyleSheet, View } from 'react-native';
import type { KeyboardEvent, LayoutChangeEvent, PressableProps, StyleProp, ViewStyle } from 'react-native';

export const ease = {
  out: Easing.bezier(0.22, 1, 0.36, 1), // 부드럽게 멈추는 기본 곡선
  inOut: Easing.bezier(0.65, 0, 0.35, 1),
};

// 시스템 '동작 줄이기'가 켜져 있으면 이동 없이 페이드만 짧게 한다.
let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled?.().then((v) => { reduceMotion = !!v; }).catch(() => {});
AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v) => { reduceMotion = !!v; });
export const motionReduced = () => reduceMotion;

// 새로 놓인 화면이 한 번 다 그려진 다음에 움직이기 시작한다. 큰 화면을 처음 그리거나 키보드를 부르는 동안에는 움직임도 멈춰서, 바로 시작하면 앞부분을 건너뛰고 뚝 나타난다.
// 다 그렸는지는 그리는 쪽에서 빈 움직임을 하나 돌려 보고 안다. requestAnimationFrame 은 그리는 일과 따로 돌아, 아직 그리는 중에도 온다.
// 그전까지는 눈에 띄지 않을 만큼만 흐리게 둔다(FAINT). 완전히 투명하면 그리는 일이 움직임이 시작된 뒤로 미뤄진다
export const FAINT = 0.004;
export function afterDraw(run: () => void) {
  const beat = Animated.timing(new Animated.Value(0), { toValue: 1, duration: 1, useNativeDriver: true });
  beat.start(({ finished }) => { if (finished) run(); });
  return () => beat.stop();
}
// 그렇게 시작하는 움직임 하나. 돌려주는 것은 멈추는 함수라 useEffect 에서 그대로 돌려주면 된다
export function play(a: Animated.CompositeAnimation, done?: () => void) {
  const drop = afterDraw(() => a.start(({ finished }) => { if (finished) done?.(); }));
  return () => { drop(); a.stop(); };
}

// 키보드가 올라오면 화면 아래에 놓인 것(온보딩의 버튼, 지구본의 나라 시트)도 그 위로 들어 올린다. 배치는 두고 그림만 옮겨, 떠오르는 중인 것도 늦지 않게 따라간다.
// rest = 평소 그 아래의 여백, on = 올릴 것이 놓여 있는지. onLayout 은 화면을 채우는 뷰에 단다 — 키보드가 뜨면 창이 줄어드는 기기(Android)에서는 줄어든 만큼 덜 올린다
export function useKeyboardLift(rest: number, gap = 16, on = true) {
  const lift = useRef(new Animated.Value(0)).current, height = useRef(0), shown = useRef<KeyboardEvent | null>(null);
  const follow = useCallback((e: KeyboardEvent | null) => {
    shown.current = e;
    const top = e?.endCoordinates.screenY ?? 0, up = on && top > 0 ? Math.max(0, height.current - top + gap - rest) : 0;
    Animated.timing(lift, { toValue: -up, duration: reduceMotion ? 0 : e?.duration || 250, easing: ease.out, useNativeDriver: true }).start();
  }, [lift, rest, gap, on]);
  useEffect(() => {
    const at = Platform.OS === 'ios' ? 'Will' : 'Did';
    const subs = [Keyboard.addListener(`keyboard${at}Show`, follow), Keyboard.addListener(`keyboard${at}Hide`, () => follow(null))];
    return () => subs.forEach((x) => x.remove());
  }, [follow]);
  const onLayout = useCallback((e: LayoutChangeEvent) => { height.current = e.nativeEvent.layout.height; if (shown.current) follow(shown.current); }, [follow]);
  return { lift, onLayout };
}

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

// 누르는 동안 살짝 줄었다가 스프링으로 돌아오는 크기. 동작 줄이기가 켜져 있으면 줄어드는 대신 살짝 흐려진다(fade)
export function useSquish(scaleTo: number) {
  const scale = useRef(new Animated.Value(1)).current, fade = useRef(new Animated.Value(1)).current;
  const to = (down: boolean) => (reduceMotion
    ? Animated.timing(fade, { toValue: down ? 0.6 : 1, duration: 90, useNativeDriver: true })
    : Animated.spring(scale, { toValue: down ? scaleTo : 1, useNativeDriver: true, speed: 40, bounciness: down ? 0 : 7 })).start();
  return { scale, fade, down: () => to(true), up: () => to(false) };
}

// 눌렀을 때 살짝 줄어들었다 스프링으로 돌아오는 Pressable. hold 는 바깥의 누르는 자리에 주는 모양(칸을 고르게 나눌 때)
export function PressScale({ children, style, hold, scaleTo = 0.97, ...rest }: Omit<PressableProps, 'style' | 'children'> & {
  children: React.ReactNode; style?: StyleProp<ViewStyle>; hold?: StyleProp<ViewStyle>; scaleTo?: number;
}) {
  const { scale, fade, down, up } = useSquish(scaleTo);
  return (
    <Pressable {...rest} style={hold} onPressIn={(e) => { down(); rest.onPressIn?.(e); }} onPressOut={(e) => { up(); rest.onPressOut?.(e); }}>
      <Animated.View style={[reduceMotion && { opacity: fade }, style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

// 모양과 배치를 한 겹에 그대로 주는 눌림 버튼 — PressScale 은 안쪽 한 겹만 줄여, 늘어나거나 자리를 잡아야 하는 버튼에는 맞지 않는다.
// dim 은 물러나 있는 버튼(지금 쓸 수 없거나, 옆의 것을 골랐을 때) — 서서히 흐려졌다가 다시 또렷해진다
const ScalingPressable = Animated.createAnimatedComponent(Pressable);
export function Press({ children, style, scaleTo = 0.96, dim = false, onPressIn, onPressOut, ...rest }: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle>; scaleTo?: number; dim?: boolean }) {
  const { scale, fade, down, up } = useSquish(scaleTo), o = useRef(new Animated.Value(dim ? DIM : 1)).current, [both] = useState(() => Animated.multiply(o, fade)), was = useRef(dim);
  useEffect(() => {
    if (was.current === dim) return;
    was.current = dim;
    const a = Animated.timing(o, { toValue: dim ? DIM : 1, duration: 180, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [dim, o]);
  return (
    <ScalingPressable {...rest} onPressIn={(e) => { down(); onPressIn?.(e); }} onPressOut={(e) => { up(); onPressOut?.(e); }} style={[style, { opacity: reduceMotion ? both : o, transform: [{ scale }] }]}>
      {children}
    </ScalingPressable>
  );
}

const DIM = 0.45;

// 켜지는 순간 통 튀는 것(하트, 별). 꺼질 때와 처음 놓일 때는 가만히 있는다
export function Pop({ on, children }: { on: boolean; children: React.ReactNode }) {
  const s = useRef(new Animated.Value(1)).current, was = useRef(on);
  useEffect(() => {
    if (was.current === on) return;
    was.current = on;
    if (!on || reduceMotion) return;
    s.setValue(0.6);
    const a = Animated.spring(s, { toValue: 1, speed: 26, bounciness: 14, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [on, s]);
  return <Animated.View style={{ transform: [{ scale: s }] }}>{children}</Animated.View>;
}

// 두 모습(켬·끔, 고름·안 고름) 사이를 서서히 넘어간다 — 배경색과 글자색이 뚝 바뀌지 않게. 넘어가는 동안만 두 모습을 겹쳐 두고, 끝나면 지금 모습만 남긴다.
// children 은 값을 받아 그 모습을 그린다. 크기는 지금 모습을 따른다.
// 모습마다 제 겹과 제 값을 갖는다. 놓여 있던 겹에 새 값(0)을 이으면 값이 그림보다 먼저 닿아, 큰 화면이 함께 바뀔 때 한 순간 비어 보인다
export function Tone<V extends string | number | boolean>({ on, ms = 180, style, children }: { on: V; ms?: number; style?: StyleProp<ViewStyle>; children: (on: V) => React.ReactNode }) {
  const [looks, setLooks] = useState<{ key: number; on: V; v: Animated.Value }[]>(() => [{ key: 0, on, v: new Animated.Value(1) }]), now = looks[looks.length - 1];
  if (now.on !== on) setLooks([...looks, { key: now.key + 1, on, v: new Animated.Value(0) }]); // 그리는 중에 바로 맞춘다 — 앞의 모습이 한 번 더 그려지지 않게
  useEffect(() => {
    if (!now.key) return;
    const a = Animated.parallel(looks.map((l) => Animated.timing(l.v, { toValue: l === now ? 1 : 0, duration: reduceMotion ? 90 : ms, easing: Easing.inOut(Easing.quad), useNativeDriver: true })));
    a.start(({ finished }) => { if (finished) setLooks((all) => all.filter((l) => l.key >= now.key)); });
    return () => a.stop();
  }, [now.key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={style}>
      {looks.map((l) => (l === now ? <Animated.View key={l.key} style={{ opacity: l.v }}>{children(l.on)}</Animated.View> : (
        <Animated.View key={l.key} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { opacity: l.v }]}>{children(l.on)}</Animated.View>
      )))}
    </View>
  );
}

// 물러나는 중인 것의 안쪽인지(바깥의 바깥이 물러나도 그렇다) — 시트는 판만 따로 내려가고(Panel), 화면은 마지막 상태를 붙잡아 두고(store 의 Still), 소리와 뒤로가기는 바로 멈춘다
export const Leaving = createContext(false);

// 보여 줄 것이 바뀌면 앞의 것은 마지막 모습 그대로 물러나고 새것이 떠오른다. id 가 null 이면 물러나기만 한다(시트·카드·알림).
// dy 는 떠오르는 거리, sink 는 물러나며 내려가는 거리, wait 은 앞의 것이 비켜날 때까지 기다리는 시간. 스스로 나타나는 것은 enter 를 꺼서 사라질 때만 맡긴다.
// sheet 는 아래에서 올라오는 시트 — 이 겹은 가만히 있고, 안쪽의 막(Veil)과 판(Panel)이 다 물러날 때까지만 붙들고 있는다.
// modal 은 같은 자리에 깔린 것을 모두 덮는 것 — 떠 있는 동안 VoiceOver 가 뒤의 것을 읽지 않는다. covered 는 거꾸로 다른 것에 덮여 있는 동안
interface SwapLook { style?: StyleProp<ViewStyle>; dy?: number; sink?: number; ms?: number; out?: number; wait?: number; enter?: boolean; sheet?: boolean; modal?: boolean; covered?: boolean; through?: boolean; onLayout?: (e: LayoutChangeEvent) => void }
export function Swap({ id, children, ...look }: SwapLook & { id: string | number | null; children: React.ReactNode }) {
  const [layers, setLayers] = useState<{ key: number; id: string | number; leaving: boolean }[]>(() => (id == null ? [] : [{ key: 0, id, leaving: false }]));
  const last = useRef(new Map<number, React.ReactNode>()).current, count = useRef(0);
  const here = layers.find((l) => !l.leaving);
  let shown = layers;
  if ((here?.id ?? null) !== id) {
    shown = layers.map((l) => (l.leaving ? l : { ...l, leaving: true }));
    if (id != null) shown.push({ key: ++count.current, id, leaving: false });
    setLayers(shown);
  }
  for (const l of shown) if (!l.leaving) last.set(l.key, children); // 물러나는 동안 보여 줄 마지막 모습
  const gone = useCallback((key: number) => { last.delete(key); setLayers((all) => all.filter((l) => l.key !== key)); }, [last]);
  return <>{shown.map((l) => <SwapLayer key={l.key} {...look} name={l.key} leaving={l.leaving} onGone={gone}>{last.get(l.key)}</SwapLayer>)}</>;
}
// 나타나고 물러나는 한 장. covered 는 다른 것에 가려져 있는 동안 — 누르거나 읽을 수 없다. onIn 은 다 나타났을 때, onGone 은 다 물러났을 때
export function SwapLayer({ name, leaving, covered = false, onIn, onGone, children, style, dy = 16, sink = 10, ms = 300, wait = 0, sheet = false, modal = false, out = sheet ? SHEET_OUT : 180, enter = true, through, onLayout }: SwapLook & {
  name: number; leaving: boolean; onIn?: (key: number) => void; onGone: (key: number) => void; children: React.ReactNode;
}) {
  const come = useRef(new Animated.Value(enter ? 0 : 1)).current, stay = useRef(new Animated.Value(1)).current, asleep = leaving || covered, outer = useContext(Leaving);
  useEffect(() => {
    if (!enter) { onIn?.(name); return; }
    return play(Animated.timing(come, { toValue: 1, duration: reduceMotion ? 140 : ms, delay: wait, easing: ease.out, useNativeDriver: true }), () => onIn?.(name));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!leaving) return;
    const a = Animated.timing(stay, { toValue: 0, duration: reduceMotion ? 110 : out, easing: Easing.out(Easing.quad), useNativeDriver: true });
    a.start(({ finished }) => { if (finished) onGone(name); });
    return () => a.stop();
  }, [leaving]); // eslint-disable-line react-hooks/exhaustive-deps
  const move = reduceMotion ? 0 : Animated.add(come.interpolate({ inputRange: [0, 1], outputRange: [dy, 0] }), stay.interpolate({ inputRange: [0, 1], outputRange: [sink, 0] }));
  return (
    <Animated.View pointerEvents={asleep ? 'none' : through ? 'box-none' : 'auto'} accessibilityElementsHidden={asleep} importantForAccessibility={asleep ? 'no-hide-descendants' : 'auto'} accessibilityViewIsModal={modal && !asleep}
      onLayout={leaving ? undefined : onLayout} style={[style, !sheet && { opacity: Animated.multiply(come.interpolate({ inputRange: [0, 1], outputRange: [FAINT, 1] }), stay), transform: [{ translateY: move }] }]}>
      <Leaving.Provider value={leaving || outer}>{children}</Leaving.Provider>
    </Animated.View>
  );
}

// 아래에서 올라오는 시트. 어두운 막(Veil)은 제자리에서 짙어졌다 옅어지고, 판(Panel)은 비치지 않은 채 화면 아래에서 밀려 올라왔다 내려간다.
// 판까지 서서히 나타나면 뒤의 글자와 겹쳐 보인다
const SHEET_IN = 420, SHEET_OUT = 250;
export function Veil({ color, onPress, label }: { color: string; onPress?: () => void; label?: string }) {
  const leaving = useContext(Leaving), v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.timing(v, { toValue: leaving ? 0 : 1, duration: leaving ? SHEET_OUT : 260, easing: Easing.out(Easing.quad), useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [leaving, v]);
  return (
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: color, opacity: v }]}>
      {!!onPress && <Pressable onPress={onPress} accessible={!!label} accessibilityLabel={label} style={{ flex: 1 }} />}
    </Animated.View>
  );
}
export function Panel({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const leaving = useContext(Leaving), v = useRef(new Animated.Value(0)).current;
  const [h, setH] = useState(0), placed = h > 0; // 높이를 알기 전에는 화면 밖에 둔다
  useEffect(() => {
    if (!placed && !leaving) return;
    const a = Animated.timing(v, { toValue: leaving ? 0 : 1, duration: reduceMotion ? 140 : leaving ? SHEET_OUT : SHEET_IN, easing: leaving ? Easing.in(Easing.quad) : ease.out, useNativeDriver: true });
    if (!leaving) return play(a);
    a.start();
    return () => a.stop();
  }, [leaving, placed, v]);
  return (
    <Animated.View onLayout={(e) => { const next = e.nativeEvent.layout.height; if (!leaving) setH(next); }}
      style={[style, reduceMotion ? { opacity: v } : { transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [h || Dimensions.get('window').height, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

// 바로 다음에 그릴 배치 변화를 한 번에 잇는다 — 새로 놓이는 것은 서서히 나타나고, 밀려나는 것은 미끄러진다. 상태를 바꾸기 바로 앞에 부른다
export function smoothNext(duration = 300) {
  if (reduceMotion) return;
  LayoutAnimation.configureNext({
    duration,
    update: { type: LayoutAnimation.Types.easeInEaseOut },
    create: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
  });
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

// 언마운트하지 않고 잠시 거뒀다가 되돌린다(뒤에 깔린 화면의 글자와 버튼을 치울 때, 제목 자리에 검색 칸이 들어올 때). enter 는 처음 놓일 때도 서서히 나타나게, through 는 빈자리를 누르면 뒤에서 받게
export function Hideable({ hidden, children, style, out = 260, back = 420, enter, through }: { hidden: boolean; children: React.ReactNode; style?: StyleProp<ViewStyle>; out?: number; back?: number; enter?: boolean; through?: boolean }) {
  const v = useRef(new Animated.Value(hidden || enter ? 0 : 1)).current;
  useEffect(() => play(Animated.timing(v, { toValue: hidden ? 0 : 1, duration: hidden ? out : back, easing: ease.inOut, useNativeDriver: true })), [hidden, v]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Animated.View pointerEvents={hidden ? 'none' : through ? 'box-none' : 'auto'} accessibilityElementsHidden={hidden} importantForAccessibility={hidden ? 'no-hide-descendants' : 'auto'} style={[style, { opacity: v }]}>{children}</Animated.View>
  );
}

// 0 → 1 로 한 번 차오르는 값(링·그래프 공용). native 는 크기나 위치에만 쓸 때 — 선의 길이처럼 그림 속 값은 네이티브로 움직이지 못한다. on 이 켜질 때까지는 비워 둔다
export function useGrow(delay = 120, duration = 900, native = false, on = true) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!on) return;
    const a = Animated.timing(v, { toValue: 1, duration: reduceMotion ? 0 : duration, delay: reduceMotion ? 0 : delay, easing: ease.out, useNativeDriver: native });
    a.start();
    return () => a.stop();
  }, [v, delay, duration, native, on]);
  return v;
}

// 바닥에서 자라나는 세로 막대들 — 높이 h 인 한 줄을 통째로 늘여 올린다
export function Sprout({ h, delay = 200, style, children }: { h: number; delay?: number; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const v = useGrow(delay, 720, true);
  return <Animated.View style={[{ height: h }, style, { transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [h / 2, 0] }) }, { scaleY: v }] }]}>{children}</Animated.View>;
}
