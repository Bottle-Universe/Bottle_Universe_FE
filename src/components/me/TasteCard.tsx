// 내 취향 — 내 술의 맛에 이름("달콤한 오크파")과 한마디를 붙이고 육각 그래프로 보여 준다. 그래프에서 맛을 누르면 그 맛이 나는 내 술이 카드 아래에 놓이고, 주종을 고르면 그 주종의 모양으로 이어서 바뀐다.
// 무엇을 보고 어떻게 말하는지는 data/myTaste.ts 가 정한다. 맛을 아는 술이 없으면 아무것도 놓지 않는다.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, Defs, Line, Polygon, RadialGradient, Stop } from 'react-native-svg';
import { BU } from '../../data/bottles';
import type { Cat, TastedRecord } from '../../data/bottles';
import type { Likes } from '../../data/db';
import { SIDES, basisOf, kindsOf, likeOf, reach, say, showing, strongest, tasteOf, typeOf } from '../../data/myTaste';
import type { Own } from '../../data/myTaste';
import { displayName } from '../../data/names';
import { getLang, tr } from '../../i18n';
import { C, ink } from '../../theme/tokens';
import { useScreenWidth } from '../../theme/useAtlasInsets';
import { CARD_BUDDY, CardBuddy } from '../buddy/CardBuddy';
import { COLS, GAP, Pic, cellOf } from '../log/Pic';
import { Press, PressScale, Swap, Tone, motionReduced } from '../Motion';
import { Card, SectionHeader, Segmented, T } from '../ui';

const PAD = 18, PEEK = 34; // 길잡이가 카드 위로 내민 높이

export function TasteCard({ own, likes, width, onOpen }: { own: Own[]; likes: Likes; width: number; onOpen: (id: string) => void }) {
  const [kind, setKind] = useState<Cat | null>(null), [chosen, setChosen] = useState<number | null>(null); // 고른 맛. null 이면 가장 두드러지는 맛
  const cats = useMemo(() => kindsOf(own.map(({ r }) => r)), [own]);
  const cat = cats.some((k) => k.cat === kind) ? kind : null; // 그 주종의 마지막 기록을 지웠으면 전체로
  const mine = useMemo(() => tasteOf(own, likes, cat), [own, likes, cat]);
  if (!mine) return null;

  const pick = chosen ?? strongest(mine.sides);
  const go = (c: Cat | null) => { setKind(c); setChosen(null); };
  return (
    <>
      <Tone on={basisOf(mine)}>{(basis) => <SectionHeader title={tr('My taste', '내 취향')} right={basis} style={{ marginTop: 0, justifyContent: 'flex-start', alignItems: 'baseline', paddingRight: CARD_BUDDY.width + 14 }} />}</Tone>
      <View>
        <Card solid style={{ paddingVertical: PAD }}>
          <View style={{ paddingLeft: PAD, paddingRight: CARD_BUDDY.width + 20 }}>
            <Tone on={typeOf(mine)} ms={260}>{(name) => <T sb accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontSize: 26, letterSpacing: -0.6 }}>{name}</T>}</Tone>
            {/* 한 줄이든 두 줄이든 같은 높이로 — 아래의 것이 오르내리지 않게 */}
            <Tone on={say(mine)} ms={260}>{(words) => <T lineBreakStrategyIOS="hangul-word" style={{ minHeight: 42, marginTop: 4, fontSize: 14.5, lineHeight: 21, letterSpacing: -0.2, color: C.muted }}>{words}</T>}</Tone>
          </View>
          <View style={{ marginTop: 8 }}><Graph width={width} sides={mine.sides} pick={pick} onPick={setChosen} /></View>
          {cats.length > 1 && (
            <Segmented<Cat | 'all'> role="button" value={cat ?? 'all'} options={[{ key: 'all', label: tr('All', '전체') }, ...cats.map(({ cat: c }) => ({ key: c, label: BU.cats[c].ko }))]}
              onChange={(k) => go(k === 'all' ? null : k)} round={18} fontSize={13} padY={7} style={{ marginTop: 14, marginHorizontal: PAD }} />
          )}
        </Card>
        {/* 카드 안에 두면 뛰거나 팔을 흔들 때 카드 끝에 잘린다 */}
        <View style={{ position: 'absolute', right: 14, top: -PEEK }}><CardBuddy /></View>
      </View>
      <Tone on={likeOf(pick, cat)} ms={220}>{(t) => <SectionHeader title={t} style={{ marginTop: 26 }} />}</Tone>
      <Shots id={`${cat}:${pick}`} list={showing(mine, pick, COLS)} onOpen={onOpen} />
    </>
  );
}

