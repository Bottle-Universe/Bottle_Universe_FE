// 온보딩 글과 입력 — 바다 위에 놓이는 것들
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Keyboard, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import type { KeyboardEvent, LayoutChangeEvent, StyleProp, TextProps, TextStyle } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { C, brand } from '../../theme/tokens';
import { ease, motionReduced } from '../Motion';
import { T } from '../ui';
import { Glow, curve, useSway } from './light';
import { SCATTER_MS } from './dustPath';
import type { WelcomeLayout } from './layout';
import { tr } from '../../i18n';

// 웹에서 입력칸을 고를 때 생기는 파란 테두리를 없앤다(커서로 충분히 보인다)
export const NO_RING = Platform.OS === 'web' ? ({ outlineStyle: 'none', caretColor: C.gold } as object) : null;
const HALO = { textShadowColor: 'rgba(6,7,11,0.95)', textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 16 } as const;

export function Serif({ size, line, style, ...rest }: TextProps & { size: number; line?: number; style?: StyleProp<TextStyle> }) {
  return <T {...rest} style={[{ fontFamily: brand.serif, fontSize: size, lineHeight: line ?? Math.round(size * 1.5), letterSpacing: -0.2, ...HALO }, style]} />;
}
export function Soft({ style, ...rest }: TextProps & { style?: StyleProp<TextStyle> }) {
  return <T {...rest} style={[{ fontSize: 15, lineHeight: 23, color: C.muted, ...HALO }, style]} />;
}

// 화면 위쪽의 작은 글자 버튼(이전·건너뛰기·취소)
export function TopLink({ label, hint, side, top, onPress, disabled }: { label: string; hint?: string; side: 'left' | 'right'; top: number; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={hint ?? label} disabled={disabled} onPress={onPress} hitSlop={8}
      style={({ pressed }) => ({ position: 'absolute', top: top - 6, [side]: 14, minWidth: 44, minHeight: 44, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : pressed ? 0.55 : 1 })}>
      <T style={{ fontSize: hint ? 22 : 15, lineHeight: hint ? 26 : 20, color: C.neutral400 }}>{label}</T>
    </Pressable>
  );
}

// 키보드가 올라오면 버튼도 그 위로 들어 올린다. 배치는 두고 그림만 옮겨, 떠오르는 중인 버튼도 늦지 않게 따라간다.
// rest = 평소 버튼 아래의 여백. onLayout 은 화면을 채우는 바깥 뷰에 단다 — 키보드가 뜨면 창이 줄어드는 기기(Android)에서는 줄어든 만큼 덜 올린다
export function useKeyboardLift(rest: number, gap = 16) {
  const lift = useRef(new Animated.Value(0)).current, height = useRef(0), shown = useRef<KeyboardEvent | null>(null);
  const follow = useCallback((e: KeyboardEvent | null) => {
    shown.current = e;
    const top = e?.endCoordinates.screenY ?? 0, up = top > 0 ? Math.max(0, height.current - top + gap - rest) : 0;
    Animated.timing(lift, { toValue: -up, duration: motionReduced() ? 0 : e?.duration || 250, easing: ease.out, useNativeDriver: true }).start();
  }, [lift, rest, gap]);
  useEffect(() => {
    const at = Platform.OS === 'ios' ? 'Will' : 'Did';
    const subs = [Keyboard.addListener(`keyboard${at}Show`, follow), Keyboard.addListener(`keyboard${at}Hide`, () => follow(null))];
    return () => subs.forEach((x) => x.remove());
  }, [follow]);
  const onLayout = useCallback((e: LayoutChangeEvent) => { height.current = e.nativeEvent.layout.height; if (shown.current) follow(shown.current); }, [follow]);
  return { lift, onLayout };
}

