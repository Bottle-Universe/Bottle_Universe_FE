// 내 취향 카드 — 프로필 탭의 첫 화면에 놓는다. 취향의 이름("달콤한 오크파")과 육각형의 모양만 보여 주고, 누르면 내 취향 화면(Taste)이 열린다.
import React from 'react';
import { View } from 'react-native';
import { typeOf } from '../../data/myTaste';
import type { MyTaste } from '../../data/myTaste';
import { C, ink } from '../../theme/tokens';
import { ChevronIcon } from '../Icons';
import { PressScale, Tone } from '../Motion';
import { shelfName } from '../log/useLog';
import { Card, T } from '../ui';
import { TasteGraph } from './TasteGraph';

export function TasteCard({ mine, width, onPress }: { mine: MyTaste; width: number; onPress: () => void }) {
  const title = shelfName('taste'), type = typeOf(mine);
  return (
    <PressScale accessibilityRole="button" accessibilityLabel={`${title}, ${type}`} onPress={onPress} scaleTo={0.98}>
      <Card solid style={{ paddingTop: 18, paddingBottom: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18 }}>
          <View style={{ flex: 1 }}>
            <T style={{ fontSize: 13, lineHeight: 18, color: C.muted }}>{title}</T>
            <Tone on={type} ms={260}>{(name) => <T sb numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ marginTop: 1, fontSize: 24, lineHeight: 32, letterSpacing: -0.6 }}>{name}</T>}</Tone>
          </View>
          <ChevronIcon size={15} color={ink(45)} />
        </View>
        <TasteGraph width={width} sides={mine.sides} />
      </Card>
    </PressScale>
  );
}
