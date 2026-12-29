// 탐색 탭 — 마실 술을 찾는 곳(마신 술은 우주와 도감에 있다). 길잡이가 머리에 앉아 지금 보는 목록을 소개한다.
//   추천  내 취향 맞춤 추천(좋아요한 술과 드신 술), 좋아하는 맛으로 찾은 술 — 까닭이 다른 두 추천을 위아래 두 묶음으로 나눈다. 길잡이가 하늘에서 권한 술이 있으면 그 술부터
//   입문  맛과 상관없이 처음 마시기 좋은 바틀
// 마셔 보고 싶어 ☆ 로 저장한 관심 바틀은 도감 탭에 있다.
// 이름으로 찾기는 이 목록 위에 겹쳐 연다(components/find/NameSearch). 무엇을 보여 줄지는 data/bottleGuide.ts 가 정한다.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { LayoutRectangle, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { track } from '../analytics/events';
import { wantedIds } from '../collection/favorites';
import { BottleGroup } from '../components/find/BottleGroup';
import type { Group } from '../components/find/BottleGroup';
import { BottleRow } from '../components/find/BottleRow';
import { FIELD, NameSearch, fieldHint } from '../components/find/NameSearch';
import { ListHead } from '../components/buddy/ListHead';
import { intro } from '../components/buddy/lines';
import { cheer } from '../components/buddy/motion';
import { roll } from '../components/buddy/seat';
import { HEAD, seatOf } from '../components/buddy/spots';
import { SearchIcon } from '../components/Icons';
import { Press, Reveal, RowIn, Tone, ease, motionReduced, play, smoothNext } from '../components/Motion';
import { Chip, SectionHeader, T } from '../components/ui';
import { BU } from '../data/bottles';
import type { Cat } from '../data/bottles';
import { BASIC_CATS, SHOW, basicSections, pickSections, weekRows } from '../data/bottleGuide';
import type { GuideRow } from '../data/bottleGuide';
import { accountId, db } from '../data/db';
import { weekPicks } from '../data/quests';
import type { Starter } from '../data/starter';
import { tr, useLang } from '../i18n';
import { weekIndex } from '../lib/week';
import { ratings } from '../reviews/mine';
import { useBU } from '../state/store';
import { C, NEON, ink } from '../theme/tokens';
import { useAtlasInsets } from '../theme/useAtlasInsets';

type Shelf = 'pick' | 'basic';
interface Head { title: string; note: string | null }
type Item = { id: string; head: Head } | { id: string; row: GuideRow } | { id: string; group: Group };
const SIDE = HEAD.side, NONE: ReadonlySet<string> = new Set();

