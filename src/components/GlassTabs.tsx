// 유리 탭 바 — 화면 아래에 떠 있는 탭. 가운데 하나(round)는 이름 없이 둥근 버튼으로 돋보이게 둔다.
import { useAtlasInsets } from '../theme/useAtlasInsets';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { C } from '../theme/tokens';
import { T } from './ui';
import type { ScanTabIcon } from './Icons';
import { FadePresence, ease, motionReduced } from './Motion';

// 유리 바탕 — 뒤로 지나가는 화면을 실제로 흐리게 하고 옅은 광택만 더한다. 모서리는 부모가 자른다(overflow: 'hidden')
export const Glass = () => (
  <>
    <BlurView pointerEvents="none" intensity={38} tint="systemUltraThinMaterialDark" style={StyleSheet.absoluteFill} />
    <LinearGradient pointerEvents="none" style={StyleSheet.absoluteFill} colors={['#ffffff12', '#ffffff04']} />
  </>
);

export interface GlassTab<K extends string> { key: K; label: string; Icon: typeof ScanTabIcon; round?: boolean }
const PAD = 6, ROUND = 48;
const WARM = ['#fff4e6', '#f1b194'] as const;

export default function GlassTabs<K extends string>({ tabs, value, onChange }: { tabs: GlassTab<K>[]; value: K; onChange: (key: K) => void }) {
  const insets = useAtlasInsets();
  const idx = Math.max(0, tabs.findIndex((t) => t.key === value)), mid = tabs.findIndex((t) => t.round);
  const [inner, setInner] = useState(0);
  const seg = inner > 0 ? (inner - PAD * 2) / tabs.length : 0;

  // 선택 표시가 탭 사이를 스프링으로 미끄러진다. 아이콘 색은 표시 위치에 맞춰 교차로 바뀐다.
  const pos = useRef(new Animated.Value(idx)).current;
  useEffect(() => {
    if (motionReduced()) pos.setValue(idx);
    else Animated.spring(pos, { toValue: idx, useNativeDriver: true, damping: 19, stiffness: 210, mass: 0.9 }).start();
  }, [idx, pos]);
  // 둥근 버튼 뒤로 지나갈 때는 옅어진다 — 버튼의 색과 겹쳐 지저분해 보이지 않게
  const pill = useMemo(() => (mid < 0 ? 1 : pos.interpolate({ inputRange: [mid - 0.75, mid - 0.3, mid + 0.3, mid + 0.75], outputRange: [1, 0, 0, 1], extrapolate: 'clamp' })), [pos, mid]);

  // 처음 나타날 때 아래에서 떠오른다.
  const rise = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(rise, { toValue: 1, duration: motionReduced() ? 0 : 560, delay: 160, easing: ease.out, useNativeDriver: true }).start();
  }, [rise]);

  return (
    <Animated.View pointerEvents="box-none" style={{
      position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 3, paddingBottom: insets.bottom, paddingHorizontal: 16, alignItems: 'center',
      opacity: rise, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }],
    }}>
      <View
        onLayout={(e) => setInner(e.nativeEvent.layout.width)}
        style={{ width: '100%', flexDirection: 'row', alignItems: 'center', borderRadius: 38, padding: PAD, overflow: 'hidden' }}
      >
        <Glass />
        {seg > 0 && (
          <Animated.View pointerEvents="none" style={{
            position: 'absolute', top: PAD, bottom: PAD, left: PAD, width: seg, borderRadius: 30, backgroundColor: C.accent, opacity: pill,
            transform: [{ translateX: Animated.multiply(pos, seg) }],
          }} />
        )}
        {tabs.map(({ key, label, Icon, round }, i) => {
          const on = value === key;
          const button = { accessibilityLabel: label, accessibilityRole: 'tab', accessibilityState: { selected: on }, onPress: () => onChange(key) } as const;
          if (round) return <Pressable key={key} {...button} style={{ flex: 1, alignItems: 'center' }}>{({ pressed }) => <Round Icon={Icon} on={on} pressed={pressed} />}</Pressable>;
          // 선택 표시가 이 탭 위에 있을수록 고른 색의 아이콘이 드러난다.
          const dark = pos.interpolate({ inputRange: [i - 1, i, i + 1], outputRange: [0, 1, 0], extrapolate: 'clamp' });
          const light = Animated.subtract(1, dark);
          const content = (color: string) => (
            <>
              <Icon size={21} color={color} />
              <T numberOfLines={1} adjustsFontSizeToFit sb={on} style={{ fontSize: 11, color }}>{label}</T>
            </>
          );
          return (
            <Pressable key={key} {...button} style={{ flex: 1, paddingVertical: 7, borderRadius: 30 }}>
              {({ pressed }) => (
                <View style={{ transform: [{ scale: pressed ? 0.92 : 1 }] }}>
                  <Animated.View style={{ alignItems: 'center', gap: 3, opacity: light }}>{content(C.text)}</Animated.View>
                  <Animated.View style={[StyleSheet.absoluteFill, { alignItems: 'center', gap: 3, opacity: dark }]}>{content(C.night)}</Animated.View>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>
    </Animated.View>
  );
}

// 살구빛 둥근 버튼 — 고르면 둘레에 얇은 고리가 켜진다
function Round({ Icon, on, pressed }: { Icon: typeof ScanTabIcon; on: boolean; pressed: boolean }) {
  return (
    <View style={{ width: ROUND, height: ROUND, borderRadius: ROUND / 2, shadowColor: WARM[1], shadowOpacity: 0.32, shadowRadius: 11, shadowOffset: { width: 0, height: 0 }, transform: [{ scale: pressed ? 0.94 : 1 }] }}>
      <LinearGradient colors={WARM} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={{ flex: 1, borderRadius: ROUND / 2, alignItems: 'center', justifyContent: 'center' }}>
        <Icon size={ROUND * 0.43} color={C.night} />
      </LinearGradient>
      <FadePresence show={on} duration={200} through style={{ position: 'absolute', left: -4, right: -4, top: -4, bottom: -4 }}>
        <View pointerEvents="none" style={{ flex: 1, borderRadius: ROUND / 2 + 4, borderWidth: 1.5, borderColor: C.accent }} />
      </FadePresence>
    </View>
  );
}
