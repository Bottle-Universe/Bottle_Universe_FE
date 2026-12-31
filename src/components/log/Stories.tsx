// 숫자로 본 기록 — 기록이 하는 이야기를 한 장에 하나씩, 옆으로 넘겨 본다. 무슨 이야기를 할지는 data/myLog.ts 가 정한다.
// 그림은 그 카드가 화면에 보이기 시작한 때부터 움직인다 — 아무도 보지 않는 동안 차오르고 끝나지 않게.
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Image, ScrollView, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, ClipPath, Defs, G, LinearGradient as Shade, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { BU } from '../../data/bottles';
import { pour } from '../../data/myLog';
import type { Story } from '../../data/myLog';
import { tr } from '../../i18n';
import { C, CAT_INK, font, ink } from '../../theme/tokens';
import { PressScale, motionReduced, useGrow } from '../Motion';
import { T } from '../ui';
import { ART } from './art';
import { SIDE } from './Pic';

const W = 230, H = 300, GAP = 12;
const PEEK = 230; // 화면 아래 끝에서 이만큼 올라와야 보인 것으로 친다. 아래쪽은 탭 바에 가려 있다
interface Look { s: Story; on: boolean } // on 은 화면에 보이는지 — 그때부터 그림이 움직인다
const LOOK: Record<Story['key'], { tone: [string, string]; Art: React.ComponentType<Look> }> = {
  oak: { tone: ['#5a361b', '#2a1a0f'], Art: Barrel }, far: { tone: ['#1b2c5e', '#0a0f24'], Art: Moonward }, old: { tone: ['#6b2140', '#280d1a'], Art: Wine }, kinds: { tone: ['#3c3a5c', '#15141f'], Art: Bottle },
};

// scrolled 에는 이 묶음이 놓인 화면이 얼마나 밀려 올라갔는지를 듣는 함수를 넣어 둔다 — 보이기 시작했을 때 화면 전체가 아니라 카드만 다시 그리게
export type Scrolled = React.RefObject<((y: number) => void) | null>;
export function Stories({ list, width, scrolled, onOpen }: { list: Story[]; width: number; scrolled: Scrolled; onOpen: (id: string) => void }) {
  const { height } = useWindowDimensions(), at = useRef({ top: Infinity, x: 0, y: 0 }).current, [seen, setSeen] = useState(0); // 지금까지 보인 장수
  const look = () => { if (at.y + height > at.top + PEEK) setSeen((n) => Math.max(n, Math.ceil((at.x + width + SIDE - W * 0.4) / (W + GAP)))); };
  useEffect(() => { scrolled.current = (y) => { at.y = y; look(); }; });
  const page = (s: Story, i: number, w: number) => <Page key={s.key} s={s} w={w} on={i < seen || motionReduced()} onOpen={onOpen} />;
  return (
    <View onLayout={(e) => { at.top = e.nativeEvent.layout.y; look(); }} style={{ marginTop: 26 }}>
      <T sb accessibilityRole="header" style={{ fontSize: 19, letterSpacing: -0.4, paddingHorizontal: 2, marginBottom: 11 }}>{tr('By the numbers', '숫자로 본 기록')}</T>
      {list.length === 1 ? page(list[0], 0, width) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} scrollsToTop={false} snapToInterval={W + GAP} decelerationRate="fast" onScroll={(e) => { at.x = e.nativeEvent.contentOffset.x; look(); }} scrollEventThrottle={32}
          style={{ marginHorizontal: -SIDE }} contentContainerStyle={{ gap: GAP, paddingHorizontal: SIDE }}>
          {list.map((s, i) => page(s, i, W))}
        </ScrollView>
      )}
    </View>
  );
}

function Page({ s, w, on, onOpen }: Look & { w: number; onOpen: (id: string) => void }) {
  const { tone, Art } = LOOK[s.key], { of, kinds } = s;
  const card = (
    <LinearGradient colors={tone} start={{ x: 0.4, y: 0 }} end={{ x: 0.6, y: 1 }} style={{ width: w, height: H, borderRadius: 22, overflow: 'hidden' }}>
      <View pointerEvents="none" style={{ position: 'absolute', right: 0, top: 0, width: W, height: H }}><Art s={s} on={on} /></View>
      <View style={{ paddingTop: 20, paddingLeft: 20, paddingRight: 12 }}>
        <T numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ fontSize: 14, lineHeight: 20, color: 'rgba(255,255,255,0.82)' }}>{s.title}</T>
        <T sb={!!kinds} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1.1} style={{ lineHeight: 62, marginTop: 2, ...(kinds ? { fontSize: 42, letterSpacing: -1.4 } : { fontFamily: font.semibold, fontSize: 56, letterSpacing: -2.2 }) }}>
          {s.num}<T sb style={{ fontSize: 25, letterSpacing: -0.6 }}>{s.unit}</T>
        </T>
        <T numberOfLines={2} lineBreakStrategyIOS="hangul-word" maxFontSizeMultiplier={1.15} style={{ fontSize: 13, lineHeight: 19, color: 'rgba(255,255,255,0.72)' }}>{s.note}</T>
      </View>
    </LinearGradient>
  );
  const label = [s.title, s.num + s.unit, s.note, ...(kinds ?? []).map((k) => `${BU.cats[k.cat].ko} ${k.n}`)].join(', ');
  return of ? <PressScale accessibilityRole="button" accessibilityLabel={label} onPress={() => onOpen(of.id)}>{card}</PressScale> : <View accessible accessibilityLabel={label}>{card}</View>;
}

