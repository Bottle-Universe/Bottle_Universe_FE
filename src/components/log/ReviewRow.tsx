// 내가 쓴 리뷰 한 줄 — 사진, 이름, 날짜, 매긴 향미나 쓴 글. 누르면 그 바틀의 상세가 열린다.
import React from 'react';
import { View } from 'react-native';
import { usePhoto } from '../../catalog/photos';
import { BU } from '../../data/bottles';
import { displayName } from '../../data/names';
import { tr } from '../../i18n';
import type { Review } from '../../reviews/api';
import { shortDate, topNotes } from '../../reviews/words';
import { C, radius } from '../../theme/tokens';
import { BottleThumb } from '../BottleDisplay';
import { ChevronIcon } from '../Icons';
import { PressScale } from '../Motion';
import { T } from '../ui';

// 바틀 이름 — 앱에 있는 이름(기본 바틀·시음 기록) 우선, 없으면 서버 이름, 둘 다 비었으면 상품 번호
export const namesOf = (r: Review) => [BU.resolve(r.productId)?.names, r.product?.names].find((x) => x && displayName(x)) ?? { n: r.productId };

export const ReviewRow = React.memo(function ReviewRow({ r, onOpen }: { r: Review; onOpen: (r: Review) => void }) {
  const uri = usePhoto(r.productId), name = displayName(namesOf(r)), notes = topNotes(r), known = BU.resolve(r.productId);
  const when = [r.type === 'short' ? tr('Quick review', '간단 리뷰') : tr('Written review', '글 리뷰'), shortDate(r.createdAt ?? r.updatedAt), r.product && !r.product.isActive && tr('Unavailable', '지금은 볼 수 없는 바틀')].filter(Boolean).join(' · ');
  const analyzing = r.type === 'long' && (r.analysis.status === 'pending' || r.analysis.status === 'processing');
  return (
    <PressScale accessibilityRole="button" onPress={() => onOpen(r)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 10, padding: 10, paddingRight: 14, borderRadius: radius, backgroundColor: C.solid }}>
      <View style={{ width: 62 }}><BottleThumb cat={known?.cat ?? null} uri={uri} name={name} height={86} /></View>
      <View style={{ flex: 1, gap: 3 }}>
        <T sb numberOfLines={2} lineBreakStrategyIOS="hangul-word" style={{ fontSize: 16, lineHeight: 22 }}>{name}</T>
        <T numberOfLines={1} style={{ fontSize: 13, lineHeight: 18, color: C.neutral400 }}>{when}</T>
        {r.type === 'long' && !!r.body && <T numberOfLines={2} lineBreakStrategyIOS="hangul-word" style={{ fontSize: 14, lineHeight: 20, color: C.muted }}>{r.body}</T>}
        {!!notes && <T numberOfLines={2} style={{ fontSize: 13, lineHeight: 19, color: C.accent700 }}>{notes}</T>}
        {analyzing && <T style={{ fontSize: 13, lineHeight: 18, color: C.neutral400 }}>{tr('Analyzing flavor…', '향미 분석 중…')}</T>}
      </View>
      <ChevronIcon color={C.neutral600} />
    </PressScale>
  );
}, (a, b) => a.r === b.r);
