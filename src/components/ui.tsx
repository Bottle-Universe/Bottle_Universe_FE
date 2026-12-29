// Night Atlas — shared controls
import React from 'react';
import { Animated, NativeScrollEvent, NativeSyntheticEvent, Platform, Pressable, StyleProp, StyleSheet, Text, TextInput, TextInputProps, TextProps, TextStyle, View, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { C, font, ink, radius, type as typography } from '../theme/tokens';
import { tr } from '../i18n';
import { ease, motionReduced } from './Motion';


export function T({ sb, it, style, ...rest }: TextProps & { sb?: boolean; it?: boolean }) {
  const korean = typeof rest.children === 'string' && /[가-힣]/.test(rest.children);
  return (
    <Text
      {...rest}
      style={[{ fontFamily: korean ? (sb ? 'PretendardSemiBold' : 'PretendardRegular') : it ? font.italic : sb ? font.semibold : font.regular, color: C.text }, style]}
    />
  );
}

// 한글은 낱말 단위로 줄을 바꾼다("만나" / "요." ✕) — lineBreakStrategyIOS="hangul-word" 와 함께 쓴다
export const KEEP_WORDS = Platform.OS === 'web' ? ({ wordBreak: 'keep-all' } as object) : null;

// 오버라인 — BOTTLE UNIVERSE 9.5px .14em uppercase
export function Overline({ children, color, style }: { children: string; color?: string; style?: StyleProp<TextStyle> }) {
  return (
    <T sb style={[{ ...typography.overline, textTransform: 'uppercase', color: color || C.muted }, style]}>
      {children === 'Bottle Universe' ? '✦  Bottle Universe' : children}
    </T>
  );
}

export function NewsRule({ left, right, thick = 1 }: { left: string; right?: string; thick?: number }) {
  return (
    <View style={{ paddingTop: 8, flexDirection: 'row', gap: 8, alignItems: 'center' }}>
      <T sb style={{ flex: 1, ...typography.body }}>{left}</T>
      {right != null && <T style={{ ...typography.caption, color: C.muted }}>{right}</T>}
    </View>
  );
}

export function Field({ label, ...rest }: { label: string } & TextInputProps) {
  return (
    <View>
      <T sb style={{ fontSize: 12, color: ink(70), marginBottom: 5 }}>{label}</T>
      <TextInput
        {...rest}
        placeholderTextColor={ink(45)}
        style={{
          fontFamily: font.regular, fontSize: 16, minHeight: 52, color: C.text,
          borderRadius: 16,
          paddingVertical: 9, paddingHorizontal: 16, backgroundColor: C.elevated,
        }}
      />
    </View>
  );
}

// "OR" 구분선 — 폼과 소셜 로그인 버튼 사이
export function OrDivider() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <View style={{ flex: 1, height: 1, backgroundColor: C.neutral200 }} />
      <T style={{ fontSize: 9.5, letterSpacing: 1.5, color: ink(40) }}>{tr('OR', '또는')}</T>
      <View style={{ flex: 1, height: 1, backgroundColor: C.neutral200 }} />
    </View>
  );
}

// 폼 안내문 — tone='error'(로즈) | 'info'(그린, 성공/안내)
export function FormNotice({ tone, children }: { tone: 'error' | 'info'; children: React.ReactNode }) {
  return (
    <T style={{ fontSize: 12, lineHeight: 15.5, color: tone === 'error' ? C.accent2_700 : C.green }}>
      {children}
    </T>
  );
}

