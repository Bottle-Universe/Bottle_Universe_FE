// 술 한 병의 사진 칸 — 사진(없으면 주종 색의 병 그림)과 이름. 기록 탭의 첫 화면과 전체 목록, 프로필의 내 취향이 함께 쓴다.
import React from 'react';
import { View } from 'react-native';
import { usePhoto } from '../../catalog/photos';
import type { TastedRecord } from '../../data/bottles';
import { displayName } from '../../data/names';
import { C, CAT_INK } from '../../theme/tokens';
import { BottleThumb } from '../BottleDisplay';
import { T } from '../ui';

export const SIDE = 20, GAP = 12, COLS = 3;
// 한 줄에 셋을 놓을 때 한 칸의 너비와 사진의 높이
export function cellOf(width: number) {
  const w = Math.floor((width - SIDE * 2 - GAP * (COLS - 1)) / COLS);
  return { w, h: Math.round(w * 1.08) };
}

// small 은 탭의 첫 화면에 놓는 칸 — 이름은 한 줄이고 주종 색의 점은 없다
export function Pic({ r, h, small }: { r: TastedRecord; h: number; small?: boolean }) {
  const uri = usePhoto(r.id), name = displayName(r);
  return (
    <>
      <BottleThumb cat={r.cat} uri={uri} name={name} height={h} round={16} />
      <View style={{ flexDirection: 'row', gap: 6, marginTop: 8, paddingHorizontal: 3 }}>
        {!small && <View style={{ width: 7, height: 7, borderRadius: 4, marginTop: 5.5, backgroundColor: CAT_INK[r.cat] }} />}
        <T sb={!small} numberOfLines={small ? 1 : 2} lineBreakStrategyIOS="hangul-word" style={{ flex: 1, fontSize: 13, lineHeight: 18, letterSpacing: -0.2, color: small ? C.muted : C.text }}>{name}</T>
      </View>
    </>
  );
}