// ── 육각 그래프 ── 점선은 보통 술. 그보다 바깥이면 보통보다 진하고, 안쪽이면 연하다
const COS30 = Math.cos(Math.PI / 6);
const levelOf = (d: number) => (d > 0.3 ? tr('above average', '평균보다 진해요') : d < -0.3 ? tr('below average', '평균보다 연해요') : tr('about average', '평균이에요'));
function Graph({ width: W, sides, pick, onPick }: { width: number; sides: number[]; pick: number; onPick: (k: number) => void }) {
  const R = Math.min(102, (W / 2 - (getLang() === 'ko' ? 82 : 104)) / COS30), H = R * 2 + 88, CX = W / 2, CY = R + 46; // 좌우에는 맛 이름이 놓일 자리를 남긴다
  const spot = (k: number, r: number): [number, number] => { const a = ((60 * k - 90) * Math.PI) / 180; return [CX + r * R * Math.cos(a), CY + r * R * Math.sin(a)]; };
  const shape = (rs: number[]) => rs.map((r, k) => spot(k, r).map((n) => n.toFixed(1)).join(',')).join(' '), ring = (r: number) => shape(SIDES.map(() => r));
  const v = useMorph(sides.map(reach)), [px, py] = spot(pick, v[pick]);
  // 이름이 아니라 꼭짓점 둘레를 눌러도 그 맛을 고른다
  const near = (x: number, y: number) => (Math.round((Math.atan2(y - CY, x - CX) * 180) / Math.PI / 60 + 1.5) + SIDES.length) % SIDES.length;
  return (
    <View style={{ width: W, height: H }}>
      <Pressable accessible={false} importantForAccessibility="no" onPress={({ nativeEvent: e }) => onPick(near(e.locationX, e.locationY))}>
        <Svg width={W} height={H} pointerEvents="none">
          <Defs><RadialGradient id="myTaste" gradientUnits="userSpaceOnUse" cx={CX} cy={CY} r={R}><Stop offset="0" stopColor={C.gold} stopOpacity={0.06} /><Stop offset="1" stopColor={C.gold} stopOpacity={0.5} /></RadialGradient></Defs>
          <Polygon points={ring(1)} fill={ink(3)} stroke={ink(16)} strokeWidth={1} />
          {SIDES.map((_, k) => { const [x, y] = spot(k, 1); return <Line key={k} x1={CX} y1={CY} x2={x} y2={y} stroke={ink(7)} strokeWidth={1} />; })}
          <Polygon points={shape(v)} fill="none" stroke={C.gold} strokeOpacity={0.12} strokeWidth={10} strokeLinejoin="round" />
          <Polygon points={shape(v)} fill="url(#myTaste)" stroke={C.gold} strokeWidth={2.2} strokeLinejoin="round" />
          <Polygon points={ring(reach(0))} fill="none" stroke={ink(48)} strokeWidth={1} strokeDasharray="4 4" />
          {v.map((r, k) => { const [x, y] = spot(k, r); return k === pick ? null : <Circle key={k} cx={x} cy={y} r={3.4} fill={C.gold} />; })}
          <Circle cx={px} cy={py} r={12} fill={C.gold} opacity={0.24} />
          <Circle cx={px} cy={py} r={6} fill={C.accent} stroke={C.gold} strokeWidth={2.4} />
        </Svg>
      </Pressable>
      {SIDES.map((s, k) => {
        const [x, y] = spot(k, 1), at = k % 3 === 0 ? { left: 0, right: 0, alignItems: 'center' as const, top: k ? y + 5 : y - 35 } : { top: y - 15, ...(k < 3 ? { left: x + 3 } : { right: W - x + 3 }) };
        return (
          <View key={k} pointerEvents="box-none" style={{ position: 'absolute', ...at }}>
            <Press accessibilityRole="button" accessibilityLabel={`${s.label}, ${levelOf(sides[k])}`} accessibilityState={{ selected: k === pick }} hitSlop={8} onPress={() => onPick(k)}>
              <Tone on={k === pick}>
                {(on) => <View style={{ height: 30, justifyContent: 'center', borderRadius: 15, paddingHorizontal: 10, backgroundColor: on ? C.goldSolid : 'transparent' }}><T sb={on} maxFontSizeMultiplier={1.15} style={{ fontSize: 13.5, letterSpacing: -0.2, color: on ? C.gold : ink(78) }}>{s.label}</T></View>}
              </Tone>
            </Press>
          </View>
        );
      })}
      <View pointerEvents="none" style={{ position: 'absolute', right: 18, bottom: 17, flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Svg width={16} height={2}><Line x1={0} y1={1} x2={16} y2={1} stroke={ink(55)} strokeWidth={1.4} strokeDasharray="4 2.6" /></Svg>
        <T maxFontSizeMultiplier={1.15} style={{ fontSize: 12, color: C.muted }}>{tr('Average', '평균')}</T>
      </View>
    </View>
  );
}

// 값이 바뀌면 앞의 모양에서 이어서 움직인다. 처음에는 화면이 올라온 다음 보통(점선)에서 내 모양으로 벌어진다
const MORPH = 620, FIRST = 160;
function useMorph(to: number[]): number[] {
  const [v, setV] = useState(() => (motionReduced() ? to : to.map(() => reach(0)))), now = useRef(v), wait = useRef(FIRST), key = to.map((n) => n.toFixed(3)).join();
  useEffect(() => {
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

// ── 그 맛이 나는 내 술 ── 맛이나 주종을 바꾸면 앞의 사진은 그대로 흐려지고 새 사진이 떠오른다
function Shots({ id, list, onOpen }: { id: string; list: TastedRecord[]; onOpen: (id: string) => void }) {
  const cell = cellOf(useScreenWidth()), [h, setH] = useState(cell.h + 26); // 사진과 이름 한 줄
  return (
    <View style={{ height: h }}>
      <Swap id={id} dy={0} sink={0} style={{ position: 'absolute', left: 0, right: 0, top: 0 }} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
        {list.length ? (
          <View style={{ flexDirection: 'row', gap: GAP }}>
            {list.map((r) => <PressScale key={r.id} accessibilityRole="button" accessibilityLabel={displayName(r)} onPress={() => onOpen(r.id)} style={{ width: cell.w }}><Pic r={r} h={cell.h} small /></PressScale>)}
          </View>
        ) : (
          <Card solid style={{ minHeight: cell.h + 26, alignItems: 'center', justifyContent: 'center', padding: 18 }}>
            <T lineBreakStrategyIOS="hangul-word" style={{ fontSize: 14, lineHeight: 21, color: C.muted, textAlign: 'center' }}>{tr('You haven’t met one like this yet', '아직 이런 맛의 술은 만나지 않았어요')}</T>
          </Card>
        )}
      </Swap>
    </View>
  );
}