// 오크통의 뚜껑 — 폭이 조금씩 다른 널을 둥글게 잘라 쇠테를 둘렀다
const R = 112, PLANKS = [[22, '#a4703d'], [27, '#b27d46'], [24, '#986536'], [28, '#ad763f'], [25, '#bb854c'], [29, '#a06b39'], [23, '#b37c45'], [26, '#956234'], [24, '#a87240']] as const;
const STAVES = PLANKS.map(([w, tone], i) => ({ w, tone, x: PLANKS.slice(0, i).reduce((sum, p) => sum + p[0], -114) }));
function Barrel() {
  return (
    <Svg width={W} height={H}>
      <Defs>
        <ClipPath id="logHead"><Circle cx={0} cy={0} r={R} /></ClipPath>
        <RadialGradient id="logWood" cx="0.4" cy="0.25" r="0.95"><Stop offset="0" stopColor="#ffdca4" stopOpacity={0.28} /><Stop offset="0.55" stopColor="#000" stopOpacity={0.04} /><Stop offset="1" stopColor="#000" stopOpacity={0.55} /></RadialGradient>
      </Defs>
      <G transform="translate(115 281)">
        <Circle cx={0} cy={0} r={R + 13} fill="#241811" />
        <Circle cx={0} cy={0} r={R + 12} fill="none" stroke="#7b7370" strokeWidth={3} />
        <Circle cx={0} cy={0} r={R + 6} fill="none" stroke="#4b4543" strokeWidth={7} />
        <G clipPath="url(#logHead)">
          {STAVES.map(({ x, w, tone }) => <Rect key={x} x={x} y={-R} width={w} height={R * 2} fill={tone} />)}
          <Path d={STAVES.map(({ x }) => `M${x} ${-R}V${R}`).join('')} stroke="#5b3a1c" strokeWidth={1.6} />
          <Circle cx={0} cy={0} r={R} fill="url(#logWood)" />
        </G>
      </G>
    </Svg>
  );
}

