// 프로필 탭 — 이름과 숫자(시음·나라·리뷰·관심), 그 아래로 시음 기록이 말해 주는 나: 내 취향, 자주 만난 주종을 담은 술병, 숫자 이야기, 나다운 술과 의외인 술, 배지.
// 숫자와 배지는 저마다 그것이 있는 화면으로 가는 문이다. 로그인·로그아웃·탈퇴, 언어, 문의는 오른쪽 위의 톱니바퀴로 여는 설정 화면(SettingsScreen)에 있다.
// 계산은 data/myTaste.ts 와 data/myLog.ts 가 한다. 할 말이 없는 칸은 아예 놓지 않는다.
import React, { useMemo, useRef, useState } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { wantedIds } from '../collection/favorites';
import { SettingsIcon } from '../components/Icons';
import { ListRow, RowIcon } from '../components/ListRow';
import { BottleGraph } from '../components/me/BottleGraph';
import { PairCards } from '../components/me/PairCards';
import { Stories } from '../components/me/Stories';
import { TasteCard } from '../components/me/TasteCard';
import { Press, Reveal, motionReduced } from '../components/Motion';
import { Btn, Card, RoundBtn, T } from '../components/ui';
import { UnconfirmedDeletionBanner } from '../components/UnconfirmedDeletionBanner';
import { pairOf, sinceOf, storiesOf } from '../data/myLog';
import { kindsOf, ownOf, tasteOf } from '../data/myTaste';
import { computeQuestData } from '../data/quests';
import { tr, useLang } from '../i18n';
import { ratings, reviewCount } from '../reviews/mine';
import { isSignedIn, openAuthPatch } from '../state/authNav';
import { useBU } from '../state/store';
import type { BUState } from '../state/store';
import { C, ink, shadow, type as typography } from '../theme/tokens';
import { useAtlasInsets, useScreenWidth } from '../theme/useAtlasInsets';

const SIDE = 20, NEXT = { marginTop: 14 };
const GLOBE: Partial<BUState> = { tab: 'universe', uniMode: 'globe', sel: null, focus: null, filterOn: false, searchOn: false };

export default function AccountScreen() {
  const { st, set } = useBU(), insets = useAtlasInsets(), lang = useLang(), width = useScreenWidth() - SIDE * 2, sight = useSight();
  const { drunkArr: list, drunkCtry, quests, questDone } = useMemo(() => computeQuestData(), [st.dataVersion, lang]);
  const own = useMemo(() => ownOf(list, ratings()), [list]), stories = useMemo(() => storiesOf(list), [list]), pair = useMemo(() => pairOf(tasteOf(own, st.likes)), [own, st.likes]);
  const name = isSignedIn(st.profile) ? st.profile!.name.trim() : null, n = list.length, since = sinceOf(list);
  const go = (to: Partial<BUState>) => () => set(to), open = (id: string) => set({ page: 'detail', detailId: id, detailBottle: null, backTo: null });
  return (
    <ScrollView style={{ flex: 1 }} onScroll={sight.onScroll} scrollEventThrottle={32} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: insets.headerTop + 6, paddingHorizontal: SIDE, paddingBottom: insets.bottom + 90 }}>
      {st.unconfirmedDeletionUserId && <View style={{ marginBottom: 16 }}><UnconfirmedDeletionBanner onSignInToCheck={() => set(openAuthPatch)} /></View>}
      <Reveal index={0} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginRight: insets.headerRight, marginBottom: 6 }}>
        <Avatar initial={name ? name[0] : '✦'} />
        <View style={{ flex: 1 }}>
          <T sb accessibilityRole="header" numberOfLines={1} style={{ fontSize: 24, letterSpacing: -0.6 }}>{name ?? tr('Guest', '게스트')}</T>
          <T style={{ ...typography.sub, color: C.muted, marginTop: 1 }}>{!n ? tr('No tastings yet', '아직 시음 기록이 없어요') : since ? tr(`Since ${since}`, `${since}부터 기록`) : tr(`${n} tasted`, `시음 ${n}개`)}</T>
        </View>
        <RoundBtn label={tr('Settings', '설정')} onPress={go({ page: 'settings' })}>{() => <SettingsIcon size={20} color={C.text} />}</RoundBtn>
      </Reveal>

      {!name && <Reveal index={1}><Note words={tr('Log in to record tastings and keep them, with your badges, in your account.', '로그인하면 시음 기록을 남기고, 배지까지 여러 기기에서 이어 볼 수 있어요.')} label={tr('Log in', '로그인하기')} onPress={() => set(openAuthPatch)} /></Reveal>}

      {/* 리뷰와 관심은 계정에 있는 것이라 로그인했을 때만 센다 */}
      {(!!name || n > 0) && (
        <Reveal index={1}>
          <Card solid style={{ ...NEXT, flexDirection: 'row', paddingVertical: 15 }}>
            <Num label={tr('Tasted', '시음')} n={n} onPress={go({ tab: 'atlas' })} first />
            <Num label={tr('Countries', '나라')} n={drunkCtry.length} onPress={go(GLOBE)} />
            {!!name && <Num label={tr('Reviews', '리뷰')} n={reviewCount()} onPress={go({ tab: 'atlas', shelf: 'reviews' })} />}
            {!!name && <Num label={tr('Saved', '관심')} n={wantedIds().size} onPress={go({ tab: 'atlas', shelf: 'wants' })} />}
          </Card>
        </Reveal>
      )}

      <Reveal index={2}>
        {own.length ? <View style={NEXT}><TasteCard own={own} likes={st.likes} width={width} onOpen={open} /></View>
          : n ? <Note words={tr('We don’t know how your bottles taste yet. Rate the flavors in a review and your taste shows up here.', '마신 술의 맛을 아직 몰라요. 리뷰에서 맛을 매기면 내 취향이 여기에 나타나요.')} />
          : name && <Note words={tr('Record your first bottle and your taste shows up here.', '첫 바틀을 기록하면 어떤 맛을 좋아하는지 여기에 보여 드려요.')} label={tr('Open scanner', '스캐너 열기')} onPress={go({ tab: 'scan' })} />}
      </Reveal>
      {n > 0 && <View onLayout={sight.place('bottle')} style={own.length ? { marginTop: 24 } : NEXT}><Reveal index={3}><BottleGraph kinds={kindsOf(list)} on={sight.seen('bottle')} /></Reveal></View>}
      {stories.length > 0 && <View onLayout={sight.place('stories')} style={NEXT}><Reveal index={4}><Stories list={stories} width={width} on={sight.seen('stories')} onOpen={open} /></Reveal></View>}
      {pair && <Reveal index={5} style={NEXT}><PairCards {...pair} width={width} onOpen={open} /></Reveal>}
      <Reveal index={3}><Card solid style={NEXT}><ListRow icon={<RowIcon ic="medal" />} title={tr('Badges', '배지')} value={`${questDone} / ${quests.length}`} onPress={go({ page: 'badges' })} /></Card></Reveal>
    </ScrollView>
  );
}

