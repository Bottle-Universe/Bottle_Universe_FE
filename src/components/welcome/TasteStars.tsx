// 맛 별자리 — 하늘에 흩어진 열두 맛에서 셋을 고르면 점선으로 이어지고, 이어진 채 소용돌이치며 길잡이에게 모여든다.
// 별은 제자리를 지키고 빛만 달라진다. 고르면 그 별이 피어나고, 먼저 고른 별에서 선이 이어져 온다.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import Svg, { Defs, Line, LinearGradient, Path, Stop } from 'react-native-svg';
import { PICKS, TASTES, tasteColor, tasteHint, tasteName } from '../../data/tastes';
import type { Taste } from '../../data/tastes';
import { C } from '../../theme/tokens';
import { FadePresence, ease, motionReduced } from '../Motion';
import { STAR } from '../buddy/Trail';
import { T } from '../ui';
import { Glow, blend, curve, round, useLap, useSvgId } from './light';
import type { Num } from './light';
import { seeded } from './dustPath';
import { gather } from './tasteLayout';
import type { TasteLayout, XY } from './tasteLayout';

const STEPS = Array.from({ length: 33 }, (_, i) => i / 32); // 네이티브 드라이버의 보간은 곡선을 받지 못해 점으로 나눠 넘긴다
const SHADOW = { textShadowColor: C.night, textShadowRadius: 6, textShadowOffset: { width: 0, height: 0 } } as const;
const mid = (a: XY, b: XY, k: number): XY => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
const slow = Easing.inOut(Easing.quad);

// ── 선 ──
// 두 맛을 잇는 선. 어느 쪽을 먼저 골랐든 ends 의 순서가 같아, 맛 하나를 빼도 남은 선은 그대로 있다
interface Link {
  key: string; ends: [Taste, Taste];
  back: boolean; // ends 의 뒤쪽에서부터 그어진다(먼저 고른 별에서 나중에 고른 별로)
  wait: number; // 앞의 선이 그어지기를 기다리는 시간
  gone: boolean; // 맛을 빼서 스러지는 중
}
const DRAW_MS = 440;
const linksOf = (picks: Taste[]) => ([[0, 1], [1, 2], [2, 0]] as const).slice(0, [0, 0, 1, 3][picks.length]).map(([i, j]): Link => {
  const back = TASTES.indexOf(picks[i]) > TASTES.indexOf(picks[j]), ends: [Taste, Taste] = back ? [picks[j], picks[i]] : [picks[i], picks[j]];
  return { key: ends.join(), ends, back, wait: 0, gone: false };
});
// 그려 둔 선에 바뀐 맛을 반영한다. 새 선은 차례로 그어진다
export function relink(had: Link[], picks: Taste[]): Link[] {
  const now = linksOf(picks), fresh = now.filter((l) => !had.some((h) => h.key === l.key));
  return [...had.map((h) => ({ ...h, gone: !now.some((l) => l.key === h.key) })), ...fresh.map((l, i) => ({ ...l, wait: i * DRAW_MS * 0.85 }))];
}

