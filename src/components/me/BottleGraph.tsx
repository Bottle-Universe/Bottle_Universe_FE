// 술병 그래프 — 병 속에 내가 만난 주종이 층층이 담긴다. 가장 자주 만난 주종이 맨 위. 화면에 보이면(on) 바닥에서부터 차오른다.
import React from 'react';
import { Animated, View } from 'react-native';
import Svg, { ClipPath, Defs, G, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { BU } from '../../data/bottles';
import { mostly, pour } from '../../data/myLog';
import type { Kinds } from '../../data/myLog';
import { C, CAT_INK, ink } from '../../theme/tokens';
import { useGrow } from '../Motion';
import { Card, T } from '../ui';

const W = 120, H = 286, BODY = 'M45 22V66C45 92 10 90 10 122V262Q10 280 28 280H92Q110 280 110 262V122C110 90 75 92 75 66V22Z';
const TOP = 104, FLOOR = 278, ROOM = FLOOR - TOP; // 술이 담기는 높이 — 어깨까지
const LEAST = 28, GAP = 2; // 한 층의 가장 낮은 높이(이름 한 줄이 들어간다), 층 사이의 틈
const CUT = TOP - 2, DEEP = FLOOR + 4 - CUT; // 차오르는 동안 술을 가려 두는 창

export function BottleGraph({ kinds, on }: { kinds: Kinds; on: boolean }) {
  const v = useGrow(120, 1200, true, on), high = pour(kinds.map((k) => k.n), ROOM, LEAST), words = mostly(kinds);
  const layers = kinds.map((k, i) => { const y = TOP + high.slice(0, i).reduce((a, b) => a + b, 0); return { ...k, y, h: high[i], mid: y + high[i] / 2, name: BU.cats[k.cat].ko }; });
  const slide = (from: number) => [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }];
  return (
    <Card solid pad={20}>
      <View accessible accessibilityLabel={`${words}. ${layers.map((l) => `${l.name} ${l.n}`).join(', ')}`}>
        <T sb lineBreakStrategyIOS="hangul-word" style={{ fontSize: 18, lineHeight: 25, letterSpacing: -0.4 }}>{words}</T>
        <View style={{ height: H, marginTop: 11, marginHorizontal: 6 }}>
          <Svg width={W} height={H} style={{ position: 'absolute' }}><Path d={BODY} fill={ink(6)} /></Svg>
          {/* 창은 아래에서 올라오고 그 안의 그림은 그만큼 거꾸로 움직여, 술이 제자리에서 차오르는 것처럼 보인다 */}
          <Animated.View style={{ position: 'absolute', left: 0, top: CUT, width: W, height: DEEP, overflow: 'hidden', transform: slide(DEEP) }}>
            <Animated.View style={{ transform: slide(-DEEP) }}>
              <Svg width={W} height={DEEP} viewBox={`0 ${CUT} ${W} ${DEEP}`}>
                <Defs><ClipPath id="logBody"><Path d={BODY} /></ClipPath></Defs>
                <G clipPath="url(#logBody)">
                  {layers.map(({ cat, y, h }, i) => <Rect key={cat} x={0} y={y + (i ? GAP / 2 : 0)} width={W} height={h - (i ? GAP / 2 : 0) + (i < layers.length - 1 ? -GAP / 2 : 6)} fill={CAT_INK[cat]} />)}
                </G>
              </Svg>
            </Animated.View>
          </Animated.View>
          <Svg width={W} height={H} style={{ position: 'absolute' }}>
            <Defs>
              <ClipPath id="logGlass"><Path d={BODY} /></ClipPath>
              <LinearGradient id="logShine" x1="0" x2="1" y1="0" y2="0"><Stop offset="0" stopColor="#fff" stopOpacity={0.22} /><Stop offset="0.16" stopColor="#fff" stopOpacity={0.02} /><Stop offset="0.78" stopColor="#000" stopOpacity={0} /><Stop offset="1" stopColor="#000" stopOpacity={0.3} /></LinearGradient>
              <LinearGradient id="logCap" x1="0" x2="1" y1="0" y2="0"><Stop offset="0" stopColor="#6d6570" /><Stop offset="0.3" stopColor="#4a444d" /><Stop offset="1" stopColor="#27242b" /></LinearGradient>
            </Defs>
            <G clipPath="url(#logGlass)"><Rect x={0} y={0} width={W} height={H} fill="url(#logShine)" /></G>
            <Rect x={20} y={118} width={6} height={146} rx={3} fill="#fff" fillOpacity={0.28} />
            <Path d={BODY} fill="none" stroke={ink(34)} strokeWidth={1.6} />
            <Rect x={42} y={2} width={36} height={28} rx={5} fill="url(#logCap)" />
            <Rect x={42} y={22} width={36} height={3} fill={C.gold} fillOpacity={0.7} />
          </Svg>
          {layers.map(({ cat, n, mid, name }) => {
            const at = (FLOOR - mid) / ROOM; // 술이 이 층의 가운데까지 차오르면 이름이 나타난다
            return (
              <Animated.View key={cat} style={{ position: 'absolute', left: 113, right: 0, top: mid - LEAST / 2, height: LEAST, flexDirection: 'row', alignItems: 'center', opacity: v.interpolate({ inputRange: [Math.max(0, at - 0.14), at + 0.02], outputRange: [0, 1], extrapolate: 'clamp' }) }}>
                <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: CAT_INK[cat] }} />
                <View style={{ width: 30, height: 1, backgroundColor: ink(18) }} />
                <T sb numberOfLines={1} maxFontSizeMultiplier={1.25} style={{ flex: 1, marginLeft: 13, fontSize: 16, letterSpacing: -0.3 }}>{name}</T>
                <T maxFontSizeMultiplier={1.25} style={{ fontSize: 16, color: C.muted }}>{n}</T>
              </Animated.View>
            );
          })}
        </View>
      </View>
    </Card>
  );
}