// 태그 — accent(시안 틴트) | accent2(마젠타 틴트) | neutral
export function Tag({ kind = 'accent', children, style }: { kind?: 'accent' | 'accent2' | 'neutral'; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const bg = kind === 'accent' ? C.accent100 : kind === 'accent2' ? C.accent2_100 : C.neutral200;
  const fg = kind === 'accent' ? C.accent800 : kind === 'accent2' ? C.accent2_800 : C.text;
  return (
    <View style={[{ backgroundColor: bg, borderRadius: 20, paddingHorizontal: 10, paddingVertical: 5, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5 }, style]}>
      <T sb style={{ fontSize: 12, letterSpacing: 0.3, color: fg }}>{children}</T>
    </View>
  );
}

// 버튼 — primary(잉크 채움) | secondary(시안 틴트) | ghost(테두리 없음, 시안 텍스트)
export function Btn({
  kind = 'primary', label, onPress, block, disabled, style, textStyle,
}: {
  kind?: 'primary' | 'secondary' | 'ghost';
  label: string;
  onPress?: () => void;
  block?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
}) {
  const base: ViewStyle =
    kind === 'primary'
      ? { backgroundColor: C.accent, borderRadius: 28, paddingVertical: 10, paddingHorizontal: 18 }
      : kind === 'secondary'
        ? { backgroundColor: C.elevated, borderRadius: 28, paddingVertical: 9, paddingHorizontal: 18 }
        : { backgroundColor: 'transparent', borderRadius: radius, paddingVertical: 7, paddingHorizontal: 8 };
  const fg = kind === 'primary' ? C.bg : C.text;
  return (
    <Pressable
      accessibilityRole="button" disabled={disabled}
      onPress={disabled ? undefined : onPress}
      style={({ pressed }) => [
        base,
        { minHeight: block && kind !== 'ghost' ? 52 : 44, alignItems: 'center', justifyContent: 'center' },
        block && { alignSelf: 'stretch' },
        disabled && { opacity: 0.45 },
        pressed && !disabled && { transform: [{ scale: 0.97 }] },
        style,
      ]}
    >
      <T sb style={[{ fontSize: block ? 16 : 14, textAlign: 'center', color: fg }, textStyle]}>{label}</T>
    </Pressable>
  );
}

// 제목 옆의 둥근 아이콘 버튼 — 도감의 정렬·검색, 스캔 기록, 설정. on 은 켜 둔 상태
export function RoundBtn({ label, on, onPress, style, children }: { label: string; on?: boolean; onPress: () => void; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: on }} hitSlop={4} onPress={onPress}
      style={({ pressed }) => [{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? C.accent : C.elevated, transform: [{ scale: pressed ? 0.92 : 1 }] }, style]}>
      {children}
    </Pressable>
  );
}

// 서브 화면(상세·리포트·인사이트) 상단 "← Close" 바.
// 배경을 칠하지 않는다 — 화면마다 깔린 별 하늘(Cosmos)이 상태 표시줄까지 끊기지 않게 이어지도록.
// scrolled 를 넘기면 화면 위에 떠 있는 막대가 된다. 내용(ScrollView, paddingTop CLOSE_BAR_H)이 밑으로 지나가고,
// 조금이라도 내리면 흐림·얇은 선이 서서히 나타나 막대와 내용이 겹쳐 보이지 않게 한다(iOS 내비게이션 막대 방식).
// 흐림은 문서 안내대로 스크롤 내용보다 나중에 그려야 갱신되므로, 떠 있는 막대는 ScrollView 뒤에 둔다.
export const CLOSE_BAR_H = 58 + 44 + 4; // 위 여백 + 버튼 + 아래 여백
// right: 오른쪽 끝에 둘 작은 동작(예: 상세의 저장 별). 없으면 지금과 같다.
export function CloseBar({ onPress, label = tr('← Close', '← 닫기'), right, scrolled }: { onPress: () => void; label?: string; right?: React.ReactNode; scrolled?: boolean }) {
  const floating = scrolled !== undefined;
  const veil = React.useRef(new Animated.Value(scrolled ? 1 : 0)).current;
  React.useEffect(() => {
    if (!floating) return;
    const a = Animated.timing(veil, { toValue: scrolled ? 1 : 0, duration: motionReduced() ? 0 : 180, easing: ease.out, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [veil, floating, scrolled]);
  return (
    <View style={[{ paddingTop: 58, paddingHorizontal: 22, paddingBottom: 4, zIndex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
      floating && { position: 'absolute', top: 0, left: 0, right: 0 }]}>
      {floating && (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: veil }]}>
          <BlurView intensity={38} tint="systemUltraThinMaterialDark" style={StyleSheet.absoluteFill} />
          {/* Android 는 흐림 대신 반투명 막이라 조금 더 진하게 덮는다 */}
          <View style={[StyleSheet.absoluteFill, { backgroundColor: Platform.OS === 'ios' ? 'rgba(6,7,11,0.35)' : 'rgba(6,7,11,0.82)' }]} />
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: StyleSheet.hairlineWidth, backgroundColor: ink(14) }} />
        </Animated.View>
      )}
      <Btn kind="ghost" label={label} onPress={onPress} style={{ alignSelf: 'flex-start', marginLeft: -5 }} />
      {right}
    </View>
  );
}

