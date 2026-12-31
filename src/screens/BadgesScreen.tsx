// 배지 — 다음에 받을 배지는 어디까지 왔는지를 둘레에 채워 위에, 받은 배지는 빛나는 메달로 아래에 놓는다. 프로필 탭의 '배지' 줄에서 연다.
// 진행은 시음 기록에서 계산한다(data/quests.ts).
import React, { useMemo } from 'react';
import { Animated, ScrollView, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { Cosmos } from '../components/Cosmos';
import { CheckIcon, QuestIcon } from '../components/Icons';
import { useGrow } from '../components/Motion';
import { CLOSE_BAR_H, Card, CloseBar, Divider, SectionHeader, T, useBarScroll } from '../components/ui';
import { computeQuestData } from '../data/quests';
import type { QuestRow } from '../data/quests';
import { tr, useLang } from '../i18n';
import { useBU } from '../state/store';
import { C, ink, type as typography } from '../theme/tokens';

const MEDAL = 48;

export default function BadgesScreen() {
  const { st, set } = useBU(), lang = useLang(), bar = useBarScroll(), { quests, questDone } = useMemo(() => computeQuestData(), [st.dataVersion, lang]);
  const next = quests.filter((q) => !q.done).sort((a, b) => b.pct - a.pct), got = quests.filter((q) => q.done);
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Cosmos />
      <ScrollView style={{ flex: 1 }} onScroll={bar.onScroll} scrollEventThrottle={bar.scrollEventThrottle} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: CLOSE_BAR_H, paddingHorizontal: 20, paddingBottom: 48 }}>
        <T sb accessibilityRole="header" style={{ fontSize: 28, letterSpacing: -0.6 }}>{tr('Badges', '배지')}</T>
        <T style={{ ...typography.sub, color: C.muted, marginTop: 2 }}>{tr(`${questDone} of ${quests.length} earned`, `${quests.length}개 중 ${questDone}개를 받았어요`)}</T>
        <Group title={tr('Up next', '다음 배지')} list={next} />
        <Group title={tr('Earned', '받은 배지')} list={got} />
      </ScrollView>
      <CloseBar onPress={() => set({ page: null })} scrolled={bar.scrolled} />
    </View>
  );
}

function Group({ title, list }: { title: string; list: QuestRow[] }) {
  if (!list.length) return null;
  return (
    <>
      <SectionHeader title={title} style={{ marginTop: 24 }} />
      <Card solid>{list.map((q, i) => <React.Fragment key={q.ic}>{i > 0 && <Divider inset={78} />}<Badge q={q} /></React.Fragment>)}</Card>
    </>
  );
}

function Badge({ q }: { q: QuestRow }) {
  return (
    <View accessible accessibilityLabel={`${q.name}, ${q.d}, ${q.done ? tr('earned', '받음') : `${q.cur} / ${q.max}`}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 13, paddingLeft: 16, paddingRight: 18 }}>
      <View style={{ width: MEDAL, height: MEDAL, borderRadius: MEDAL / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: q.done ? C.accent : 'transparent' }}>
        {!q.done && <Ring pct={q.pct} />}
        <QuestIcon ic={q.ic} size={22} color={q.done ? C.night : ink(70)} />
      </View>
      <View style={{ flex: 1 }}>
        <T sb numberOfLines={1} style={{ fontSize: 15.5, letterSpacing: -0.2 }}>{q.name}</T>
        <T numberOfLines={2} lineBreakStrategyIOS="hangul-word" style={{ fontSize: 13, lineHeight: 18, color: C.muted, marginTop: 2 }}>{q.d}</T>
      </View>
      {q.done ? <CheckIcon size={16} color={C.gold} /> : <T style={{ fontFamily: 'PretendardSemiBold', fontSize: 14, color: C.muted }}>{`${q.cur} / ${q.max}`}</T>}
    </View>
  );
}

// 메달 둘레를 도는 진행 — 처음 보일 때 0에서 차오른다
const AnimatedCircle = Animated.createAnimatedComponent(Circle);
function Ring({ pct }: { pct: number }) {
  const w = 3, r = (MEDAL - w) / 2, len = 2 * Math.PI * r, grow = useGrow(300, 1000);
  const offset = grow.interpolate({ inputRange: [0, 1], outputRange: [len, len * (1 - Math.max(0, Math.min(1, pct / 100)))] });
  return (
    <Svg width={MEDAL} height={MEDAL} style={{ position: 'absolute', transform: [{ rotate: '-90deg' }] }}>
      <Circle cx={MEDAL / 2} cy={MEDAL / 2} r={r} stroke={ink(11)} strokeWidth={w} fill="none" />
      {pct > 0 && <AnimatedCircle cx={MEDAL / 2} cy={MEDAL / 2} r={r} stroke={C.gold} strokeWidth={w} fill="none" strokeLinecap="round" strokeDasharray={`${len} ${len}`} strokeDashoffset={offset} />}
    </Svg>
  );
}
