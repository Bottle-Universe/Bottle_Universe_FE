// 나 탭 — 이름과 마신 개수, 내 취향, 배지. 모두 시음 기록에서 계산한다(data/quests.ts).
// 로그인·로그아웃·탈퇴, 언어, 개인정보처리방침과 문의는 톱니 버튼으로 여는 설정 화면(SettingsScreen)에 있다.
import React, { useMemo, useRef } from 'react';
import { ScrollView, View } from 'react-native';
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollViewInstance } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { topLabel } from '../analytics/taste';
import { Badges } from '../components/Badges';
import { SettingsIcon } from '../components/Icons';
import { Reveal } from '../components/Motion';
import { Btn, Card, Divider, ProgressBar, RoundBtn, SectionHeader, T } from '../components/ui';
import { UnconfirmedDeletionBanner } from '../components/UnconfirmedDeletionBanner';
import { averageAbv } from '../data/abv';
import { BU } from '../data/bottles';
import type { Cat } from '../data/bottles';
import { computeQuestData } from '../data/quests';
import { tr, useLang } from '../i18n';
import { isSignedIn, openAuthPatch } from '../state/authNav';
import { useBU } from '../state/store';
import { C, CAT_INK, ink, shadow, type as typography } from '../theme/tokens';
import { useAtlasInsets, useScreenWidth } from '../theme/useAtlasInsets';

const SIDE = 20;

export default function AccountScreen() {
  const { st, set } = useBU(), insets = useAtlasInsets(), width = useScreenWidth(), lang = useLang();
  const { drunkArr, drunkCtry, catCnt, clCnt, quests, questDone } = useMemo(() => computeQuestData(), [st.dataVersion, lang]);
  const name = isSignedIn(st.profile) ? st.profile!.name.trim() : null, n = drunkArr.length, countries = drunkCtry.length;
  // 동점이면 한쪽만 고르지 않고 동점으로 표시 — 취향 리포트와 같은 규칙(analytics/taste.ts topLabel)
  const taste = [
    [tr('Top flavor', '가장 많은 향미'), topLabel(clCnt, (cl) => BU.clusters[cl]?.ko ?? cl)],
    [tr('Avg. ABV', '평균 도수'), averageAbv(drunkArr)],
  ];
  const scroll = useRef<ScrollViewInstance>(null), at = useRef({ y: 0, end: 0 }); // 지금 자리와 맨 끝
  const onScroll = ({ nativeEvent: e }: NativeSyntheticEvent<NativeScrollEvent>) => { at.current = { y: e.contentOffset.y, end: e.contentSize.height - e.layoutMeasurement.height }; };
  // 배지 설명이 접히면 화면이 짧아진다 — 뚝 끌려 올라가지 않게 설명이 흐려지는 동안 먼저 올라간다
  const onFold = (h: number) => { const { y, end } = at.current; if (y > end - h) scroll.current?.scrollTo({ y: Math.max(0, end - h), animated: true }); };
  return (
    <ScrollView ref={scroll} onScroll={onScroll} scrollEventThrottle={32} style={{ flex: 1 }} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: insets.headerTop + 6, paddingHorizontal: SIDE, paddingBottom: insets.bottom + 90 }}>
      {st.unconfirmedDeletionUserId && <View style={{ marginBottom: 16 }}><UnconfirmedDeletionBanner onSignInToCheck={() => set(openAuthPatch)} /></View>}
      <Reveal index={0} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Avatar initial={name ? name[0] : '✦'} />
        <View style={{ flex: 1 }}>
          <T sb accessibilityRole="header" numberOfLines={1} style={{ fontSize: 24, letterSpacing: -0.6 }}>{name ?? tr('Guest', '게스트')}</T>
          <T style={{ ...typography.sub, color: C.muted, marginTop: 1 }}>{tr(`${n} tasted · ${countries} ${countries === 1 ? 'country' : 'countries'}`, `시음 ${n}개 · ${countries}개국`)}</T>
        </View>
        <RoundBtn label={tr('Settings', '설정')} onPress={() => set({ page: 'settings' })} style={{ marginRight: insets.headerRight }}>{() => <SettingsIcon size={20} color={C.text} />}</RoundBtn>
      </Reveal>

      {!name && (
        <Reveal index={1}>
          <Card pad={18} style={{ marginTop: 22 }}>
            <T lineBreakStrategyIOS="hangul-word" style={{ fontSize: 14, lineHeight: 21, color: C.muted }}>
              {tr('Log in to record tastings and keep them, with your badges, in your account.', '로그인하면 시음 기록을 남기고, 배지까지 여러 기기에서 이어 볼 수 있어요.')}
            </T>
            <Btn block label={tr('Log in', '로그인하기')} onPress={() => set(openAuthPatch)} style={{ marginTop: 16 }} />
          </Card>
        </Reveal>
      )}

      <Reveal index={2}>
        <SectionHeader title={tr('My taste', '내 취향')} right={n ? tr('Full report', '리포트 보기') + ' ›' : undefined} onRight={() => set({ page: 'report' })} style={{ marginTop: 28 }} />
        {n ? (
          <Card>
            <CategoryBar catCnt={catCnt} total={n} />
            {taste.map(([k, v]) => (
              <View key={k}>
                <Divider />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 13, paddingHorizontal: 16 }}>
                  <T style={{ fontSize: 14, color: C.muted }}>{k}</T><T sb style={{ fontSize: 14, textAlign: 'right', flexShrink: 1 }}>{v}</T>
                </View>
              </View>
            ))}
          </Card>
        ) : (
          <Card pad={18}>
            <T lineBreakStrategyIOS="hangul-word" style={{ fontSize: 14, lineHeight: 21, color: C.muted }}>{tr('Record your first bottle and I’ll chart your taste here.', '첫 바틀을 기록하면 어떤 맛을 좋아하는지 여기에 보여 드려요.')}</T>
          </Card>
        )}
      </Reveal>

      <Reveal index={3}>
        <SectionHeader title={tr('Badges', '배지')} right={`${questDone} / ${quests.length}`} style={{ marginTop: 28 }} />
        <Badges quests={quests} width={width - SIDE * 2} onReveal={() => scroll.current?.scrollToEnd({ animated: true })} onFold={onFold} />
      </Reveal>
    </ScrollView>
  );
}