// 떠 있는 CloseBar 와 짝 — 내용이 막대 밑으로 들어갔는지만 기억한다(매 프레임 값이 아니라 참/거짓이 바뀔 때만 다시 그림).
export function useBarScroll() {
  const [scrolled, setScrolled] = React.useState(false);
  const onScroll = React.useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = e.nativeEvent.contentOffset.y > 4;
    setScrolled((prev) => (prev === next ? prev : next));
  }, []);
  return { scrolled, onScroll, scrollEventThrottle: 16 };
}

// 진행바 — 4~5px, 기본 시안
export function ProgressBar({ pct, color = C.accent, height = 4, style }: { pct: number; color?: string; height?: number; style?: StyleProp<ViewStyle> }) {
  const target = Math.max(0, Math.min(100, pct)) / 100;
  const v = React.useRef(new Animated.Value(0)).current;
  React.useEffect(() => {
    // 처음 보일 때와 값이 바뀔 때 왼쪽에서부터 차오른다.
    const a = Animated.timing(v, { toValue: target, duration: motionReduced() ? 0 : 850, delay: 140, easing: ease.out, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [v, target]);
  return (
    <View style={[{ height, backgroundColor: C.neutral200, borderRadius: height / 2, overflow: 'hidden' }, style]}>
      <Animated.View style={{ height: '100%', width: '100%', borderRadius: height / 2, backgroundColor: color, transformOrigin: 'left', transform: [{ scaleX: v }] }} />
    </View>
  );
}

// 표 행 — 좌 muted 라벨 / 우 600 값, 8% 잉크 헤어라인
export function TableRow({ k, v, last }: { k: string; v: React.ReactNode; last?: boolean }) {
  return (
    <View style={[styles.tableRow, last && { borderBottomWidth: 0 }]}>
      <T style={{ fontSize: 14, color: ink(55) }}>{k}</T>
      {typeof v === 'string' ? <T sb style={{ fontSize: 14, textAlign: 'right', flexShrink: 1 }}>{v}</T> : v}
    </View>
  );
}

const styles = StyleSheet.create({
  tableRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12,
    paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: ink(8),
  },
});

// 유리 카드 — 테두리 없이 반투명 면으로만 구분한다.
export function Card({ children, style, pad = 0 }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; pad?: number }) {
  return <View style={[{ backgroundColor: C.card, borderRadius: radius, padding: pad, overflow: 'hidden' }, style]}>{children}</View>;
}

// 섹션 머리 — 왼쪽 제목, 오른쪽 보조 문구 또는 링크.
export function SectionHeader({ title, right, onRight, style }: { title: string; right?: string; onRight?: () => void; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 10, marginTop: 34, marginBottom: 12, paddingHorizontal: 2 }, style]}>
      <T sb accessibilityRole="header" style={{ fontSize: 18, letterSpacing: -0.3 }}>{title}</T>
      {right != null && (onRight ? (
        <Pressable onPress={onRight} hitSlop={10} accessibilityRole="button" accessibilityLabel={right.replace(/ ›$/, '')}>
          {({ pressed }) => <T sb style={{ fontSize: 13, color: pressed ? C.text : C.accent700, opacity: pressed ? 0.7 : 1 }}>{right}</T>}
        </Pressable>
      ) : <T style={{ fontSize: 12.5, color: C.muted }}>{right}</T>)}
    </View>
  );
}

// 카드 안 구분선 — 왼쪽 여백을 두어 iOS 그룹 목록처럼 보이게 한다.
export function Divider({ inset = 16 }: { inset?: number }) {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: ink(14), marginLeft: inset }} />;
}

export const hairline = { borderBottomWidth: 1, borderBottomColor: ink(8) } as const;
