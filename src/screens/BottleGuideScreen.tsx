// 바틀 길잡이 — 추천 바틀 리스트(풀스크린 push). 하단 탭으로 두 목록을 오간다. 무엇을 보여 줄지는 data/bottleGuide.ts 가 정한다.
//   내 취향     고른 맛 셋에 어울리는 바틀. 맛을 고르기 전이면 길잡이가 물어 고르는 화면(welcome='taste')으로 데려간다
//   입문 바틀   고른 맛과 상관없이, 처음 마시기 좋은 바틀
// 우주 화면의 길잡이가 함께 와서 목록의 머리에 앉아 소개한다(buddy/ListHead). 뒤로 가면 길잡이도 하늘로 돌아간다.
// 맛을 바꾸고 오면(welcome='gather') 새로 이어진 세 별이 앉아 있는 길잡이에게 모여든다(WelcomeScreen).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { BU } from '../data/bottles';
import type { Cat } from '../data/bottles';
import { BASIC_CATS, basicSections, tasteSections } from '../data/bottleGuide';
import type { GuideRow, GuideSection } from '../data/bottleGuide';
import { accountId, db } from '../data/db';
import { displayName, originalName } from '../data/names';
import type { Starter } from '../data/starter';
import { catLine, plain } from '../data/tastes';
import { usePhoto } from '../catalog/photos';
import { track } from '../analytics/events';
import { useBU } from '../state/store';
import { C, NEON, radius } from '../theme/tokens';
import { useAtlasInsets } from '../theme/useAtlasInsets';
import { BottleThumb } from '../components/BottleDisplay';
import { Cosmos } from '../components/Cosmos';
import GlassTabs from '../components/GlassTabs';
import { ChevronIcon, SproutTabIcon, TasteTabIcon } from '../components/Icons';
import { PressScale, ease, motionReduced } from '../components/Motion';
import { TasteText } from '../components/TasteText';
import { HEAD, ListHead } from '../components/buddy/ListHead';
import { intro } from '../components/buddy/lines';
import { SWAP_MS, roll, swap } from '../components/buddy/seat';
import { Btn, CloseBar, T, useBarScroll } from '../components/ui';
import { tr, useLang } from '../i18n';

type GuideTab = 'taste' | 'basic';
type Item = { id: string; head: GuideSection } | { id: string; row: GuideRow };
const flat = (sections: GuideSection[]): Item[] =>
  sections.flatMap((s): Item[] => [{ id: s.key, head: s }, ...s.rows.map((row) => ({ id: row.drink.id, row }))]);
const SIDE = HEAD.side, TABS_H = 100; // 좌우 여백, 목록 끝이 탭바에 가리지 않게 두는 높이