// 지구에서 달까지 — 건너온 만큼 길에 불이 켜진다
const WAY = [[44, 262], [70, 196], [128, 176], [176, 206]], [P0, P1, P2, P3] = WAY;
const TRACK = Array.from({ length: 65 }, (_, i) => { const t = i / 64, u = 1 - t; return [0, 1].map((k) => u * u * u * P0[k] + 3 * u * u * t * P1[k] + 3 * u * t * t * P2[k] + t * t * t * P3[k]); });
const REACHED = TRACK.reduce<number[]>((all, [x, y], i) => [...all, i ? all[i - 1] + Math.hypot(x - TRACK[i - 1][0], y - TRACK[i - 1][1]) : 0], []), LONG = REACHED[64];
const ROUTE = `M${P0.join(' ')}C${[P1, P2, P3].map((p) => p.join(' ')).join(' ')}`;
// 동아시아를 앞에 둔 육지 — 앱에 든 나라 지도를 반지름 23 의 공에 비춰 단순하게 줄인 것
const LAND = 'M-21.3 9.8l-1.8-5.6l-.3-6.1l1.2-5.8l2.7-5.4l2.6-3.2l-2.9 5.3l.5-.5l.1 2.2l1.3-1.5l-.5-1l.8-1.2l1.3 1.4l1.4-2l-1.2 .3l.2-.9l-2.6 1.9l2.6-3.8l-2.1 2.4l2.2-2.9l-1.4 .6l2.5-2.3l-.6 1.1l3.1-1.6l-1.2 1.5l2-.2l2-1.6l-3.5 1l2.5-1.7l3 .2l-2.4 1.8l2-.5l-.4 .5l2.3 .8l1.5-1l-1.6 1.7l1.2-.1l.7-1.5l.3 .9l.9-.7l2.2-.9l.9 .6l-1 .7l3.3 .4l6.6-1.5l.5 .5l-1 0l.1 .8l1.1 .2l-.8 1.7l1.3 2.1l-.1 1l-1.3-1.6l-.4-2.4l-.4 1.5l-2.1 .7l-.8 1.7l1.5 .2l.5 1.8l-2.5 3.7l.9 1.7l-.8 .4l-.2-1.3l-.8-.8l-.9 .6l.1-.9l-1.2 .7l1.6 .6l-1 1.1l1.1 1.9l-.7 1.9l-3.4 2.1l-1.4-.3l-.4 .8l1.4 2.5l-1.2 1.2l-.7 .3l-1.7-1.9l-.4 1.5l1.9 3.1l-2.3-2.7l0-3.3l-1.3 .1l-1-3.2l-3.9 2.4l-1.4 2.6l-.5-5.8l-.7 .3l-.6-2.3l-2.7-1.9l-.2-1.9l-.6 2.5l1.3-.1l.2 1.9l-1.6 1.4l-2.4 .1l1.2-7.8l-1.5 6.3l.2 2.4l1.2 1l-2.2 4.1l2.2 7.9zM11.1 9.1l3.1 1.8l-3.9 .2l-2.8-1.7zM-1 8.6l2.9-1.9l1 .6l-.5 1.2l-1.3 2.3l-1.8-.4zM-6.1 7.1l3.7 3.2l-.1 1.1l-1.3-.7zM-1.6-21.7l-4-.3l1.8-1.2l4.1 .6zM11.6 12.2l2 3.3l-3.5 3.8l-3.7-.8l-4.9 1.2l-1-2l.2-1.2l2.7-.7l2-1.9l1.3 .2l1-1.4l1.6 0l-.5 1l1.7 .5z';
const AnimatedPath = Animated.createAnimatedComponent(Path), AnimatedCircle = Animated.createAnimatedComponent(Circle);
function Moonward({ s: { part = 0 }, on }: Look) {
  const v = useGrow(400, 1300, false, on), [x, y] = TRACK[REACHED.findIndex((far) => far >= LONG * part - 0.01)], gone = LONG * part;
  return (
    <Svg width={W} height={H}>
      <Defs>
        <RadialGradient id="logMoon" cx="0.34" cy="0.3" r="0.8"><Stop offset="0" stopColor="#fdf6e6" /><Stop offset="0.6" stopColor="#cfc8ba" /><Stop offset="1" stopColor="#7e7a78" /></RadialGradient>
        <RadialGradient id="logHalo"><Stop offset="0.55" stopColor="#ffeec9" stopOpacity={0.3} /><Stop offset="1" stopColor="#ffeec9" stopOpacity={0} /></RadialGradient>
        <ClipPath id="logEarth"><Circle cx={0} cy={0} r={23} /></ClipPath>
      </Defs>
      <Path d={ROUTE} fill="none" stroke="#fff" strokeOpacity={0.28} strokeWidth={2} strokeDasharray="1 7" strokeLinecap="round" />
      <AnimatedPath d={ROUTE} fill="none" stroke={C.gold} strokeWidth={2.6} strokeLinecap="round" strokeDasharray={`${gone} ${LONG * 2}`} strokeDashoffset={v.interpolate({ inputRange: [0, 1], outputRange: [gone, 0] })} />
      <G transform="translate(190 246)">
        <Circle cx={0} cy={0} r={84} fill="url(#logHalo)" />
        <Circle cx={0} cy={0} r={52} fill="url(#logMoon)" />
        {[[-14, -16, 10], [16, 4, 14], [-20, 18, 8], [8, -32, 5], [4, 30, 6]].map(([cx, cy, r]) => <Circle key={cx} cx={cx} cy={cy} r={r} fill="#8f8a84" fillOpacity={0.42} />)}
      </G>
      <AnimatedCircle cx={x} cy={y} r={4.5} fill={C.accent} opacity={v.interpolate({ inputRange: [0, 0.8, 0.95], outputRange: [0, 0, 1], extrapolate: 'clamp' })} />
      <G transform="translate(44 262)">
        <Circle cx={0} cy={0} r={30} fill="#7ea6ff" fillOpacity={0.18} />
        <Circle cx={0} cy={0} r={23} fill="#24448a" />
        <G clipPath="url(#logEarth)"><Path d={LAND} fill="#7fb08a" stroke="#7fb08a" strokeWidth={0.5} strokeLinejoin="round" /></G>
      </G>
    </Svg>
  );
}

function Wine({ s: { of } }: { s: Story }) {
  return (
    <>
      <Svg width={W} height={H}>
        <Defs><RadialGradient id="logGlow"><Stop offset="0" stopColor="#ffd9a8" stopOpacity={0.5} /><Stop offset="1" stopColor="#ffd9a8" stopOpacity={0} /></RadialGradient></Defs>
        <Circle cx={150} cy={250} r={110} fill="url(#logGlow)" />
      </Svg>
      <Image source={ART[of?.cl === 'white' || of?.cl === 'spark' ? of.cl : 'red']} fadeDuration={0} style={{ position: 'absolute', left: 118, top: 146, width: 66, height: 218, transform: [{ rotate: '9deg' }] }} />
    </>
  );
}

