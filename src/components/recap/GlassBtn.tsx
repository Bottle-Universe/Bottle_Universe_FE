// 유리 버튼 — 움직이는 영상 위에 떠 있다. 뒤로 지나가는 빛이 흐릿하게 비치고, 가장자리는 위에서 빛을 받은 것처럼 밝다
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { C } from '../../theme/tokens';
import type { ShareIcon } from '../Icons';
import { PressScale, Tone } from '../Motion';
import { T } from '../ui';

export const GLASS_H = 52;

export function GlassBtn({ label, Icon, disabled = false, onPress }: { label: string; Icon: typeof ShareIcon; disabled?: boolean; onPress: () => void }) {
  return (
    <PressScale accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} scaleTo={0.95} hold={{ flex: 1 }} style={s.pill}>
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, s.glass]}>
        <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
        <LinearGradient colors={['rgba(255,255,255,0.18)', 'rgba(255,255,255,0.04)', 'rgba(255,255,255,0.1)']} locations={[0, 0.48, 1]} style={StyleSheet.absoluteFill} />
        <View style={[StyleSheet.absoluteFill, s.rim]} />
      </View>
      {/* 쓸 수 없을 때는 글자만 흐리게 한다 — 유리까지 흐리게 하면 뒤가 비치지 않는다 */}
      <Tone on={disabled}>{(off) => <View style={[s.words, off && { opacity: 0.55 }]}><Icon size={19} color={C.text} /><T sb numberOfLines={1} maxFontSizeMultiplier={1.3} style={{ fontSize: 16 }}>{label}</T></View>}</Tone>
    </PressScale>
  );
}
const s = StyleSheet.create({
  pill: { height: GLASS_H, borderRadius: GLASS_H / 2, alignItems: 'center', justifyContent: 'center', boxShadow: '0px 10px 26px rgba(0,0,0,0.26)' },
  glass: { borderRadius: GLASS_H / 2, overflow: 'hidden' },
  rim: { borderRadius: GLASS_H / 2, boxShadow: 'inset 0px 1px 0.6px rgba(255,255,255,0.6), inset 0px -1px 0.6px rgba(255,255,255,0.24), inset 0px 0px 12px rgba(255,255,255,0.1)' },
  words: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