export default function FindScreen() {
  const { st, set } = useBU(), insets = useAtlasInsets(), lang = useLang();
  const [view, setView] = useState<Shelf>('pick'), [only, setOnly] = useState<Cat | null>(null), searching = st.finding === 'name';
  const acct = accountId(st.profile);

  // 상세의 ⋯ 메뉴에서 추천에서 뺀 술. 상세에서 돌아올 때마다 다시 읽고, 그대로면 목록을 다시 만들지 않는다. 뺀 술이 있던 자리는 아래 줄이 미끄러져 메운다
  const [hidden, setHidden] = useState<ReadonlySet<string> | null>(null), kept = useRef(hidden), covered = !!st.page;
  useEffect(() => {
    if (covered) return;
    let live = true;
    db.getRecoFeedback(acct).then((fb) => {
      const next = new Set(Object.keys(fb).filter((id) => fb[id] === 'dislike')), had = kept.current;
      if (!live || (had?.size === next.size && [...next].every((id) => had.has(id)))) return;
      if (had) smoothNext();
      kept.current = next; setHidden(next);
    });
    return () => { live = false; };
  }, [acct, covered]);

  // ── 무엇을 보여 줄지 ──
  const wanted = useMemo(() => wantedIds(), [st.dataVersion]), out = hidden?.size ? hidden : NONE; // eslint-disable-line react-hooks/exhaustive-deps
  const known = useMemo(() => ({ hidden: out, tasted: BU.tastedList(), likes: st.likes, wanted, rated: ratings() }), [out, st.dataVersion, st.likes, wanted]); // eslint-disable-line react-hooks/exhaustive-deps
  const weekly = useMemo(() => weekPicks(), [st.dataVersion, lang, weekIndex(new Date())]); // eslint-disable-line react-hooks/exhaustive-deps
  const week = view === 'pick' ? weekly.find((q) => q.key === st.finding) ?? null : null; // 하늘의 길잡이가 권한 술
  const picks = useMemo(() => pickSections(st.tastes, known), [st.tastes, known, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const pickTastes = useCallback(() => set({ welcome: 'taste' }), [set]), pickLikes = useCallback(() => set({ tab: 'atlas', liking: true }), [set]);
  const drunk = picks.some((s) => s.key === 'drunk'), untold = !st.tastes.length; // 드신 술로 추천할 수 있는지, 맛을 아직 고르지 않았는지
  const [wide, setWide] = useState<ReadonlySet<string>>(new Set()); // 다 펼친 묶음
  // 묶음이 하나뿐이면 처음부터 다 보여 준다. 접어도 한 줄뿐이면 접지 않는다
  const groups = useMemo(() => picks.map((s) => ({ ...s, shown: picks.length + Number(drunk && untold) < 2 || wide.has(s.key) || s.rows.length < SHOW + 2 ? s.rows : s.rows.slice(0, SHOW) })), [picks, drunk, untold, wide]);
  const items = useMemo((): Item[] => {
    if (view === 'basic') return basicSections(known, only).flatMap((s): Item[] => [{ id: s.key, head: { title: s.title, note: s.note } }, ...s.rows.map((row) => ({ id: `${s.key}:${row.drink.id}`, row }))]);
    if (week) return [{ id: 'week', group: { title: tr(`${week.name} picks`, `${week.name} 추천`), right: tr('All picks', '전체 추천'), onRight: () => set({ finding: null }), rows: weekRows(week, st.tastes, known) } }];
    const more = (key: string) => { setWide((had) => new Set(had).add(key)); track('reco', { kind: 'list_more', by: key }); };
    return [
      ...groups.map((s): Item => ({ id: s.key, group: { title: s.title, note: s.note, rows: s.shown, more: s.rows.length - s.shown.length, onMore: () => more(s.key), ...(s.key === 'taste' && { right: tr('Change flavors', '맛 바꾸기'), onRight: pickTastes }), ...(s.key === 'drunk' && { right: tr('Pick favorites', '좋아요 고르기'), onRight: pickLikes }) } })),
      ...(drunk && untold ? [{ id: 'ask', group: { title: tr('Tell me what you like, too', '좋아하는 맛도 알려 주세요'), right: tr('Pick flavors', '맛 고르기'), onRight: pickTastes, rows: [] } }] : []),
    ];
  }, [view, only, week, groups, known, st.tastes, drunk, untold, pickTastes, pickLikes, set, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const text = intro(view, { picks: st.tastes, week: week?.name, drunk });

  // 보여 준 추천을 한 번씩 적는다 — 추천에서 뺀 술을 읽어 목록이 정해진 다음에. 접혀 있던 술은 펼쳤을 때
  const told = useRef(new Set<string>()), onPicks = !!hidden && view === 'pick' && !week;
  useEffect(() => {
    if (onPicks) for (const s of groups) for (const { drink: d } of s.shown) if (!told.current.has(d.id)) { told.current.add(d.id); track('reco', { kind: 'impression', id: d.id, cl: d.cl, by: s.key }); }
  }, [onPicks, groups]);

  // ── 움직임 ──
  const list = useRef<FlatList<Item>>(null), y = useRef(0), fieldY = useRef(0);
  const turned = useRef(0); // 목록이 바뀐 때 — 그 직후에 놓이는 줄만 차례로 떠오른다
  const seat = useMemo(() => seatOf(insets.headerTop), [insets.headerTop]);
  const toTop = useCallback(() => { list.current?.scrollToOffset({ offset: 0, animated: false }); y.current = 0; roll(0, seat); }, [seat]);
  useEffect(() => { roll(0, seat); }, [seat]);
  useEffect(() => { if (st.welcome === 'gather') toTop(); }, [st.welcome, toTop]); // 맛을 다시 고르고 오면 맨 위에서 맞는다 — 모여드는 별을 길잡이가 제자리에서 받게
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => { y.current = e.nativeEvent.contentOffset.y; roll(y.current, seat); };
  const change = (v: Shelf) => {
    if (v === view) return;
    turned.current = Date.now(); cheer();
    setView(v); set({ finding: null });
    track('reco', { kind: 'list_tab', view: v });
  };
  const open = useCallback((d: Starter) => {
    const how = searching ? 'name' : view;
    track('reco', how === 'pick' ? { kind: 'tap', id: d.id, cl: d.cl, by: week ? 'week' : picks.find((s) => s.rows.some((r) => r.drink.id === d.id))?.key } : { kind: 'list_tap', id: d.id, view: how });
    // 이름을 보고 골랐으니 마시기 전이라도 상세에서 가리지 않는다. 이미 마신 술이면 내 기록이 열린다
    set({ detailId: d.id, detailBottle: { id: d.id, ...d.names, cat: d.cat, cl: d.cl, abv: d.abv, rg: null, iso: d.iso ?? '' }, detailNamed: d.id, page: 'detail', backTo: null });
  }, [set, view, searching, week, picks]);

  // 이름으로 찾기 — 목록은 자리를 지킨 채 물러난다
  const v = useRef(new Animated.Value(searching ? 1 : 0)).current;
  const [opened, setOpened] = useState(searching), from = useRef<number | null>(null);
  if (searching && !opened) setOpened(true);
  useEffect(() => play(Animated.timing(v, { toValue: searching ? 1 : 0, duration: motionReduced() ? 120 : 280, easing: ease.out, useNativeDriver: true }), () => { if (!searching) setOpened(false); }), [searching, v]);
  const search = () => { from.current = insets.headerTop - HEAD.up + fieldY.current - y.current; set({ finding: 'name' }); };

  const header = (
    <>
      <ListHead text={text} on={!searching && !covered && !st.welcome} reply={view === 'pick' && !week && !drunk && untold ? { label: tr('Pick three flavors', '맛 세 가지 고르기'), onPress: pickTastes } : undefined} />
      <View onLayout={(e) => { fieldY.current = e.nativeEvent.layout.y; }} style={{ marginTop: FIELD.marginTop }}>
        <Press accessibilityRole="search" accessibilityLabel={fieldHint()} onPress={search} scaleTo={0.98}
          style={{ height: FIELD.height, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 17, borderRadius: FIELD.height / 2, backgroundColor: C.elevated }}>
          <SearchIcon size={18} color={C.muted} /><T style={{ fontSize: 15.5, color: C.muted }}>{fieldHint()}</T>
        </Press>
      </View>
      <Tabs value={view} onChange={change} />
      {view === 'basic' && <Cats only={only} onChange={(c) => { turned.current = Date.now(); setOnly(c); }} />}
    </>
  );
  return (
    <View style={{ flex: 1 }}>
      <Animated.View pointerEvents={searching ? 'none' : 'auto'} accessibilityElementsHidden={searching} importantForAccessibility={searching ? 'no-hide-descendants' : 'auto'} style={{ flex: 1, opacity: v.interpolate({ inputRange: [0, 0.6], outputRange: [1, 0], extrapolate: 'clamp' }) }}>
        <FlatList ref={list} data={items} keyExtractor={(x) => x.id} onScroll={onScroll} scrollEventThrottle={16} initialNumToRender={6} windowSize={7} showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingTop: insets.headerTop - HEAD.up, paddingHorizontal: SIDE, paddingBottom: insets.bottom + 90 }}
          ListHeaderComponent={header}
          renderItem={({ item, index }) => (
            <RowIn index={index} since={turned}>
              {'head' in item ? <SectionHead {...item.head} /> : 'group' in item ? <BottleGroup {...item.group} onOpen={open} /> : <BottleRow row={item.row} onOpen={open} />}
            </RowIn>
          )} />
      </Animated.View>
      {opened && (
        <View pointerEvents={searching ? 'box-none' : 'none'} style={StyleSheet.absoluteFill}>
          <NameSearch v={v} from={from.current} onClose={() => set({ finding: null })} onOpen={open} />
        </View>
      )}
    </View>
  );
}

// 추천 · 입문 — 떠 있는 버튼 대신 글자 탭. 밑줄은 고른 글자 아래로 미끄러져 옮겨 가며 그 너비가 된다
function Tabs({ value, onChange }: { value: Shelf; onChange: (v: Shelf) => void }) {
  const items: [Shelf, string][] = [['pick', tr('For you', '추천')], ['basic', tr('Beginner', '입문')]];
  const at = items.findIndex(([k]) => k === value), v = useRef(new Animated.Value(at)).current, [spots, setSpots] = useState<Partial<Record<Shelf, LayoutRectangle>>>({});
  useEffect(() => {
    if (motionReduced()) { v.setValue(at); return; }
    const a = Animated.spring(v, { toValue: at, speed: 20, bounciness: 3, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [at, v]);
  const place = items.flatMap(([k]) => spots[k] ?? []), across = (of: (r: LayoutRectangle) => number) => v.interpolate({ inputRange: [0, 1], outputRange: place.map(of) });
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 24, borderBottomWidth: 1, borderBottomColor: ink(10), marginTop: 6 }}>
      {items.map(([k, label]) => (
        <Pressable key={k} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: k === value }} hitSlop={{ left: 10, right: 10 }} onPress={() => onChange(k)}
          onLayout={(e) => { const { layout } = e.nativeEvent; setSpots((had) => ({ ...had, [k]: layout })); }} style={{ paddingTop: 10, paddingBottom: 14 }}>
          <Tone on={k === value}>{(on) => <T sb style={{ fontSize: 17, letterSpacing: -0.3, color: on ? C.text : ink(52) }}>{label}</T>}</Tone>
        </Pressable>
      ))}
      {place.length === items.length && (
        <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 0, bottom: -1, width: 1, height: 2, backgroundColor: C.accent, transform: [{ translateX: across((r) => r.x + r.width / 2 - 0.5) }, { scaleX: across((r) => r.width) }] }} />
      )}
    </View>
  );
}

function SectionHead({ title, note }: Head) {
  return (
    <View style={{ marginTop: 24 }}>
      <SectionHeader title={title} style={{ marginTop: 0, marginBottom: 0 }} />
      {!!note && <T style={{ fontSize: 13, lineHeight: 19, marginTop: 2, paddingHorizontal: 2, color: C.neutral400 }}>{note}</T>}
    </View>
  );
}

// 입문 바틀에서 주종만 골라 보기
function Cats({ only, onChange }: { only: Cat | null; onChange: (c: Cat | null) => void }) {
  return (
    <Reveal dy={0}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -SIDE }} contentContainerStyle={{ gap: 8, paddingTop: 14, paddingHorizontal: SIDE }}>
        {[null, ...BASIC_CATS].map((c) => <Chip key={c ?? 'all'} label={c ? BU.cats[c].ko : tr('All', '전체')} on={c === only} color={c ? NEON[c] : undefined} onPress={() => onChange(c)} />)}
      </ScrollView>
    </Reveal>
  );
}