// 이름의 첫 글자를 넣은 별빛 동그라미
function Avatar({ initial }: { initial: string }) {
  return (
    <LinearGradient colors={['#fff4e6', '#f1b194']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
      style={[{ width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' }, shadow.md, { shadowColor: '#f1b194', shadowOpacity: 0.35, shadowRadius: 12 }]}>
      <T sb style={{ fontSize: 22, color: C.night }}>{initial}</T>
    </LinearGradient>
  );
}

// 주종 비율 막대 — 시음 기록의 주종 분포. 왼쪽부터 차오른다
function CategoryBar({ catCnt, total }: { catCnt: Partial<Record<Cat, number>>; total: number }) {
  const cats = (Object.keys(CAT_INK) as Cat[]).filter((c) => catCnt[c]);
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 14 }}>
      <ProgressBar pct={100} height={8} delay={260} style={{ backgroundColor: 'transparent' }}>
        <View style={{ flex: 1, flexDirection: 'row', gap: 2 }}>{cats.map((c) => <View key={c} style={{ flex: catCnt[c], backgroundColor: CAT_INK[c] }} />)}</View>
      </ProgressBar>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 11, rowGap: 6, marginTop: 11 }}>
        {cats.map((c) => (
          <View key={c} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
            <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: CAT_INK[c] }} />
            <T style={{ fontSize: 12, color: ink(75) }}>{BU.cats[c].ko}</T>
            <T style={{ fontSize: 12, color: C.muted, fontVariant: ['tabular-nums'] }}>{Math.round((catCnt[c]! / total) * 100) + '%'}</T>
          </View>
        ))}
      </View>
    </View>
  );
}
