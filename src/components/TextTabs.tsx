// 글자 탭 — 한 화면을 몇 갈래로 나눈다. 탐색의 추천·입문, 기록의 도감·달력·리뷰·관심.
// 떠 있는 버튼 대신 글자에 밑줄만 긋는다. 밑줄은 고른 글자 아래로 미끄러져 옮겨 가며 그 너비가 된다.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, View } from 'react-native';
import type { LayoutRectangle } from 'react-native';
import { C, ink } from '../theme/tokens';
import { Tone, motionReduced } from './Motion';
import { T } from './ui';

export function TextTabs<K extends string>({ items, value, onChange }: { items: readonly (readonly [key: K, label: string])[]; value: K; onChange: (key: K) => void }) {
  const at = Math.max(0, items.findIndex(([k]) => k === value)), v = useRef(new Animated.Value(at)).current, [spots, setSpots] = useState<Partial<Record<K, LayoutRectangle>>>({});
  useEffect(() => {
    if (motionReduced()) { v.setValue(at); return; }
    const a = Animated.spring(v, { toValue: at, speed: 20, bounciness: 3, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [at, v]);
  const place = items.flatMap(([k]) => spots[k] ?? []), across = (of: (r: LayoutRectangle) => number) => v.interpolate({ inputRange: items.map((_, i) => i), outputRange: place.map(of) });
  return (
    <View style={{ marginTop: 6 }}>
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 1, backgroundColor: ink(10) }} />
      {/* 글자를 크게 키워 한 줄에 다 들어가지 않으면 옆으로 밀어 본다 */}
      <ScrollView horizontal alwaysBounceHorizontal={false} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" accessibilityRole="tablist" contentContainerStyle={{ gap: 24 }}>
        {items.map(([k, label]) => (
          <Pressable key={k} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: k === value }} hitSlop={{ left: 10, right: 10 }} onPress={() => { if (k !== value) onChange(k); }}
            onLayout={(e) => { const { layout } = e.nativeEvent; setSpots((had) => ({ ...had, [k]: layout })); }} style={{ paddingTop: 10, paddingBottom: 15 }}>
            <Tone on={k === value}>{(on) => <T sb style={{ fontSize: 17, letterSpacing: -0.3, color: on ? C.text : ink(52) }}>{label}</T>}</Tone>
          </Pressable>
        ))}
        {items.length > 1 && place.length === items.length && (
          <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, bottom: 0, width: 1, height: 2, backgroundColor: C.accent, transform: [{ translateX: across((r) => r.x + r.width / 2 - 0.5) }, { scaleX: across((r) => r.width) }] }} />
        )}
      </ScrollView>
    </View>
  );
}
