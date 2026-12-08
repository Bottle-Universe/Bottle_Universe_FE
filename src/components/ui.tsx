// Broadsheet 공용 UI 프리미티브 — 전 화면 공통 (세리프 타이포·신문 룰·태그·버튼)
import React from 'react';
import { Pressable, StyleProp, StyleSheet, Text, TextInput, TextInputProps, TextProps, TextStyle, View, ViewStyle } from 'react-native';
import { C, font, ink, radius } from '../theme/tokens';
import { tr } from '../i18n';

// 세리프 텍스트 — sb: 600, it: 이탤릭. 모든 텍스트는 T로 렌더 (sans-serif 금지)
export function T({ sb, it, style, ...rest }: TextProps & { sb?: boolean; it?: boolean }) {
  return (
    <Text
      {...rest}
      style={[{ fontFamily: it ? font.italic : sb ? font.semibold : font.regular, color: C.text }, style]}
    />
  );
}

// 오버라인 — BOTTLE UNIVERSE 9.5px .14em uppercase
export function Overline({ children, color, style }: { children: string; color?: string; style?: StyleProp<TextStyle> }) {
  return (
    <T sb style={[{ fontSize: 10, letterSpacing: 2.2, lineHeight: 14, textTransform: 'uppercase', color: color || ink(50) }, style]}>
      {children}
    </T>
  );
}

// 신문 룰 페어 — 굵은 선(2.5) + 가는 선(1) + 좌우 캡션 행
export function NewsRule({ left, right, thick = 2.5 }: { left: string; right?: string; thick?: number }) {
  return (
    <View>
      <View style={{ borderTopWidth: thick, borderTopColor: C.text }} />
      <View style={{ borderTopWidth: 1, borderTopColor: C.text, marginTop: 2, paddingTop: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <T sb style={{ fontSize: 10, letterSpacing: 10 * 0.13, textTransform: 'uppercase' }}>{left}</T>
        {right != null && <T style={{ fontSize: 10, color: ink(55) }}>{right}</T>}
      </View>
    </View>
  );
}

// 라벨 + 세리프 TextInput 필드 — 로그인/회원가입/계정 폼 공용
export function Field({ label, ...rest }: { label: string } & TextInputProps) {
  return (
    <View>
      <T sb style={{ fontSize: 10.5, color: ink(70), marginBottom: 5 }}>{label}</T>
      <TextInput
        {...rest}
        placeholderTextColor={ink(45)}
        style={{
          fontFamily: font.regular, fontSize: 13, color: C.text,
          borderWidth: 1, borderColor: C.neutral300, borderRadius: radius,
          paddingVertical: 9, paddingHorizontal: 10, backgroundColor: C.bg,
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
    <T style={{ fontSize: 10.5, lineHeight: 15.5, color: tone === 'error' ? C.accent2_700 : C.green }}>
      {children}
    </T>
  );
}

// 태그 — accent(시안 틴트) | accent2(마젠타 틴트) | neutral
export function Tag({ kind = 'accent', children, style }: { kind?: 'accent' | 'accent2' | 'neutral'; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const bg = kind === 'accent' ? C.accent100 : kind === 'accent2' ? C.accent2_100 : C.neutral200;
  const fg = kind === 'accent' ? C.accent800 : kind === 'accent2' ? C.accent2_800 : C.text;
  return (
    <View style={[{ backgroundColor: bg, borderRadius: 2, paddingHorizontal: 7, paddingVertical: 2.5, alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5 }, style]}>
      <T sb style={{ fontSize: 10.5, letterSpacing: 0.3, color: fg }}>{children}</T>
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
      ? { backgroundColor: C.accent, borderRadius: radius, paddingVertical: 10, paddingHorizontal: 18 }
      : kind === 'secondary'
        ? { backgroundColor: 'transparent', borderWidth: 1, borderColor: 'rgba(238,240,250,0.16)', borderRadius: radius, paddingVertical: 9, paddingHorizontal: 18 }
        : { backgroundColor: 'transparent', borderRadius: radius, paddingVertical: 7, paddingHorizontal: 8 };
  const fg = kind === 'primary' ? C.bg : kind === 'secondary' ? C.text : C.accent700;
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      style={({ pressed }) => [
        base,
        { alignItems: 'center', justifyContent: 'center' },
        block && { alignSelf: 'stretch' },
        disabled && { opacity: 0.45 },
        pressed && !disabled && { transform: [{ scale: 0.96 }] },
        style,
      ]}
    >
      <T sb style={[{ fontSize: 13, color: fg }, textStyle]}>{label}</T>
    </Pressable>
  );
}

// 서브 화면(상세·추천·리포트·인사이트) 상단 "← Close" 바 — 스크롤 영역 밖에 두어 맨 위에 고정.
// 배경을 칠해 아래로 스크롤되는 내용이 바 뒤로 가려지게 한다. 아래 ScrollView 는 paddingTop 0 으로 붙인다.
export function CloseBar({ onPress }: { onPress: () => void }) {
  return (
    <View style={{ paddingTop: 58, paddingHorizontal: 22, paddingBottom: 4, backgroundColor: C.bg, zIndex: 2 }}>
      <Btn kind="ghost" label={tr('← Close', '← 닫기')} onPress={onPress} style={{ alignSelf: 'flex-start', marginLeft: -5 }} />
    </View>
  );
}

// CMYK 판 어긋남 숫자 — 시안/마젠타/옐로 복제 레이어 1px 오프셋 + 잉크 본판
export function CmykNumber({ value, size = 26 }: { value: string | number; size?: number }) {
  const s: TextStyle = { fontFamily: font.semibold, fontSize: size, lineHeight: size * 1.15 };
  const v = String(value);
  return (
    <View>
      <Text style={[s, { color: '#7dd8e8', position: 'absolute', left: -1, top: 0.5, opacity: 0.7 }]}>{v}</Text>
      <Text style={[s, { color: '#e57fae', position: 'absolute', left: 1, top: -0.5, opacity: 0.7 }]}>{v}</Text>
      <Text style={[s, { color: '#f0c96a', position: 'absolute', left: 0.5, top: 1, opacity: 0.7 }]}>{v}</Text>
      <Text style={[s, { color: C.text }]}>{v}</Text>
    </View>
  );
}

// 진행바 — 4~5px, 기본 시안
export function ProgressBar({ pct, color = C.accent, height = 4, style }: { pct: number; color?: string; height?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ height, backgroundColor: C.neutral200, borderRadius: 1, overflow: 'hidden' }, style]}>
      <View style={{ height: '100%', width: `${Math.max(0, Math.min(100, pct))}%`, backgroundColor: color }} />
    </View>
  );
}

// 표 행 — 좌 muted 라벨 / 우 600 값, 8% 잉크 헤어라인
export function TableRow({ k, v, last }: { k: string; v: React.ReactNode; last?: boolean }) {
  return (
    <View style={[styles.tableRow, last && { borderBottomWidth: 0 }]}>
      <T style={{ fontSize: 12.5, color: ink(55) }}>{k}</T>
      {typeof v === 'string' ? <T sb style={{ fontSize: 12.5, textAlign: 'right', flexShrink: 1 }}>{v}</T> : v}
    </View>
  );
}

const styles = StyleSheet.create({
  tableRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12,
    paddingVertical: 9, borderBottomWidth: 1, borderBottomColor: ink(8),
  },
});

export const hairline = { borderBottomWidth: 1, borderBottomColor: ink(8) } as const;