// 내가 만난 주종이 층층이 담긴 병 — 가장 자주 만난 주종이 맨 위. 바닥에서부터 차오르고, 술이 그 층의 가운데까지 오면 이름이 나타난다
const GLASS = 'M155 128V142C155 164 122 160 122 188V266Q122 284 140 284H196Q214 284 214 266V188C214 160 181 164 181 142V128Z';
const TOP = 172, FLOOR = 282, ROOM = FLOOR - TOP, LEAST = 21; // 술이 담기는 높이 — 어깨까지. LEAST 는 한 층의 가장 낮은 높이(이름 한 줄이 들어간다)
const FLAT = { position: 'absolute' } as const;
function Bottle({ s: { kinds = [] }, on }: Look) {
  const v = useGrow(250, 1200, true, on), high = pour(kinds.map((k) => k.n), ROOM, LEAST);
  const layers = kinds.map((k, i) => { const y = TOP + high.slice(0, i).reduce((a, b) => a + b, 0); return { ...k, y, h: high[i], mid: y + high[i] / 2 }; });
  const slide = (from: number) => [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }) }];
  return (
    <>
      <Svg width={W} height={H} style={FLAT}><Path d={GLASS} fill={ink(7)} /></Svg>
      {/* 창은 아래에서 올라오고 그 안의 그림은 그만큼 거꾸로 움직여, 술이 제자리에서 차오르는 것처럼 보인다 */}
      <Animated.View style={{ ...FLAT, top: TOP, width: W, height: H - TOP, overflow: 'hidden', transform: slide(H - TOP) }}>
        <Animated.View style={{ transform: slide(TOP - H) }}>
          <Svg width={W} height={H - TOP} viewBox={`0 ${TOP} ${W} ${H - TOP}`}>
            <Defs><ClipPath id="logBody"><Path d={GLASS} /></ClipPath></Defs>
            <G clipPath="url(#logBody)">{layers.map(({ cat, y, h }, i) => <Rect key={cat} x={0} y={y} width={W} height={i < layers.length - 1 ? h - 2 : H} fill={CAT_INK[cat]} />)}</G>
          </Svg>
        </Animated.View>
      </Animated.View>
      <Svg width={W} height={H} style={FLAT}>
        <Defs>
          <ClipPath id="logGlass"><Path d={GLASS} /></ClipPath>
          <Shade id="logShine" x1="0" x2="1" y1="0" y2="0"><Stop offset="0" stopColor="#fff" stopOpacity={0.24} /><Stop offset="0.16" stopColor="#fff" stopOpacity={0.02} /><Stop offset="0.76" stopColor="#000" stopOpacity={0} /><Stop offset="1" stopColor="#000" stopOpacity={0.32} /></Shade>
          <Shade id="logCap" x1="0" x2="1" y1="0" y2="0"><Stop offset="0" stopColor="#7d7690" /><Stop offset="0.3" stopColor="#565069" /><Stop offset="1" stopColor="#2b2838" /></Shade>
        </Defs>
        <G clipPath="url(#logGlass)"><Rect x={122} y={128} width={92} height={H - 128} fill="url(#logShine)" /></G>
        <Rect x={131} y={196} width={5} height={72} rx={2.5} fill="#fff" fillOpacity={0.3} />
        <Path d={GLASS} fill="none" stroke={ink(36)} strokeWidth={1.6} />
        <Rect x={152} y={112} width={32} height={24} rx={5} fill="url(#logCap)" />
        <Rect x={152} y={129} width={32} height={3} fill={C.gold} fillOpacity={0.7} />
      </Svg>
      {layers.map(({ cat, n, mid }) => {
        const at = (FLOOR - mid) / ROOM;
        return (
          <Animated.View key={cat} style={{ ...FLAT, left: 20, width: 98, top: mid - LEAST / 2, height: LEAST, flexDirection: 'row', alignItems: 'center', gap: 5, opacity: v.interpolate({ inputRange: [Math.max(0, at - 0.14), at + 0.02], outputRange: [0, 1], extrapolate: 'clamp' }) }}>
            <T sb numberOfLines={1} maxFontSizeMultiplier={1.15} style={{ fontSize: 13.5, letterSpacing: -0.2 }}>{BU.cats[cat].ko}</T>
            <T maxFontSizeMultiplier={1.15} style={{ fontSize: 13.5, color: 'rgba(255,255,255,0.72)' }}>{n}</T>
            <View style={{ flex: 1, height: 1, backgroundColor: ink(22) }} />
          </Animated.View>
        );
      })}
    </>
  );
}
