// 그룹 목록 한 줄 — 아이콘 · 제목/설명 · 오른쪽 값 또는 화살표. 프로필 탭의 배지 줄과 설정 화면이 함께 쓴다.
import React from 'react';
import { Pressable, View } from 'react-native';
import { C, ink } from '../theme/tokens';
import { T } from './ui';
import { ChevronIcon, QuestIcon } from './Icons';

const SIDE = 16, GAP = 13;
export const ROW_ICON = 34; // 왼쪽 아이콘 칸의 크기
export const ROW_TEXT = SIDE + ROW_ICON + GAP; // 아이콘이 있는 줄에서 글자가 시작하는 자리 — 줄 사이의 선도 여기서부터 긋는다

// value 는 그 안에 무엇이 있는지 미리 알려 주는 짧은 말("1 / 7") — 길면 이 말이 먼저 줄어든다
export function ListRow({ icon, title, value, sub, right, onPress, tone, disabled }: {
  icon?: React.ReactNode; title: string; value?: string; sub?: string; right?: React.ReactNode; onPress?: () => void; tone?: 'danger'; disabled?: boolean;
}) {
  const body = (pressed: boolean) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: GAP, paddingVertical: 12, paddingHorizontal: SIDE, minHeight: 54,
      backgroundColor: pressed ? ink(6) : 'transparent', opacity: disabled ? 0.5 : 1 }}>
      {icon}
      <View style={{ flexGrow: 1, flexShrink: value ? 0 : 1, minWidth: 0 }}>
        <T sb={!tone} numberOfLines={1} style={{ fontSize: 15, color: tone === 'danger' ? C.accent2_700 : C.text }}>{title}</T>
        {!!sub && <T numberOfLines={2} style={{ fontSize: 12, lineHeight: 17, color: C.muted, marginTop: 2 }}>{sub}</T>}
      </View>
      {!!value && <T numberOfLines={1} style={{ flexShrink: 1, fontSize: 14, textAlign: 'right', color: C.muted }}>{value}</T>}
      {right}
      {onPress && !tone && <ChevronIcon size={13} color={ink(45)} />}
    </View>
  );
  if (!onPress || disabled) return body(false);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={value ? `${title}, ${value}` : title}>
      {({ pressed }) => body(pressed)}
    </Pressable>
  );
}

// ic 는 QIC 아이콘의 이름
export function RowIcon({ ic }: { ic: string }) {
  return (
    <View style={{ width: ROW_ICON, height: ROW_ICON, borderRadius: 11, backgroundColor: C.goldTint, alignItems: 'center', justifyContent: 'center' }}>
      <QuestIcon ic={ic} size={19} color={C.accent700} />
    </View>
  );
}
