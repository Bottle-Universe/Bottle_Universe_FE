// 가장 나다운 한 병과 가장 의외인 한 병 — 좋아요한 술 가운데 내 취향과 가장 닮은 술과 가장 다른 술. 의외인 술이 없으면 나다운 술만 넓게 놓는다.
import React from 'react';
import { View } from 'react-native';
import { usePhoto } from '../../catalog/photos';
import type { TastedRecord } from '../../data/bottles';
import { displayName } from '../../data/names';
import { tr } from '../../i18n';
import { C } from '../../theme/tokens';
import { BottleThumb } from '../BottleDisplay';
import { PressScale } from '../Motion';
import { Card, T } from '../ui';

const GAP = 12, PHOTO = 200;
export function PairCards({ like, odd, width, onOpen }: { like: TastedRecord; odd: TastedRecord | null; width: number; onOpen: (id: string) => void }) {
  const w = odd ? (width - GAP) / 2 : width;
  return (
    <View style={{ flexDirection: 'row', gap: GAP }}>
      <One r={like} w={w} wide={!odd} title={tr('Most like me', '가장 나다운 한 병')} why={tr('Closest to my taste', '내 취향과 제일 닮은 맛')} onOpen={onOpen} />
      {odd && <One r={odd} w={w} title={tr('Biggest surprise', '가장 의외인 한 병')} why={tr('Unlike the others I love', '좋아하는데 제일 다른 맛')} onOpen={onOpen} />}
    </View>
  );
}

function One({ r, w, wide, title, why, onOpen }: { r: TastedRecord; w: number; wide?: boolean; title: string; why: string; onOpen: (id: string) => void }) {
  const uri = usePhoto(r.id), name = displayName(r);
  return (
    <PressScale accessibilityRole="button" accessibilityLabel={`${title}, ${name}, ${why}`} onPress={() => onOpen(r.id)} hold={{ width: w }} style={{ flex: 1 }}>
      <Card solid pad={7} style={{ flex: 1, flexDirection: wide ? 'row' : 'column', alignItems: wide ? 'center' : 'stretch' }}>
        <View style={{ width: wide ? 130 : undefined, borderRadius: 16, overflow: 'hidden' }}><BottleThumb cat={r.cat} uri={uri} name={name} height={wide ? 150 : PHOTO} /></View>
        <View style={{ flexShrink: 1, paddingHorizontal: wide ? 16 : 7, paddingTop: wide ? 0 : 12, paddingBottom: wide ? 0 : 9 }}>
          <T style={{ fontSize: 12.5, lineHeight: 17, color: C.gold }}>{title}</T>
          <T sb numberOfLines={2} lineBreakStrategyIOS="hangul-word" style={{ fontSize: 16, lineHeight: 22, letterSpacing: -0.4, marginTop: 2 }}>{name}</T>
          <T lineBreakStrategyIOS="hangul-word" style={{ fontSize: 12.5, lineHeight: 18, color: C.muted, marginTop: 3 }}>{why}</T>
        </View>
      </Card>
    </PressScale>
  );
}
