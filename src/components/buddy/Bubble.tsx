// 말풍선 — 말이 바뀔 때마다 꼬리 끝에서 작게 접혔다가 새 말로 톡 피어난다.
//   Bubble  하늘에서 머리 위에 뜬다. 길잡이가 화면 가장자리에 있으면 말풍선만 안쪽으로 비켜난다
//   Speech  추천 리스트의 머리에서 길잡이 옆에 놓인다. 피어나기 전에도 자리를 차지하고 있어 아래의 목록이 밀리지 않는다
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Animated, Pressable, View } from 'react-native';
import type { PressableProps } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { C } from '../../theme/tokens';
import { motionReduced } from '../Motion';
import { T } from '../ui';
import { clamp } from '../welcome/layout';
import { EDGE } from './spots';

const INK = '#1c1719', TAIL_H = 12;
// 꼬리 — 한가운데 있으면 아래로 곧게, 작은 말풍선이 비켜나 있으면 길잡이 쪽으로 살짝 굽는다. tip 은 꼬리 끝의 자리
const TAILS = { mid: { w: 26, tip: 13, d: 'M0 0C6 0 8 2.6 10 7C11.6 10.8 14.4 10.8 16 7C18 2.6 20 0 26 0Z' }, side: { w: 20, tip: 19, d: 'M0 0C5 0 7 2 9 6C11 10 15 12 19 11.4C15.4 9 14 5 14.6 0Z' } } as const;

const bloom = (v: Animated.Value) => (motionReduced() ? Animated.timing(v, { toValue: 1, duration: 140, useNativeDriver: true }) : Animated.spring(v, { toValue: 1, speed: 13, bounciness: 9, useNativeDriver: true }));
const fold = (v: Animated.Value) => Animated.timing(v, { toValue: 0, duration: 150, useNativeDriver: true });
const opened = (v: Animated.Value) => ({ opacity: v.interpolate({ inputRange: [0, 0.35], outputRange: [0, 1], extrapolate: 'clamp' }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }) }] });

// say = 지금 하는 말(null 이면 말풍선을 거둔다). x = 꼬리가 가리키는 곳, w = 화면 너비
export function Bubble({ say, x, w, small, press }: { say: string | null; x: number; w: number; small: boolean; press: PressableProps }) {
  const [text, setText] = useState(say), [fit, setFit] = useState<{ text: string; w: number } | null>(null); // 글자와 그 말풍선의 너비
  const v = useRef(new Animated.Value(0)).current, wide = fit && fit.text === text ? fit.w : 0;
  useEffect(() => {
    if (say === text) { if (wide) bloom(v).start(); return; } // 접히던 중에 하던 말로 돌아왔다
    if (text === null || motionReduced()) { setText(say); return; }
    let live = true;
    fold(v).start(({ finished }) => { if (finished && live) setText(say); });
    return () => { live = false; };
  }, [say]); // eslint-disable-line react-hooks/exhaustive-deps
  // 새 말이 화면에 놓이고 너비를 잰 뒤에 피운다. 말을 바꾸면서 함께 시작하면, 화면이 늦게 바뀔 때 옛 말이 잠깐 다시 커진다.
  // 재는 사이에 할 말이 또 바뀌었으면 피우지 않는다 — 접던 것이 멈춰 옛 말이 남는다
  useLayoutEffect(() => { if (wide && say === text) bloom(v).start(); }, [fit]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!text) return null;
  const left = wide ? clamp(x - wide / 2, EDGE, w - EDGE - wide) : 0, tail = x - left, off = tail - wide / 2, bent = small && Math.abs(off) > 6, flip = bent && off < 0, t = bent ? TAILS.side : TAILS.mid;
  return (
    <View key={text} pointerEvents="box-none" onLayout={(e) => { const { width } = e.nativeEvent.layout; setFit((f) => (f && f.text === text && f.w === width ? f : { text, w: width })); }}
      style={{ position: 'absolute', bottom: 0, left, maxWidth: Math.min(w - EDGE * 2, 330), opacity: wide ? 1 : 0 }}>
      <Animated.View style={{ transformOrigin: `${tail}px 100%`, ...opened(v) }}>
        <Pressable {...press} style={{ paddingBottom: TAIL_H - 1 }}>
          <View style={{ backgroundColor: C.accent, borderRadius: small ? 18 : 22, paddingHorizontal: small ? 15 : 20, paddingTop: small ? 9 : 13, paddingBottom: small ? 10 : 14 }}>
            <T sb lineBreakStrategyIOS="hangul-word" style={{ color: INK, textAlign: 'center', letterSpacing: -0.2, ...(small ? { fontSize: 14.5, lineHeight: 20 } : { fontSize: 17, lineHeight: 24 }) }}>{text}</T>
          </View>
          <View style={{ position: 'absolute', bottom: 0, left: tail - (flip ? t.w - t.tip : t.tip), transform: [{ scaleX: flip ? -1 : 1 }] }}>
            <Svg width={t.w} height={TAIL_H}><Path d={t.d} fill={C.accent} /></Svg>
          </View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

// on 이 되면 왼쪽의 꼬리 끝에서 피어나고, 꺼지면 접힌다. 읽어 주는 글은 접혀 있어도 그대로 있다
const SIDE_TAIL = { w: 11, h: 20, top: 26, tip: 11.6 };
export function Speech({ text, on }: { text: string; on: boolean }) {
  const [shown, setShown] = useState(text), v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (on && shown === text) { bloom(v).start(); return; }
    let live = true;
    fold(v).start(({ finished }) => { if (finished && live) setShown(text); });
    return () => { live = false; };
  }, [on, text, shown, v]);
  return (
    <Animated.View style={{ transformOrigin: `${-SIDE_TAIL.w}px ${SIDE_TAIL.top + SIDE_TAIL.tip}px`, ...opened(v), backgroundColor: C.accent, borderRadius: 20, paddingHorizontal: 18, paddingVertical: 13 }}>
      <View style={{ position: 'absolute', left: 2 - SIDE_TAIL.w, top: SIDE_TAIL.top }}>
        <Svg width={SIDE_TAIL.w} height={SIDE_TAIL.h}><Path d="M11 0C10.6 6 8 8.4 1.8 10.4C0.4 10.9 0.4 12.4 1.8 12.8C7.6 14.4 10.4 16 11 20Z" fill={C.accent} /></Svg>
      </View>
      <T sb accessibilityRole="header" lineBreakStrategyIOS="hangul-word" style={{ fontSize: 16.5, lineHeight: 24, letterSpacing: -0.2, color: INK }}>{shown}</T>
    </Animated.View>
  );
}