// a·b 는 양 끝이 지나가는 길(STEPS 마다 한 점, 움직이지 않으면 한 점)이라, move 를 따라 선도 함께 돌고 줄어든다
const HAIR = 4;
const Tie = React.memo(function Tie({ id, a, b, ends, move, back, wait, gone, onGone }: {
  id: string; a: XY[]; b: XY[]; ends: [Taste, Taste]; move: Animated.Value; back: boolean; wait: number; gone: boolean; onGone: (id: string) => void;
}) {
  const tint = useSvgId('t'), draw = useRef(new Animated.Value(0)).current, seen = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const still = motionReduced(), run = Animated.timing(draw, { toValue: 1, duration: still ? 0 : DRAW_MS, delay: still ? 0 : wait, easing: slow, useNativeDriver: true });
    run.start();
    return () => run.stop();
  }, [draw, wait]);
  useEffect(() => {
    const run = Animated.timing(seen, { toValue: gone ? 0 : 1, duration: 300, easing: slow, useNativeDriver: true });
    run.start(({ finished }) => { if (finished && gone) onGone(id); });
    return () => run.stop();
  }, [seen, gone, onGone, id]);
  const { len, place } = useMemo(() => {
    let turn = 0;
    const spans = a.map((from, i) => {
      const p = mid(from, b[i], 0.07), q = mid(from, b[i], 0.93), angle = Math.atan2(q[1] - p[1], q[0] - p[0]); // 맛의 점에 닿지 않게 양 끝을 비워 둔다
      turn = i ? turn + Math.atan2(Math.sin(angle - turn), Math.cos(angle - turn)) : angle; // 한 바퀴를 넘을 때 거꾸로 돌지 않게
      return { p, turn, len: Math.hypot(q[0] - p[0], q[1] - p[1]) };
    });
    const [first] = spans, go = spans.length > 1 ? move : undefined;
    const at = (out: (s: typeof first) => number) => (go ? go.interpolate({ inputRange: STEPS, outputRange: spans.map(out) }) : out(first));
    const rotate = go ? go.interpolate({ inputRange: STEPS, outputRange: spans.map((s) => `${s.turn}rad`) }) : `${first.turn}rad`;
    return { len: first.len, place: [{ translateX: at((s) => s.p[0]) }, { translateY: at((s) => s.p[1]) }, { rotate }, { scaleX: at((s) => s.len / first.len) }] };
  }, [a, b, move]);
  const slide = (from: number) => ({ transform: [{ translateX: draw.interpolate({ inputRange: [0, 1], outputRange: [back ? -from : from, 0] }) }] });
  return (
    <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, top: -HAIR / 2, width: len, height: HAIR, opacity: seen.interpolate({ inputRange: [0, 1], outputRange: [0, 0.62] }), transformOrigin: `0px ${HAIR / 2}px`, transform: place }}>
      {/* 가림막과 선을 반대로 밀어, 선은 제자리에 있고 드러나는 끝만 나아간다 */}
      <Animated.View style={[{ width: len, height: HAIR, overflow: 'hidden' }, slide(-len)]}>
        <Animated.View style={slide(len)}>
          <Svg width={len} height={HAIR}>
            <Defs><LinearGradient id={tint} gradientUnits="userSpaceOnUse" x1={0} y1={0} x2={len} y2={0}><Stop offset={0} stopColor={tasteColor(ends[0])} /><Stop offset={1} stopColor={tasteColor(ends[1])} /></LinearGradient></Defs>
            <Line x1={0} y1={HAIR / 2} x2={len} y2={HAIR / 2} stroke={`url(#${tint})`} strokeWidth={1} strokeDasharray="2.5 4.5" />
          </Svg>
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
});

// ── 별 ──
const R = 64; // 가장 넓게 번진 빛의 반지름

// i 번째 별이 반짝이며 어두워지는 정도 — 한 바퀴에 두 번에서 네 번, 별마다 어긋나게
export const glint = (i: number) => (k: number) => 0.17 + 0.17 * Math.sin(2 * Math.PI * (k * (2 + (i % 3)) + i * 0.382));

// 고른 순간 별에서 한 번 번지는 고리
function Ripple({ on, color }: { on: boolean; color: string }) {
  const v = useRef(new Animated.Value(0)).current, was = useRef(on);
  useEffect(() => {
    if (was.current === on) return;
    was.current = on;
    if (!on || motionReduced()) return;
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: 820, easing: ease.out, useNativeDriver: true }).start(); // 도중에 빼도 마저 번지고 사라진다
  }, [v, on]);
  return (
    <Animated.View style={{ position: 'absolute', left: R - 34, top: R - 34, width: 68, height: 68, borderRadius: 34, borderWidth: 1.2, borderColor: color,
      opacity: v.interpolate({ inputRange: [0, 0.08, 1], outputRange: [0, 0.7, 0] }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.18, 1] }) }] }} />
  );
}

