// StarCard — 별을 눌렀을 때 뜨는 카드의 짜임. 상세 맨 위와 같은 차례로 왼쪽에 사진, 오른쪽에 주종·이름과 버튼을 둔다.
// 내 별(UniverseScreen)과 속 빈 별(GuideCard)이 함께 쓴다 — 별을 옮겨 눌러도 사진과 이름이 같은 자리에 있다.
import React from 'react';
import { View } from 'react-native';
import { C } from '../theme/tokens';
import { keepUnits } from '../i18n';
import { Btn, KEEP_WORDS, T } from './ui';

export const PHOTO_H = 116; // 버튼까지 네 줄인 글과 같은 높이
export const cardLine = { fontSize: 13, lineHeight: 18, color: C.muted } as const; // 이름 아래에 놓는 한 줄

export function StarCard({ kind, color, name, saved, photo, close, buttons, children }: {
  kind: string; color: string; name: string; saved?: boolean; photo?: React.ReactNode; close: React.ReactNode;
  buttons: { label: string; kind?: 'primary' | 'soft' | 'secondary'; disabled?: boolean; onPress: () => void }[]; children?: React.ReactNode;
}) {
  // 와인처럼 이름이 긴 술은 글자를 줄여 카드가 하늘을 가리지 않게
  const size = name.length > 22 ? { fontSize: 16.5, lineHeight: 22 } : { fontSize: 20, lineHeight: 26, letterSpacing: -0.3 };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      {!!photo && <View style={{ width: 84 }}>{photo}</View>}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T sb style={{ fontSize: 13, lineHeight: 18, color, marginRight: 26 }}>{kind}</T>
        <T sb lineBreakStrategyIOS="hangul-word" style={[KEEP_WORDS, size, { marginTop: 1, marginBottom: 2 }]}>{saved ? <><T style={{ color: C.accent700 }}>★ </T>{keepUnits(name)}</> : keepUnits(name)}</T>
        {children}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 11 }}>
          {buttons.map((b, i) => <Btn key={i} small kind={b.kind ?? 'secondary'} label={b.label} disabled={b.disabled} onPress={b.onPress} />)}
        </View>
      </View>
      <View style={{ position: 'absolute', top: -9, right: -9 }}>{close}</View>
    </View>
  );
}