// ── 이름 ──
export const RISE_MS = 950; // 질문이 이름 쓸 자리를 내주고 위로 물러나는 시간
const tail = () => tr('’s universe', '의 우주'), someone = () => tr('Someone', '누군가');
const TAIL = 'rgba(255,255,255,0.8)', HINT = 'rgba(255,209,156,0.82)';
export interface NameBox { x: number; w: number; size: number }

const nameText = (size: number, line: number): TextStyle => ({ fontFamily: brand.serif, fontSize: size, lineHeight: line, height: line, letterSpacing: 0, ...(Platform.OS === 'android' ? { includeFontPadding: false } : null) });
// iOS 입력칸은 줄 높이를 주면 글자가 아래로 처지고 받침이 잘린다. 네이티브에서는 줄 높이 없이 같은 높이의 칸 한가운데에 놓는다.
const NO_LINE: TextStyle | null = Platform.OS === 'web' ? null : { lineHeight: undefined, textAlignVertical: 'center' };

// "밤산책의 우주" — 뒤의 말이 이름에 붙어 따라오고, 이름이 길면 한 줄에 들어오게 함께 작아진다.
// 글자는 한 줄로 함께 그리고, 입력칸은 투명한 글자로 그 위에 겹쳐 커서만 보여 준다. 입력칸이 직접 그리면 방금 쓴 글자가 먼저 나타나, 뒤의 말이 비켜나기 전까지 겹쳐 보인다.
// on = 이름을 쓸 차례. 질문이 물러나는 동안 빛과 함께 켜지고, 다 켜지면 키보드를 올린다
export function NameField({ layout: L, on, value, onChange, onSubmit, locked, onBox }: {
  layout: WelcomeLayout; on: boolean; value: string; onChange: (v: string) => void; onSubmit: () => void; locked: boolean; onBox: (b: NameBox) => void;
}) {
  // 보이지 않는 글자로 너비를 잰다
  const [own, setOwn] = useState(0), [rest, setRest] = useState(0);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null), write = () => input.current?.focus();
  const k = Math.min(1, (L.w - L.side * 2) / Math.max(1, own + rest)), size = L.nameSize * k;
  const left = (L.w - (own + rest) * k) / 2, ready = own > 0 && rest > 0;
  const x = useRef(new Animated.Value(0)).current, placed = useRef(false);
  useEffect(() => {
    if (!ready) return;
    onBox({ x: left, w: (own + rest) * k, size });
    if (!placed.current || motionReduced()) { placed.current = true; x.setValue(left); return; }
    const a = Animated.timing(x, { toValue: left, duration: 160, easing: ease.out, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [ready, left, own, rest, k, size, x, onBox]);

  const lit = useRef(new Animated.Value(0)).current, breath = useSway(2600);
  useEffect(() => {
    if (!on) return;
    const still = motionReduced();
    const a = Animated.timing(lit, { toValue: 1, duration: still ? 300 : 1300, delay: still ? 0 : RISE_MS * 0.42, easing: Easing.linear, useNativeDriver: true });
    a.start();
    const timer = setTimeout(write, still ? 350 : RISE_MS + 120);
    return () => { a.stop(); clearTimeout(timer); };
  }, [on, lit]);
  const show = useMemo(() => ({
    halo: { opacity: Animated.multiply(curve(lit, [0, 1], [0, 1]), breath.interpolate({ inputRange: [0, 1], outputRange: [0.74, 1] })), transform: [{ scaleX: curve(lit, [0, 1], [0.5, 1]) }, { scaleY: curve(lit, [0, 1], [0.1, 0.36]) }] },
    word: { opacity: curve(lit, [0, 0.6], [0, 1]), transform: motionReduced() ? [] : [{ translateY: curve(lit, [0, 0.8], [14, 0], ease.out) }, { scale: curve(lit, [0, 0.8], [0.93, 1], ease.out) }] },
    line: { opacity: curve(lit, [0.35, 0.7], [0, 1]), transform: [{ scaleX: curve(lit, [0.35, 1], [0.2, 1], ease.out) }] },
  }), [lit, breath]);

  const base = nameText(L.nameSize, L.nameLine), text = nameText(size, L.nameLine);
  return (
    <View pointerEvents={on ? 'box-none' : 'none'} style={{ position: 'absolute', left: 0, right: 0, top: L.name, height: L.nameLine }}>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: L.w / 2 - 210, top: L.nameLine / 2 - 210 }, show.halo]}><Glow r={210} color={C.gold} opacity={0.36} /></Animated.View>
      <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1, overflow: 'hidden', opacity: 0 }}>
        <View style={{ position: 'absolute', left: 0, top: 0, width: 3000, flexDirection: 'row' }}>
          <T style={base} onLayout={(e) => setOwn(e.nativeEvent.layout.width)}>{value || someone()}</T>
          <T style={base} onLayout={(e) => setRest(e.nativeEvent.layout.width)}>{tail()}</T>
        </View>
      </View>
      {/* 글자 둘레 어디를 눌러도 쓸 수 있게 */}
      <Pressable accessible={false} disabled={locked} onPress={write} style={{ position: 'absolute', left: L.side, right: L.side, top: -14, bottom: -14 }} />
      <Animated.View pointerEvents="box-none" style={[{ position: 'absolute', left: 0, top: 0, width: L.w, height: L.nameLine }, show.word]}>
        <Animated.View pointerEvents="box-none" style={{ position: 'absolute', left: 0, top: 0, width: L.w, height: L.nameLine, opacity: ready ? 1 : 0, transform: [{ translateX: x }] }}>
          <T pointerEvents="none" numberOfLines={1} ellipsizeMode="clip" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[text, { position: 'absolute', left: 0, top: 0, width: L.w, color: TAIL }]}>
            <T style={{ fontFamily: brand.serif, color: value ? C.text : HINT }}>{value || someone()}</T>{tail()}
          </T>
          <TextInput
            ref={input} value={value} onChangeText={onChange} editable={!locked} onSubmitEditing={onSubmit}
            accessibilityLabel={tr('Nickname', '닉네임')} placeholder={someone()} placeholderTextColor="transparent"
            autoCapitalize="none" autoCorrect={false} spellCheck={false} maxLength={20} returnKeyType="done" submitBehavior="submit"
            selectionColor={C.gold} cursorColor={C.gold} underlineColorAndroid="transparent"
            style={[text, NO_LINE, { position: 'absolute', left: 0, top: 0, width: Math.min(own * k + size * 1.4, L.w - left), padding: 0, color: 'transparent' }, NO_RING]}
          />
        </Animated.View>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: L.w * 0.15, right: L.w * 0.15, top: L.nameLine + 7, height: StyleSheet.hairlineWidth * 2 }, show.line]}>
        <LinearGradient start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} colors={['#ffc98e00', '#ffc98ed9', '#ffc98e00']} style={{ flex: 1 }} />
      </Animated.View>
    </View>
  );
}

// 이름이 왼쪽 글자부터 별가루로 흩어진다(별가루는 Dust 가 같은 값으로 움직인다)
export function NameDissolve({ layout: L, name, box, t }: { layout: WelcomeLayout; name: string; box: NameBox; t: Animated.Value }) {
  const all = [...name].map((c) => ({ c, own: true })).concat([...tail()].map((c) => ({ c, own: false })));
  return (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ position: 'absolute', left: box.x, right: 0, top: L.name, flexDirection: 'row' }}>
      {all.map(({ c, own }, i) => {
        const from = ((i / all.length) * 960) / SCATTER_MS;
        return <Animated.Text key={i} style={[nameText(box.size, L.nameLine), { color: own ? C.text : TAIL, opacity: t.interpolate({ inputRange: [from, from + 0.075], outputRange: [1, 0], extrapolate: 'clamp' }) }]}>{c === ' ' ? '\u00a0' : c}</Animated.Text>;
      })}
    </View>
  );
}
