// 그룹 목록 한 줄 — 아이콘 · 제목/설명 · 오른쪽 값 또는 화살표. 나 탭과 설정 화면이 함께 쓴다.
import React from 'react';
import { Pressable, View } from 'react-native';
import { C, ink } from '../theme/tokens';
import { T } from './ui';
import { ChevronIcon, QuestIcon } from './Icons';

export function ListRow({ icon, title, sub, right, onPress, tone, disabled }: {
  icon?: React.ReactNode; title: string; sub?: string; right?: React.ReactNode; onPress?: () => void; tone?: 'danger'; disabled?: boolean;
}) {
  const body = (pressed: boolean) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: 13, paddingHorizontal: 16, minHeight: 54,
      backgroundColor: pressed ? ink(6) : 'transparent', opacity: disabled ? 0.5 : 1 }}>
      {icon}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T sb={!tone} numberOfLines={1} style={{ fontSize: 15, color: tone === 'danger' ? C.accent2_700 : C.text }}>{title}</T>
        {!!sub && <T numberOfLines={2} style={{ fontSize: 12, lineHeight: 17, color: C.muted, marginTop: 2 }}>{sub}</T>}
      </View>
      {right}
      {onPress && !tone && <ChevronIcon size={13} color={ink(45)} />}
    </View>
  );
  if (!onPress || disabled) return body(false);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title}>
      {({ pressed }) => body(pressed)}
    </Pressable>
  );
}

export function RowIcon({ ic, color = C.accent800, bg = C.accent100 }: { ic: string; color?: string; bg?: string }) {
  return (
    <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <QuestIcon ic={ic} size={17} color={color} />
    </View>
  );
}
