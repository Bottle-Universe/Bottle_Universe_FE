// 육각 그래프 — 내 취향의 모양. 안쪽의 가는 육각형이 보통 술이라, 그보다 바깥이면 보통보다 진하고 안쪽이면 연하다.
// onPick 을 주면(내 취향 화면) 맛을 눌러 고르고, 주지 않으면(프로필의 카드) 가장 두드러지는 맛에만 색을 넣어 모양만 보여 준다.
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, Defs, Line, Polygon, RadialGradient, Stop } from 'react-native-svg';
import { SIDES, reach, strongest } from '../../data/myTaste';
import { getLang, tr } from '../../i18n';
import { C, ink } from '../../theme/tokens';
import { Press, Tone, motionReduced } from '../Motion';
import { T } from '../ui';

const COS30 = Math.cos(Math.PI / 6);
const levelOf = (d: number) => (d > 0.3 ? tr('above average', '평균보다 진해요') : d < -0.3 ? tr('below average', '평균보다 연해요') : tr('about average', '평균이에요'));
interface Props { width: number; sides: number[]; pick?: number; onPick?: (k: number) => void }
export function TasteGraph({ width: W, sides, pick = strongest(sides), onPick }: Props) {
  const [most, up, down] = onPick ? [102, 46, 42] : [92, 34, 34]; // 육각형의 가장 큰 반지름, 위아래로 맛 이름이 놓일 자리
  const R = Math.min(most, (W / 2 - (getLang() === 'ko' ? 82 : 104)) / COS30), H = R * 2 + up + down, CX = W / 2, CY = R + up; // 좌우에도 이름이 놓일 자리를 남긴다
  const spot = (k: number, r: number): [number, number] => { const a = ((60 * k - 90) * Math.PI) / 180; return [CX + r * R * Math.cos(a), CY + r * R * Math.sin(a)]; };
  const shape = (rs: number[]) => rs.map((r, k) => spot(k, r).map((n) => n.toFixed(1)).join(',')).join(' '), ring = (r: number) => shape(SIDES.map(() => r));
  const v = useMorph(sides.map(reach), !onPick), [px, py] = spot(pick, v[pick]);
  // 이름이 아니라 꼭짓점 둘레를 눌러도 그 맛을 고른다
  const near = (x: number, y: number) => (Math.round((Math.atan2(y - CY, x - CX) * 180) / Math.PI / 60 + 1.5) + SIDES.length) % SIDES.length;

  const paint = onPick ? 'myTaste' : 'myTasteCard'; // 웹에서는 그림마다 이름이 달라야 저마다의 색을 쓴다
  const drawing = (
    <Svg width={W} height={H} pointerEvents="none">
      <Defs><RadialGradient id={paint} gradientUnits="userSpaceOnUse" cx={CX} cy={CY} r={R}><Stop offset="0" stopColor={C.gold} stopOpacity={0.06} /><Stop offset="1" stopColor={C.gold} stopOpacity={0.5} /></RadialGradient></Defs>
      <Polygon points={ring(1)} fill={ink(3)} stroke={ink(16)} strokeWidth={1} />
      {!onPick && <Polygon points={ring(reach(0))} fill="none" stroke={ink(9)} strokeWidth={1} />}
      {SIDES.map((_, k) => { const [x, y] = spot(k, 1); return <Line key={k} x1={CX} y1={CY} x2={x} y2={y} stroke={ink(7)} strokeWidth={1} />; })}
      <Polygon points={shape(v)} fill="none" stroke={C.gold} strokeOpacity={0.12} strokeWidth={10} strokeLinejoin="round" />
      <Polygon points={shape(v)} fill={`url(#${paint})`} stroke={C.gold} strokeWidth={2.2} strokeLinejoin="round" />
      {onPick && <Polygon points={ring(reach(0))} fill="none" stroke={ink(48)} strokeWidth={1} strokeDasharray="4 4" />}
      {v.map((r, k) => { const [x, y] = spot(k, r); return onPick && k === pick ? null : <Circle key={k} cx={x} cy={y} r={3.4} fill={C.gold} />; })}
      {onPick && <><Circle cx={px} cy={py} r={12} fill={C.gold} opacity={0.24} /><Circle cx={px} cy={py} r={6} fill={C.accent} stroke={C.gold} strokeWidth={2.4} /></>}
    </Svg>
  );
  return (
    <View style={{ width: W, height: H }}>
      {onPick ? <Pressable accessible={false} importantForAccessibility="no" onPress={({ nativeEvent: e }) => onPick(near(e.locationX, e.locationY))}>{drawing}</Pressable> : drawing}
      {SIDES.map((s, k) => {
        const [x, y] = spot(k, 1), at = k % 3 === 0 ? { left: 0, right: 0, alignItems: 'center' as const, top: k ? y + 5 : y - 35 } : { top: y - 15, ...(k < 3 ? { left: x + 3 } : { right: W - x + 3 }) };
        const name = (
          <Tone on={k === pick}>
            {(on) => <View style={{ height: 30, justifyContent: 'center', borderRadius: 15, paddingHorizontal: 10, backgroundColor: on && onPick ? C.goldSolid : 'transparent' }}><T sb={on} maxFontSizeMultiplier={1.15} style={{ fontSize: 13.5, letterSpacing: -0.2, color: on ? C.gold : ink(78) }}>{s.label}</T></View>}
          </Tone>
        );
        return (
          <View key={k} pointerEvents="box-none" style={{ position: 'absolute', ...at }}>
            {onPick ? <Press accessibilityRole="button" accessibilityLabel={`${s.label}, ${levelOf(sides[k])}`} accessibilityState={{ selected: k === pick }} hitSlop={8} onPress={() => onPick(k)}>{name}</Press> : name}
          </View>
        );
      })}
      {onPick && (
        <View pointerEvents="none" style={{ position: 'absolute', right: 18, bottom: 17, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Svg width={16} height={2}><Line x1={0} y1={1} x2={16} y2={1} stroke={ink(55)} strokeWidth={1.4} strokeDasharray="4 2.6" /></Svg>
          <T maxFontSizeMultiplier={1.15} style={{ fontSize: 12, color: C.muted }}>{tr('Average', '평균')}</T>
        </View>
      )}
    </View>
  );
}

// 값이 바뀌면 앞의 모양에서 이어서 움직인다. grow 면 처음에도 화면이 올라온 다음 보통에서 내 모양으로 벌어진다 — 카드에서 본 모양을 이어 보는 내 취향 화면은 처음부터 그 모양이다
const MORPH = 620, FIRST = 160;
function useMorph(to: number[], grow: boolean): number[] {
  const [v, setV] = useState(() => (grow && !motionReduced() ? to.map(() => reach(0)) : to)), now = useRef(v), wait = useRef(grow ? FIRST : 0), key = to.map((n) => n.toFixed(3)).join();
  useEffect(() => {
    if (now.current === to) return;
    if (motionReduced()) { now.current = to; setV(to); return; }
    const from = now.current, start = Date.now() + wait.current;
    let id = 0;
    const step = () => {
      const p = Math.max(0, Math.min(1, (Date.now() - start) / MORPH)), q = p - 1, e = 1 + 1.9 * q * q * q + 0.9 * q * q; // 끝에서 살짝 넘었다가 돌아온다
      now.current = to.map((t, k) => from[k] + (t - from[k]) * e);
      setV(now.current);
      if (p > 0) wait.current = 0;
      if (p < 1) id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}
