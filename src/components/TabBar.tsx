import { useAtlasInsets } from '../theme/useAtlasInsets';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { C } from '../theme/tokens';
import { T } from './ui';
import { AtlasTabIcon, AcctTabIcon, QuestsTabIcon, ScanTabIcon, UniverseTabIcon } from './Icons';
import { Tab, useBU } from '../state/store';
import { tr } from '../i18n';
import { ease, motionReduced } from './Motion';

const TABS: { key: Tab; label: () => string; Icon: typeof ScanTabIcon }[] = [
  { key: 'universe', label: () => tr('Universe', '우주'), Icon: UniverseTabIcon },
  { key: 'atlas', label: () => tr('Atlas', '도감'), Icon: AtlasTabIcon },
  { key: 'scan', label: () => tr('Scan', '스캔'), Icon: ScanTabIcon },
  { key: 'quests', label: () => tr('Quests', '과제'), Icon: QuestsTabIcon },
  { key: 'acct', label: () => tr('Me', '나'), Icon: AcctTabIcon },
];
const PAD = 6;

export default function TabBar() {
  const insets = useAtlasInsets();
  const { st, set } = useBU();
  const idx = Math.max(0, TABS.findIndex((t) => t.key === st.tab));
  const [inner, setInner] = useState(0);
  const seg = inner > 0 ? (inner - PAD * 2) / TABS.length : 0;

  // 선택 표시가 탭 사이를 스프링으로 미끄러진다. 아이콘 색은 표시 위치에 맞춰 교차로 바뀐다.
  const pos = useRef(new Animated.Value(idx)).current;
  useEffect(() => {
    if (motionReduced()) pos.setValue(idx);
    else Animated.spring(pos, { toValue: idx, useNativeDriver: true, damping: 19, stiffness: 210, mass: 0.9 }).start();
  }, [idx, pos]);

  // 인트로가 닫히면 아래에서 떠오른다.
  const rise = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(rise, { toValue: 1, duration: motionReduced() ? 0 : 560, delay: 160, easing: ease.out, useNativeDriver: true }).start();
  }, [rise]);

  return (
    <Animated.View pointerEvents="box-none" style={{
      position: 'absolute', bottom: 0, left: 0, right: 0, zIndex: 3, paddingBottom: insets.bottom,
      opacity: rise, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }],
    }}>
      <View
        onLayout={(e) => setInner(e.nativeEvent.layout.width)}
        style={{ marginHorizontal: 16, flexDirection: 'row', alignItems: 'center', borderRadius: 38, padding: PAD, overflow: 'hidden' }}
      >
        {/* 유리 탭바 — 뒤로 지나가는 화면을 실제로 흐리게 하고 옅은 광택만 더한다. */}
        <BlurView pointerEvents="none" intensity={38} tint="systemUltraThinMaterialDark" style={StyleSheet.absoluteFill} />
        <LinearGradient pointerEvents="none" style={StyleSheet.absoluteFill} colors={['#ffffff12', '#ffffff04']} />
        {seg > 0 && (
          <Animated.View pointerEvents="none" style={{
            position: 'absolute', top: PAD, bottom: PAD, left: PAD, width: seg, borderRadius: 30, backgroundColor: C.accent,
            transform: [{ translateX: Animated.multiply(pos, seg) }],
          }} />
        )}
        {TABS.map(({ key, label, Icon }, i) => {
          const on = st.tab === key;
          // 선택 표시가 이 탭 위에 있을수록 어두운 아이콘이 드러난다.
          const dark = pos.interpolate({ inputRange: [i - 1, i, i + 1], outputRange: [0, 1, 0], extrapolate: 'clamp' });
          const light = Animated.subtract(1, dark);
          const content = (color: string) => (
            <>
              <Icon size={21} color={color} />
              <T numberOfLines={1} adjustsFontSizeToFit sb={on} style={{ fontSize: 11, color }}>{label()}</T>
            </>
          );
          return (
            <Pressable
              key={key} accessibilityLabel={label()} accessibilityRole="tab" accessibilityState={{ selected: on }}
              onPress={() => set({ tab: key })}
              style={{ flex: 1, paddingVertical: 7, borderRadius: 30 }}
            >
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
