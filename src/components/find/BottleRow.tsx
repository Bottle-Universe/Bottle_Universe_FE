// 탐색 탭의 바틀 한 줄 — 사진(없으면 병 그림), 이름, 주종과 도수, 추천하는 까닭이나 맛. 누르면 상세로.
// 한 줄이 카드 한 장이고, flat 이면 묶음(BottleGroup) 안에 들어가는 바탕 없는 줄이다
import React from 'react';
import { View } from 'react-native';
import { usePhoto } from '../../catalog/photos';
import type { GuideRow } from '../../data/bottleGuide';
import { listName, originalName } from '../../data/names';
import type { Starter } from '../../data/starter';
import { catLine, plain } from '../../data/tastes';
import { tr } from '../../i18n';
import { C, NEON, radius } from '../../theme/tokens';
import { BottleThumb } from '../BottleDisplay';
import { ChevronIcon } from '../Icons';
import { PressScale } from '../Motion';
import { TasteText } from '../TasteText';
import { T } from '../ui';

export const THUMB = { card: { width: 62, height: 86 }, flat: { width: 54, height: 72 } };
const card = { marginTop: 10, padding: 10, paddingRight: 14, borderRadius: radius, backgroundColor: C.card } as const, line = { paddingVertical: 10, paddingHorizontal: 16 } as const;

export const BottleRow = React.memo(function BottleRow({ row, flat, onOpen }: { row: GuideRow; flat?: boolean; onOpen: (d: Starter) => void }) {
  const d = row.drink, thumb = THUMB[flat ? 'flat' : 'card'], uri = usePhoto(d.id), name = listName(d.names, d.cat), orig = originalName(d.names), had = tr('Tasted', '마셔 봤어요'), why = plain(row.why);
  return (
    <PressScale accessibilityRole="button" accessibilityLabel={[name, catLine(d), why, row.had && had].filter(Boolean).join(', ')} onPress={() => onOpen(d)}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: 14 }, flat ? line : card]}>
      <View style={{ width: thumb.width }}><BottleThumb cat={d.cat} uri={uri} name={name} height={thumb.height} /></View>
      <View style={{ flex: 1 }}>
        <TasteText sb words={[name]} lines={2} style={{ fontSize: 16.5, lineHeight: 22 }} />
        {!flat && !!orig && <T numberOfLines={1} style={{ fontSize: 12, lineHeight: 16, color: C.neutral400 }}>{orig}</T>}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: NEON[d.cat] }} />
          <T style={{ fontSize: 13, lineHeight: 18, color: C.neutral400 }}>{catLine(d)}</T>
          {row.had && <T sb style={{ fontSize: 12.5, lineHeight: 18, color: C.gold }}>{'✦ ' + had}</T>}
        </View>
        {!!why && <TasteText words={row.why} lines={2} style={{ fontSize: 14, lineHeight: 20, marginTop: 4, color: C.muted }} />}
      </View>
      <ChevronIcon color={C.neutral600} />
    </PressScale>
  );
});
