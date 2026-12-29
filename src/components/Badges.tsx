// 배지 모음(나 탭) — 딴 배지는 빛나는 메달, 아직인 배지는 얼마나 왔는지를 둘레에 채워 보여 준다. 누르면 아래에 설명과 바로 가기가 열린다.
import React, { useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import type { QuestAction, QuestRow } from '../data/quests';
import { tr } from '../i18n';
import { useBU } from '../state/store';
import { C, ink, shadow } from '../theme/tokens';
import { QuestIcon } from './Icons';
import { FadePresence, PressScale, Reveal, useGrow } from './Motion';
import { Btn, Card, ProgressBar, T, Tag } from './ui';

const COLS = 4, GAP = 4;

// onReveal 은 설명이 놓였을 때 — 탭 바에 가리지 않게 화면이 끝까지 내려간다. onFold 는 설명을 접을 때, 그 높이와 함께
export function Badges({ quests, width, onReveal, onFold }: { quests: QuestRow[]; width: number; onReveal: () => void; onFold: (h: number) => void }) {
  const [pick, setPick] = useState<string | null>(null), open = quests.find((q) => q.ic === pick);
  const last = useRef(open), h = useRef(0), about = open ?? last.current; // 접히며 흐려지는 동안 보여 줄 마지막 설명
  if (open) last.current = open;
  const choose = (ic: string) => { if (ic === pick) onFold(h.current); setPick(ic === pick ? null : ic); };
  const tile = Math.floor((width - GAP * (COLS - 1)) / COLS);
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP }}>
        {quests.map((q) => <Badge key={q.ic} q={q} w={tile} on={q.ic === pick} onPress={() => choose(q.ic)} />)}
      </View>
      <FadePresence show={!!open} duration={240}>
        {about && <View key={about.ic} onLayout={(e) => { h.current = e.nativeEvent.layout.height; onReveal(); }}><About q={about} /></View>}
      </FadePresence>
    </>
  );
}

// 둘레를 도는 진행 — 처음 보일 때 0에서 차오른다
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
function Ring({ size, stroke, pct, children }: { size: number; stroke: number; pct: number; children: React.ReactNode }) {
  const r = (size - stroke) / 2, len = 2 * Math.PI * r, grow = useGrow(350, 1100);
  const offset = grow.interpolate({ inputRange: [0, 1], outputRange: [len, len * (1 - Math.max(0, Math.min(1, pct / 100)))] });
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={ink(10)} strokeWidth={stroke} fill="none" />
        {pct > 0 && <AnimatedCircle cx={size / 2} cy={size / 2} r={r} stroke={C.accent700} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${len} ${len}`} strokeDashoffset={offset} />}
      </Svg>
      {children}
    </View>
  );
}

function Badge({ q, w, on, onPress }: { q: QuestRow; w: number; on: boolean; onPress: () => void }) {
  const state = q.done ? tr('Earned', '획득') : `${q.cur} / ${q.max}`;
  return (
    <PressScale onPress={onPress} accessibilityRole="button" accessibilityState={{ expanded: on }} accessibilityLabel={`${q.name}, ${state}`}
      style={{ width: w, alignItems: 'center', paddingVertical: 12, paddingHorizontal: 4 }}>
      <FadePresence show={on} duration={180} style={StyleSheet.absoluteFill}><View style={{ flex: 1, borderRadius: 18, backgroundColor: C.elevated }} /></FadePresence>
      {q.done ? (
        <View style={[{ width: 58, height: 58, borderRadius: 29, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' }, shadow.md, { shadowColor: '#ffd9a8', shadowOpacity: 0.45, shadowRadius: 14 }]}>
          <QuestIcon ic={q.ic} size={26} color={C.night} />
        </View>
      ) : (
        <Ring size={58} stroke={3} pct={q.pct}><QuestIcon ic={q.ic} size={24} color={ink(q.cur > 0 ? 80 : 45)} /></Ring>
      )}
      <T sb numberOfLines={2} style={{ fontSize: 11.5, lineHeight: 15, textAlign: 'center', marginTop: 9, color: q.done ? C.text : ink(80) }}>{q.name}</T>
      <T style={{ fontSize: 10.5, color: q.done ? C.accent700 : C.muted, marginTop: 2, fontVariant: ['tabular-nums'] }}>{state}</T>
    </PressScale>
  );
}

// 고른 배지 — 무엇을 하면 되는지와 바로 가기
const GO: Record<NonNullable<QuestAction>, { label: () => string; to: Parameters<ReturnType<typeof useBU>['set']>[0] }> = {
  scan: { label: () => tr('Open scanner', '스캐너 열기'), to: { tab: 'scan' } },
  globe: { label: () => tr('Find on the globe', '지구본에서 찾기'), to: { tab: 'universe', uniMode: 'globe', sel: null, focus: null, filterOn: false, searchOn: false } },
};
function About({ q }: { q: QuestRow }) {
  const { set } = useBU(), go = q.action && GO[q.action];
  return (
    <Reveal dy={8}>
      <Card pad={18} style={{ marginTop: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T sb style={{ flex: 1, fontSize: 17 }}>{q.name}</T>
          {q.done ? <Tag>{tr('Earned', '획득 완료')}</Tag> : <T sb style={{ fontSize: 13, color: C.muted, fontVariant: ['tabular-nums'] }}>{q.cur + ' / ' + q.max}</T>}
        </View>
        <T lineBreakStrategyIOS="hangul-word" style={{ fontSize: 14, lineHeight: 21, color: C.muted, marginTop: 6 }}>{q.d}</T>
        {!q.done && <ProgressBar pct={q.pct} height={5} style={{ marginTop: 14 }} />}
        {go && <Btn label={go.label()} onPress={() => set(go.to)} style={{ marginTop: 16, alignSelf: 'flex-start' }} textStyle={{ fontSize: 13.5 }} />}
      </Card>
    </Reveal>
  );
}