// 맛 하나의 별과 이름. 저마다 다른 박자로 반짝인다. path 가 여러 점이면 move 를 따라 옮겨 가고, 그동안 이름은 걷히고 반짝임은 잦아든다.
// 다른 맛을 고를 때 다시 그려지지 않게 따로 떼어 둔다 — 다시 그리면 움직이던 별이 잠깐 옛 모습으로 돌아갈 수 있다
const TasteDot = React.memo(function TasteDot({ taste, path, move, lap, hit, on, shown, choosing, onPress }: {
  taste: Taste; path: XY[]; move: Animated.Value; lap: Animated.Value; hit: { w: number; h: number };
  on: boolean; shown: number; choosing: boolean; onPress?: (t: Taste) => void;
}) {
  const i = TASTES.indexOf(taste), color = tasteColor(taste), y = hit.h * 0.39, x = hit.w / 2;
  const sel = useRef(new Animated.Value(on ? 1 : 0)).current, seen = useRef(new Animated.Value(shown)).current, touch = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = on && !motionReduced() ? Animated.spring(sel, { toValue: 1, speed: 9, bounciness: 8, useNativeDriver: true })
      : Animated.timing(sel, { toValue: on ? 1 : 0, duration: motionReduced() ? 0 : 340, easing: ease.out, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [sel, on]);
  useEffect(() => {
    const a = Animated.timing(seen, { toValue: shown, duration: motionReduced() ? 0 : 420, easing: slow, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [seen, shown]);
  const swell = (toValue: number) => { if (!motionReduced()) Animated.spring(touch, { toValue, speed: toValue ? 34 : 16, bounciness: toValue ? 0 : 9, useNativeDriver: true }).start(); };
  const place = useMemo(() => {
    const at = (k: 0 | 1) => (path.length > 1 ? move.interpolate({ inputRange: STEPS, outputRange: path.map((p) => p[k]) }) : path[0][k]);
    return [{ translateX: at(0) }, { translateY: at(1) }];
  }, [move, path]);
  const bright = useMemo(() => Animated.subtract(1, Animated.multiply(round(lap, glint(i)), move.interpolate({ inputRange: [0, 0.6], outputRange: [1, 0], extrapolate: 'clamp' }))), [lap, move, i]);
  const named = useMemo(() => move.interpolate({ inputRange: [0, 0.2], outputRange: [1, 0], extrapolate: 'clamp' }), [move]);
  const grow = (from: number) => [{ scale: sel.interpolate({ inputRange: [0, 1], outputRange: [from, 1] }) }];
  const name = (sb: boolean, opacity: Num) => (
    <Animated.View style={{ position: 'absolute', left: x - 70, width: 140, top: y + 10, alignItems: 'center', opacity }}>
      <T sb={sb} numberOfLines={1} style={{ fontSize: 14.5, lineHeight: 18, textAlign: 'center', ...SHADOW }}>{tasteName(taste)}</T>
    </Animated.View>
  );
  const as = (outputRange: number[]) => sel.interpolate({ inputRange: [0, 1], outputRange, extrapolate: 'clamp' });
  // 넓게 번진 빛이 옆에 있는 맛의 누르는 자리를 덮지 않게, 그림은 터치를 받지 않는다
  const art = (
    <View pointerEvents="none" style={{ flex: 1 }}>
      <Animated.View style={{ position: 'absolute', left: x - R, top: y - R, width: R * 2, height: R * 2, transform: [{ scale: touch.interpolate({ inputRange: [0, 1], outputRange: [1, 1.24] }) }] }}>
        <FadePresence show={on} duration={on ? 420 : 340}><Glow r={R} color={color} opacity={0.24} /></FadePresence>
        <Ripple on={on} color={color} />
        <Animated.View style={{ position: 'absolute', left: R - 30, top: R - 30, opacity: bright, transform: grow(0.6) }}><Glow r={30} color={color} opacity={0.78} /></Animated.View>
        <Animated.View style={{ position: 'absolute', left: R - 4.4, top: R - 4.4, width: 8.8, height: 8.8, borderRadius: 4.4, backgroundColor: blend(color, '#ffffff', 0.45), transform: grow(0.64) }} />
      </Animated.View>
      <Animated.View style={{ position: 'absolute', left: 0, right: 0, top: 0, opacity: named }}>{name(false, as([1, 0]))}{name(true, as([0, 1]))}</Animated.View>
    </View>
  );
  return (
    <Animated.View pointerEvents={onPress ? 'box-none' : 'none'} style={{ position: 'absolute', left: -x, top: -y, width: hit.w, height: hit.h, opacity: seen, transform: place }}>
      <Pressable accessible={choosing} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: !onPress }} accessibilityLabel={tasteName(taste)} accessibilityHint={tasteHint(taste)} disabled={!onPress}
        onPressIn={() => swell(1)} onPressOut={() => swell(0)} onPress={onPress && (() => onPress(taste))} style={{ flex: 1 }}>{art}</Pressable>
    </Animated.View>
  );
});

// 맛 고르기. flying 이 켜지면 고르지 않은 맛은 스러지고, 이어진 셋은 move(0→1)를 따라 길잡이가 있는 자리(to)로 모여든다. w 는 화면 너비
export function TasteStars({ picks, layout: L, w, to, move, flying, onToggle }: { picks: Taste[]; layout: TasteLayout; w: number; to: XY; move: Animated.Value; flying: boolean; onToggle: (t: Taste) => void }) {
  const full = picks.length === PICKS, chosen = picks.join(), lap = useLap(9600);
  const [was, setWas] = useState(chosen), [links, setLinks] = useState(() => relink([], picks));
  if (chosen !== was) { setWas(chosen); setLinks(relink(links, picks)); }
  const drop = useCallback((key: string) => setLinks((all) => all.filter((l) => l.key !== key || !l.gone)), []);
  const home = useMemo(() => Object.fromEntries(TASTES.map((t) => [t, [L.spots[t]]])) as Record<Taste, XY[]>, [L]);
  const way = useMemo(() => {
    if (!full) return home;
    const all = gather(picks.map((t) => L.spots[t]), [to[0], to[1]], w, STEPS);
    return { ...home, ...Object.fromEntries(picks.map((t, i) => [t, all.map((p) => p[i])])) };
  }, [home, L, w, to[0], to[1], chosen]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = useRef(onToggle);
  toggle.current = onToggle;
  const press = useCallback((t: Taste) => toggle.current(t), []);
  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {links.map(({ key, ends, back, wait, gone }) => {
        const at = gone ? home : way;
        return <Tie key={key} id={key} a={at[ends[0]]} b={at[ends[1]]} ends={ends} move={move} back={back} wait={wait} gone={gone} onGone={drop} />;
      })}
      {TASTES.map((t) => {
        const on = picks.includes(t);
        return <TasteDot key={t} taste={t} path={way[t]} move={move} lap={lap} hit={L.hit} on={on}
          shown={on ? 1 : flying ? 0 : full ? 0.34 : 1} choosing={!flying} onPress={!flying && (on || !full) ? press : undefined} />;
      })}
    </View>
  );
}

// 셋이 한 점에 모인 순간(v = 0→1) — 빛이 번쩍 번지고, 고른 맛의 빛깔로 별가루가 저마다 다르게 튄다. r 은 길잡이의 크기
export const BURST_MS = 900;
const dice = seeded(12);
const SPARKS = Array.from({ length: 18 }, (_, i) => {
  const star = i % 3 !== 1, from = 0.1 * dice();
  return { star, size: star ? 3.4 + 5.4 * dice() : 1.4 + 1.5 * dice(), way: i * 2.4 + dice(), far: 0.95 + 1.2 * dice(), from, ms: 0.55 + 0.35 * dice() };
});
export const TasteBurst = React.memo(function TasteBurst({ at: [x, y], r, picks, v }: { at: XY; r: number; picks: Taste[]; v: Animated.Value }) {
  const on = (inputRange: number[], outputRange: number[]) => v.interpolate({ inputRange, outputRange, extrapolate: 'clamp' });
  const out = (span: [number, number], a: number, b: number) => curve(v, span, [a, b], (k) => 1 - (1 - k) ** 3), glow = r * 2.3;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: x, top: y }}>
      <Animated.View style={{ position: 'absolute', left: -glow, top: -glow, opacity: on([0, 0.07, 0.3, 0.75], [0, 1, 0.5, 0]), transform: [{ scale: out([0, 0.85], 0.45, 1.1) }] }}><Glow r={glow} color="#fff0d8" /></Animated.View>
      {SPARKS.map(({ star, size, way, far, from, ms }, i) => {
        const color = tasteColor(picks[i % picks.length]), fly = (by: number) => out([from, from + ms], 0, by * r * far);
        return (
          <Animated.View key={i} style={{ position: 'absolute', left: -size, top: -size, width: size * 2, height: size * 2, ...(!star && { borderRadius: size, backgroundColor: color }), opacity: on([from, from + 0.05, from + ms * 0.5, from + ms], [0, 1, 0.9, 0]),
            transform: [{ translateX: fly(Math.cos(way)) }, { translateY: fly(Math.sin(way)) }, { scale: on([from, from + 0.12, from + ms], [0.4, 1, 0.3]) }] }}>
            {star && <Svg width={size * 2} height={size * 2} viewBox="-1 -1 2 2"><Path d={STAR} fill={color} /></Svg>}
          </Animated.View>
        );
      })}
    </View>
  );
});
