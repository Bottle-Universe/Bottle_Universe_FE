// 탐색 탭 추천의 한 묶음 — 제목과 바틀을 한 장에 담아 다른 추천과 갈라 놓는다. 나머지(more)는 '더 보기'를 누르면 그 자리에서 펼쳐진다
import React from 'react';
import { LayoutAnimation, Pressable, View } from 'react-native';
import type { GuideRow } from '../../data/bottleGuide';
import type { Starter } from '../../data/starter';
import { tr } from '../../i18n';
import { C, radius } from '../../theme/tokens';
import { motionReduced } from '../Motion';
import { Divider, SectionHeader, T } from '../ui';
import { BottleRow, THUMB } from './BottleRow';

export interface Group { title: string; note?: string | null; right?: string; onRight?: () => void; rows: GuideRow[]; more?: number; onMore?: () => void }

// 카드가 길어지고 아래 묶음이 밀려나는 움직임을 한 번에 잇는다
function unfold() {
  if (!motionReduced()) LayoutAnimation.configureNext({
    duration: 300,
    update: { type: LayoutAnimation.Types.easeInEaseOut },
    create: { type: LayoutAnimation.Types.easeInEaseOut, property: LayoutAnimation.Properties.opacity },
  });
}

export function BottleGroup({ title, note, right, onRight, rows, more = 0, onMore, onOpen }: Group & { onOpen: (d: Starter) => void }) {
  return (
    <View style={{ marginTop: 16, borderRadius: radius + 2, backgroundColor: C.card, overflow: 'hidden' }}>
      <SectionHeader title={title} right={right && right + ' ›'} onRight={onRight} style={{ marginTop: 0, marginBottom: 0, paddingTop: 16, paddingBottom: note ? 2 : rows.length ? 5 : 16, paddingHorizontal: 16 }} />
      {!!note && <T lineBreakStrategyIOS="hangul-word" style={{ fontSize: 13, lineHeight: 19, paddingHorizontal: 16, paddingBottom: 6, color: C.neutral400 }}>{note}</T>}
      {rows.map((row, i) => (
        <View key={row.drink.id}>
          {i > 0 && <Divider inset={16 + THUMB.flat.width + 14} />}
          <BottleRow flat row={row} onOpen={onOpen} />
        </View>
      ))}
      {more > 0 && (
        <>
          <Divider inset={0} />
          <Pressable accessibilityRole="button" accessibilityLabel={tr(`${more} more, ${title}`, `${title} ${more}개 더 보기`)} onPress={() => { unfold(); onMore?.(); }} style={({ pressed }) => ({ height: 46, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
            <T sb style={{ fontSize: 14, color: C.muted }}>{tr(`${more} more`, `${more}개 더 보기`)}</T>
          </Pressable>
        </>
      )}
    </View>
  );
}