export default function BottleGuideScreen() {
  const { st, set } = useBU();
  const insets = useAtlasInsets(), lang = useLang();
  const [view, setView] = useState<GuideTab>('taste');
  const [opened, setOpened] = useState(false); // 입문 바틀은 처음 볼 때 만들고, 그 뒤로는 보던 자리를 지키게 남겨 둔다
  const [only, setOnly] = useState<Cat | null>(null);
  const barT = useBarScroll(), barB = useBarScroll();
  const rolls = useRef({ taste: 0, basic: 0 }).current; // 두 목록이 저마다 올라간 만큼
  useEffect(() => roll(0), []);

  // 추천 카드에서 "내 취향 아님"으로 숨긴 술은 여기서도 뺀다
  const acct = accountId(st.profile);
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    let live = true;
    db.getRecoFeedback(acct).then((fb) => { if (live) setHidden(new Set(Object.keys(fb).filter((id) => fb[id] === 'dislike'))); });
    return () => { live = false; };
  }, [acct]);
  const known = useMemo(() => ({ hidden, tasted: BU.tastedList() }), [hidden, st.dataVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const forTaste = useMemo(() => flat(tasteSections(st.tastes, known)), [st.tastes, known, lang]);
  const forAll = useMemo(() => (opened ? flat(basicSections(known, only)) : []), [opened, known, only, lang]);

  const change = (v: GuideTab) => {
    if (v === view) return;
    if (v === 'basic') setOpened(true);
    if (!barT.scrolled && !barB.scrolled) swap(); // 둘 다 맨 위에 있으면 길잡이는 제자리에 있고 목록만 바뀐다
    roll(rolls[v]);
    setView(v);
    track('reco', { kind: 'list_tab', view: v });
  };
  const open = useCallback((d: Starter) => {
    track('reco', { kind: 'list_tap', id: d.id });
    // 이름을 보고 골랐으니 마시기 전이라도 상세에서 가리지 않는다
    set({ detailId: d.id, detailBottle: { id: d.id, ...d.names, cat: d.cat, cl: d.cl, abv: d.abv, rg: null, iso: d.iso ?? '' }, detailNamed: d.id, page: 'detail', backTo: 'bottleguide' });
  }, [set]);
  const pickTastes = () => set({ welcome: 'taste' });
  const chosen = st.tastes.length > 0;
  const covered = st.page !== 'bottleguide' || !!st.welcome; // 상세나 맛 고르기가 위에 덮여 있다
  const rows = (v: GuideTab, bar: typeof barT) => ({
    onOpen: open, bottom: insets.bottom + TABS_H,
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => { bar.onScroll(e); rolls[v] = e.nativeEvent.contentOffset.y; if (v === view) roll(rolls[v]); },
  });
  const head = (v: GuideTab, reply?: { label: string; onPress: () => void }) => <ListHead text={intro(v, st.tastes)} on={view === v && !st.welcome} reply={reply} />;

  return (
    <View accessibilityElementsHidden={covered} importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'} style={{ flex: 1, backgroundColor: C.bg }}>
      <Cosmos />
      <Pane on={view === 'taste'} side={-1}>
        {chosen
          ? <Rows {...rows('taste', barT)} items={forTaste} toTop={st.welcome === 'gather'} header={head('taste')} />
          : <View style={{ paddingTop: HEAD.top, paddingHorizontal: SIDE }}>{head('taste', { label: tr('Pick three flavors', '맛 세 가지 고르기'), onPress: pickTastes })}</View>}
      </Pane>
      {opened && (
        <Pane on={view === 'basic'} side={1}>
          <Rows {...rows('basic', barB)} items={forAll} header={<>{head('basic')}<Cats only={only} onChange={setOnly} /></>} />
        </Pane>
      )}
      <CloseBar label={tr('← Back', '← 뒤로')} onPress={() => set({ page: null })} scrolled={(view === 'taste' ? chosen && barT.scrolled : barB.scrolled)}
        right={view === 'taste' && chosen ? <Btn kind="ghost" label={tr('Change flavors', '맛 바꾸기')} onPress={pickTastes} textStyle={{ color: C.accent700 }} /> : undefined} />
      <GlassTabs maxWidth={270} value={view} onChange={change} tabs={[
        { key: 'taste', label: tr('My taste', '내 취향'), Icon: TasteTabIcon },
        { key: 'basic', label: tr('First bottles', '입문 바틀'), Icon: SproutTabIcon },
      ]} />
    </View>
  );
}

// 두 목록 가운데 하나 — 탭이 놓인 쪽에서 살짝 밀려 들어온다
function Pane({ on, side, children }: { on: boolean; side: -1 | 1; children: React.ReactNode }) {
  const v = useRef(new Animated.Value(side < 0 ? 1 : 0)).current;
  useEffect(() => {
    const a = Animated.timing(v, { toValue: on ? 1 : 0, duration: motionReduced() ? 0 : on ? SWAP_MS : 160, easing: ease.out, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [on, v]);
  const slide = motionReduced() ? 0 : v.interpolate({ inputRange: [0, 1], outputRange: [side * 24, 0] });
  return (
    <Animated.View pointerEvents={on ? 'auto' : 'none'} accessibilityElementsHidden={!on} importantForAccessibility={on ? 'auto' : 'no-hide-descendants'}
      style={[StyleSheet.absoluteFill, { opacity: v, transform: [{ translateX: slide }] }]}>{children}</Animated.View>
  );
}

function Rows({ items, header, bottom, toTop, onScroll, onOpen }: {
  items: Item[]; header: React.ReactElement; bottom: number; toTop?: boolean; onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void; onOpen: (d: Starter) => void;
}) {
  const ref = useRef<FlatList<Item>>(null);
  // 맛을 다시 고르고 오면 맨 위에서 맞는다 — 모여드는 별을 길잡이가 제자리에서 받게
  useEffect(() => { if (toTop) ref.current?.scrollToOffset({ offset: 0, animated: false }); }, [toTop]);
  return (
    <FlatList ref={ref} data={items} keyExtractor={(x) => x.id} onScroll={onScroll} scrollEventThrottle={16}
      initialNumToRender={8} windowSize={7} showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingTop: HEAD.top, paddingHorizontal: SIDE, paddingBottom: bottom }}
      ListHeaderComponent={header}
      renderItem={({ item }) => ('head' in item ? <SectionHead s={item.head} /> : <BottleRow row={item.row} onOpen={onOpen} />)} />
  );
}

function SectionHead({ s }: { s: GuideSection }) {
  return (
    <View accessibilityRole="header" style={{ marginTop: 30, marginBottom: 2, paddingHorizontal: 2, gap: 2 }}>
      <TasteText sb words={s.title} style={{ fontSize: 18, lineHeight: 25, letterSpacing: -0.3 }} />
      {!!s.note && <T style={{ fontSize: 13, lineHeight: 19, color: C.neutral400 }}>{s.note}</T>}
    </View>
  );
}

const BottleRow = React.memo(function BottleRow({ row, onOpen }: { row: GuideRow; onOpen: (d: Starter) => void }) {
  const d = row.drink, uri = usePhoto(d.id), name = displayName(d.names), orig = originalName(d.names), had = tr('Tasted', '마셔 봤어요');
  return (
    <PressScale accessibilityRole="button" accessibilityLabel={[name, catLine(d), plain(row.why), row.had && had].filter(Boolean).join(', ')} onPress={() => onOpen(d)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 10, padding: 10, paddingRight: 14, borderRadius: radius, backgroundColor: C.card }}>
      <View style={{ width: 62 }}><BottleThumb cat={d.cat} uri={uri} name={name} height={86} /></View>
      <View style={{ flex: 1 }}>
        <TasteText sb words={[name]} lines={2} style={{ fontSize: 16.5, lineHeight: 22 }} />
        {!!orig && <T numberOfLines={1} style={{ fontSize: 12, lineHeight: 16, color: C.neutral400 }}>{orig}</T>}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: NEON[d.cat] }} />
          <T style={{ fontSize: 13, lineHeight: 18, color: C.neutral400 }}>{catLine(d)}</T>
          {row.had && <T sb style={{ fontSize: 12.5, lineHeight: 18, color: C.gold }}>{'✦ ' + had}</T>}
        </View>
        <TasteText words={row.why} lines={2} style={{ fontSize: 14, lineHeight: 20, marginTop: 4, color: C.muted }} />
      </View>
      <ChevronIcon color={C.neutral600} />
    </PressScale>
  );
});

// 입문 바틀에서 주종만 골라 보기
function Cats({ only, onChange }: { only: Cat | null; onChange: (c: Cat | null) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -SIDE }} contentContainerStyle={{ gap: 8, paddingTop: 20, paddingHorizontal: SIDE }}>
      {[null, ...BASIC_CATS].map((c) => {
        const on = c === only;
        return (
          <Pressable key={c ?? 'all'} accessibilityRole="button" accessibilityState={{ selected: on }} hitSlop={{ top: 4, bottom: 4 }} onPress={() => onChange(c)}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 20, minHeight: 36, paddingHorizontal: 12, backgroundColor: on ? C.accent : C.card, opacity: pressed ? 0.7 : 1 })}>
            {c && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: NEON[c] }} />}
            <T sb style={{ fontSize: 13, color: on ? C.night : C.muted }}>{c ? BU.cats[c].ko : tr('All', '전체')}</T>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