// 아래에 묻혀 있던 그림이 보이기 시작한 때를 안다 — 아무도 보지 않는 동안 차오르고 끝나지 않게. 그림이 놓인 높이는 스크롤 내용의 맨 위에서부터 잰다
const PEEK = 230; // 화면 아래 끝에서 이만큼 올라와야 보인 것으로 친다. 아래쪽은 탭 바에 가려 있다
function useSight() {
  const { height } = useWindowDimensions(), tops = useRef(new Map<string, number>()).current, y = useRef(0), [found, setFound] = useState<ReadonlySet<string>>(new Set());
  const look = () => tops.forEach((top, k) => { if (y.current + height > top + PEEK) { tops.delete(k); setFound((had) => new Set([...had, k])); } });
  return {
    seen: (k: string) => motionReduced() || found.has(k),
    place: (k: string) => (e: LayoutChangeEvent) => { tops.set(k, e.nativeEvent.layout.y); look(); },
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => { y.current = e.nativeEvent.contentOffset.y; look(); },
  };
}

// 한마디와, 그다음에 할 일
function Note({ words, label, onPress }: { words: string; label?: string; onPress?: () => void }) {
  return (
    <Card solid pad={18} style={NEXT}>
      <T lineBreakStrategyIOS="hangul-word" style={{ fontSize: 14, lineHeight: 21, color: C.muted }}>{words}</T>
      {!!label && <Btn block label={label} onPress={onPress} style={{ marginTop: 16 }} />}
    </Card>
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

// 숫자 한 칸. 아직 세지 못했으면(목록을 받는 중) 줄표
function Num({ label, n, onPress, first }: { label: string; n: number | null; onPress: () => void; first?: boolean }) {
  return (
    <Press accessibilityRole="button" accessibilityLabel={n === null ? label : `${label} ${n}`} onPress={onPress} scaleTo={0.94} style={{ flex: 1, alignItems: 'center', borderLeftWidth: first ? 0 : 1, borderLeftColor: ink(8) }}>
      <T maxFontSizeMultiplier={1.3} style={{ fontFamily: 'PretendardSemiBold', fontSize: 22, lineHeight: 27, letterSpacing: -0.4 }}>{n ?? '–'}</T>
      <T maxFontSizeMultiplier={1.3} style={{ fontSize: 12.5, color: C.muted, marginTop: 1 }}>{label}</T>
    </Press>
  );
}
