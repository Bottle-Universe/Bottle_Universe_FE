// 내 취향 — 내 술의 맛에 이름("달콤한 오크파")을 붙이고 육각 그래프와 한마디로 보여 준다. 그래프에서 맛을 누르면 그 맛이 나는 내 술이 카드 아래에 놓이고, 주종을 고르면 그 주종의 모양으로 이어서 바뀐다.
// 무엇을 보고 어떻게 말하는지는 data/myTaste.ts 가 정한다. 맛을 아는 술이 없으면 아무것도 놓지 않는다.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Svg, { Circle, Defs, Line, Polygon, RadialGradient, Stop } from 'react-native-svg';
import { usePhoto } from '../../catalog/photos';
import { BU } from '../../data/bottles';
import type { Cat, TastedRecord } from '../../data/bottles';
import type { Likes } from '../../data/db';
import { SIDES, basisOf, kindsOf, likeOf, reach, say, showing, strongest, tasteOf, typeOf } from '../../data/myTaste';
import type { Own } from '../../data/myTaste';
import { displayName } from '../../data/names';
import { getLang, tr } from '../../i18n';
import { C, ink, type as typography } from '../../theme/tokens';
import { BottleThumb } from '../BottleDisplay';
import { CARD_BUDDY, CardBuddy } from '../buddy/CardBuddy';
import { Press, PressScale, Swap, Tone, motionReduced } from '../Motion';
import { Card, Chip, SectionHeader, T } from '../ui';

const PAD = 18;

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
      <Card solid style={{ paddingVertical: PAD }}>
        <View style={{ position: 'absolute', right: 6, top: 2 }}><CardBuddy /></View>
        <View style={{ paddingLeft: PAD, paddingRight: CARD_BUDDY.width + 12 }}>
          <Tone on={basisOf(mine)}>{(basis) => <T numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ ...typography.sub, lineHeight: 20, color: C.muted }}>{tr('My taste', '내 취향')} · {basis}</T>}</Tone>
          <Tone on={typeOf(mine)} ms={260}>{(name) => <T sb accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontSize: 26, letterSpacing: -0.6 }}>{name}</T>}</Tone>
        </View>
        <View style={{ marginTop: 4 }}><Graph width={width} sides={mine.sides} pick={pick} onPick={setChosen} /></View>
        <Tone on={say(mine).full} ms={260}>
          {/* 한 줄이든 두 줄이든 같은 높이로 — 아래의 것이 오르내리지 않게 */}
          {(words) => <View style={{ minHeight: 52, justifyContent: 'center', paddingHorizontal: 16 }}><T sb lineBreakStrategyIOS="hangul-word" style={{ fontSize: 17, lineHeight: 25, letterSpacing: -0.4, textAlign: 'center' }}>{words}</T></View>}
        </Tone>
        {cats.length > 1 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 16 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', gap: 8, paddingHorizontal: PAD }}>
            <Chip label={tr('All', '전체')} on={!cat} onPress={() => go(null)} />
            {cats.map(({ cat: c, n }) => <Chip key={c} label={`${BU.cats[c].ko} ${n}`} on={cat === c} onPress={() => go(cat === c ? null : c)} />)}
          </ScrollView>
        )}
      </Card>
      <Tone on={likeOf(pick, cat)} ms={220}>{(t) => <SectionHeader title={t} style={{ marginTop: 24 }} />}</Tone>
      <Shots id={`${cat}:${pick}`} list={showing(mine, pick, SHOTS)} width={width} onOpen={onOpen} />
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
          {[0.75, 0.25].map((r) => <Polygon key={r} points={ring(r)} fill="none" stroke={ink(7)} strokeWidth={1} />)}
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
                {(on) => <View style={{ height: 30, justifyContent: 'center', borderRadius: 15, paddingHorizontal: 10, backgroundColor: on ? C.accent : 'transparent' }}><T sb={on} maxFontSizeMultiplier={1.15} style={{ fontSize: 13.5, letterSpacing: -0.2, color: on ? C.night : ink(78) }}>{s.label}</T></View>}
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
const SHOTS = 3, GAP = 12, RIM = 6, NAME_H = 36; // 한 줄에 놓는 수, 사이, 사진 둘레의 상자, 이름 두 줄
function Shots({ id, list, width, onOpen }: { id: string; list: TastedRecord[]; width: number; onOpen: (id: string) => void }) {
  const w = (width - GAP * (SHOTS - 1)) / SHOTS, photo = Math.round(w * 1.08), [h, setH] = useState(photo + RIM * 2 + 8 + NAME_H);
  return (
    <View style={{ height: h }}>
      <Swap id={id} dy={0} sink={0} style={{ position: 'absolute', left: 0, right: 0, top: 0 }} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
        {list.length ? <View style={{ flexDirection: 'row', gap: GAP }}>{list.map((r) => <Shot key={r.id} r={r} w={w} photo={photo} onOpen={onOpen} />)}</View> : (
          <Card solid style={{ minHeight: photo + RIM * 2, alignItems: 'center', justifyContent: 'center', padding: 18 }}>
            <T lineBreakStrategyIOS="hangul-word" style={{ fontSize: 14, lineHeight: 21, color: C.muted, textAlign: 'center' }}>{tr('You haven’t met one like this yet', '아직 이런 맛의 술은 만나지 않았어요')}</T>
          </Card>
        )}
      </Swap>
    </View>
  );
}

function Shot({ r, w, photo, onOpen }: { r: TastedRecord; w: number; photo: number; onOpen: (id: string) => void }) {
  const uri = usePhoto(r.id), name = displayName(r);
  return (
    <PressScale accessibilityRole="button" accessibilityLabel={name} onPress={() => onOpen(r.id)} style={{ width: w }}>
      <View style={{ borderRadius: 18, padding: RIM, backgroundColor: C.solid }}><BottleThumb cat={r.cat} uri={uri} name={name} height={photo} /></View>
      <T sb numberOfLines={2} lineBreakStrategyIOS="hangul-word" style={{ minHeight: NAME_H, fontSize: 13, lineHeight: 18, letterSpacing: -0.2, marginTop: 8, paddingHorizontal: 3 }}>{name}</T>
    </PressScale>
  );
}
