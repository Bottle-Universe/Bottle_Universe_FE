// 하루에 마신 술 — 날짜 아래에 한 줄에 하나씩, 마신 차례로. 줄을 누르면 상세가 열리고, 하트는 상세를 열지 않고 바로 누른다. 달력 아래에 이어진다.
import React from 'react';
import { Pressable, View } from 'react-native';
import { usePhoto } from '../../catalog/photos';
import { BU } from '../../data/bottles';
import type { TastedRecord } from '../../data/bottles';
import type { Likes } from '../../data/db';
import { countryName } from '../../data/dogam';
import { displayName } from '../../data/names';
import { tr } from '../../i18n';
import { C, ink } from '../../theme/tokens';
import { BottleThumb } from '../BottleDisplay';
import { HeartMark } from '../Like';
import { Press } from '../Motion';
import { Card, Divider, T } from '../ui';

const PHOTO = 46, SIDE = 10, GAP = 13;
interface Acts { likes: Likes; onOpen: (id: string) => void; onHeart: (id: string) => void }

export function DayGroup({ date, of, ...acts }: Acts & { date: string; of: TastedRecord[] }) {
  return (
    <View style={{ marginTop: 22 }}>
      <T sb accessibilityRole="header" style={{ fontSize: 15, letterSpacing: -0.2, marginBottom: 10, paddingHorizontal: 2 }}>{date}</T>
      <Card solid>{of.map((r, i) => <React.Fragment key={r.id}>{i > 0 && <Divider inset={SIDE + PHOTO + GAP} />}<Row r={r} {...acts} /></React.Fragment>)}</Card>
    </View>
  );
}

function Row({ r, likes, onOpen, onHeart }: Acts & { r: TastedRecord }) {
  const uri = usePhoto(r.id), name = displayName(r), like = likes[r.id] === 'like', meta = [BU.cats[r.cat].ko, r.iso && countryName(r.iso)].filter(Boolean).join(' · ');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${name}, ${meta}`} onPress={() => onOpen(r.id)}
        style={({ pressed }) => ({ flex: 1, flexDirection: 'row', alignItems: 'center', gap: GAP, paddingVertical: 9, paddingLeft: SIDE, backgroundColor: pressed ? ink(6) : 'transparent' })}>
        <View style={{ width: PHOTO, borderRadius: 11, overflow: 'hidden' }}><BottleThumb cat={r.cat} uri={uri} name={name} height={54} /></View>
        <View style={{ flex: 1 }}>
          <T sb numberOfLines={2} lineBreakStrategyIOS="hangul-word" style={{ fontSize: 15, lineHeight: 20, letterSpacing: -0.2 }}>{name}</T>
          <T numberOfLines={1} style={{ fontSize: 13, lineHeight: 18, color: C.muted, marginTop: 1 }}>{meta}</T>
        </View>
      </Pressable>
      <Press accessibilityRole="button" accessibilityLabel={tr(`Like ${name}`, `${name} 좋아요`)} accessibilityState={{ selected: like }} onPress={() => onHeart(r.id)} scaleTo={0.86} style={{ paddingVertical: 12, paddingLeft: 10, paddingRight: 14 }}><HeartMark on={like} /></Press>
    </View>
  );
}
