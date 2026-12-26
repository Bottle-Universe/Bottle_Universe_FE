// 도감 탭 — 하단 전환 탭으로 추천(다음에 마실 바틀)과 도감(내가 시음한 바틀)을 오간다.
// 우주 탭의 별자리·지구본 전환과 같은 모양. 두 화면은 처음 열 때 만들고 전환해도 유지해서
// 도감의 검색어·스크롤 위치가 남는다. 추천은 처음 볼 때 만들어야 노출 계측이 실제 노출과 맞는다.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, FlatList, Keyboard, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { abvText } from '../data/abv';
import { BU, Cat } from '../data/bottles';
import { countryName } from '../data/dogam';
import { AtlasTabIcon, RecoFabIcon, SearchIcon } from '../components/Icons';
import { BottleName } from '../components/BottleName';
import { Btn, Overline, T } from '../components/ui';
import { displayName, matchesName } from '../data/names';
import { ease, motionReduced } from '../components/Motion';
import { RecoView } from './AtlasReco';
import { C, CAT_INK, radius, type as typography } from '../theme/tokens';
import { useAtlasInsets } from '../theme/useAtlasInsets';
import { AtlasView, useBU } from '../state/store';
import { locale, tr, useLang } from '../i18n';

// 하단 전환 탭이 탭 바 위에 떠 있어 목록 끝이 가리지 않게 두는 여백
const SWITCH_CLEAR = 150;
const SEG_W = 112;

function Header({ title, sub }: { title: string; sub: string }) {
  return (
    <>
      <Overline>Bottle Universe</Overline>
      <T sb style={typography.title}>{title}</T>
      <T style={{ ...typography.sub, color: C.muted }}>{sub}</T>
    </>
  );
}

// 내가 시음한 바틀 — 검색·주종·정렬
function MineView({ paddingTop, paddingBottom }: { paddingTop: number; paddingBottom: number }) {
  const { st, set } = useBU();
  const lang = useLang();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Cat | null>(null);
  const [byName, setByName] = useState(false);
  const { records, counts } = useMemo(() => {
    const counts = new Map<Cat, number>();
    const records = BU.tastedList().map(r => {
      counts.set(r.cat, (counts.get(r.cat) ?? 0) + 1);
      const meta = [BU.cats[r.cat].ko, r.iso && countryName(r.iso), abvText(r)].filter(Boolean).join(' · ');
      return { ...r, meta };
    });
    return { records, counts };
  }, [st.dataVersion, lang]);
  const countries = useMemo(() => new Set(records.map(r => r.iso).filter(Boolean)).size, [records]);
  const q = query.trim();
  const active = category && counts.has(category) && counts.size > 1 ? category : null;
  const rows = useMemo(() => {
    const matches = records.filter(r => (!active || r.cat === active) && (!q || matchesName(r, q, r.meta)));
    const collator = byName ? new Intl.Collator(locale(), { numeric: true }) : null;
    return matches.sort((a, b) => collator ? collator.compare(displayName(a), displayName(b)) : (b.at ?? 0) - (a.at ?? 0));
  }, [records, active, q, byName]);

  return (
    <FlatList
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets
      contentContainerStyle={{ paddingTop, paddingHorizontal: 20, paddingBottom }}
      data={rows} keyExtractor={r => r.id}
      ListHeaderComponent={<>
        <Header title={tr('Atlas', '도감')}
          sub={records.length ? tr(`${records.length} tasted · ${countries} ${countries === 1 ? 'country' : 'countries'}`, `시음 ${records.length}개 · ${countries}개국`) : tr('Bottles you taste gather here', '시음한 바틀이 여기에 모여요')} />
        {records.length > 0 && <View style={{ marginTop: 20 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: C.elevated, borderRadius: radius, paddingLeft: 14, gap: 10 }}>
            <SearchIcon color={C.muted} size={18} />
            <TextInput value={query} onChangeText={setQuery} placeholderTextColor={C.muted} autoCorrect={false}
              accessibilityLabel={tr('Search atlas', '도감 검색')} placeholder={tr('Bottle, category or country', '바틀, 주종, 국가 검색')}
              style={{ ...typography.body, flex: 1, color: C.text, paddingVertical: 14 }} />
            {!!query && <Btn kind="ghost" label={tr('Clear', '지우기')} onPress={() => setQuery('')} />}
          </View>
          {counts.size > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingTop: 12 }}>
              {[null, ...counts.keys()].map(cat => {
                const selected = cat === active;
                return (
                  <Pressable key={cat ?? 'all'} accessibilityRole="button" accessibilityState={{ selected }} hitSlop={{ top: 4, bottom: 4 }}
                    onPress={() => setCategory(selected ? null : cat)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 20, minHeight: 36, paddingHorizontal: 12,
                      backgroundColor: selected ? C.accent : C.card }}>
                    {!!cat && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: CAT_INK[cat] }} />}
                    <T sb style={{ color: selected ? C.night : C.muted, fontSize: 13 }}>{cat ? BU.cats[cat].ko + ' ' + counts.get(cat) : tr('All', '전체')}</T>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
          {(q || active || rows.length > 1) ? <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 8, minHeight: 32 }}>
            <T accessibilityLiveRegion="polite" style={{ color: C.muted, fontSize: 13 }}>{tr(`${rows.length} ${rows.length === 1 ? 'bottle' : 'bottles'}`, `바틀 ${rows.length}개`)}</T>
            {rows.length > 1 && <Btn kind="ghost" label={byName ? tr('Name ↕', '이름순 ↕') : tr('Newest ↕', '최신순 ↕')} onPress={() => setByName(v => !v)} />}
          </View> : null}
        </View>}
      </>}
      ListEmptyComponent={<View style={{ paddingTop: 54, alignItems: 'center', gap: 16 }}>
        <T style={{ fontSize: 36, color: C.gold }}>✦</T>
        <T sb style={typography.body}>{records.length ? tr('No matches', '검색 결과가 없어요') : tr('No tastings yet', '아직 시음한 바틀이 없어요')}</T>
        {!records.length && <T style={{ ...typography.caption, color: C.muted, textAlign: 'center', marginTop: -8 }}>{tr('Scan a label, or find one to try in For you', '라벨을 스캔하거나 추천에서 마실 바틀을 찾아보세요')}</T>}
        <Btn kind="secondary" label={records.length ? tr('Show all bottles','모든 바틀 보기') : tr('Scan a label','라벨 스캔하기')}
          onPress={() => { if (records.length) { Keyboard.dismiss(); setQuery(''); setCategory(null); } else set({ tab: 'scan' }); }} />
        {!records.length && <Btn kind="ghost" label={tr('See recommendations', '추천 보기')} onPress={() => set({ atlasView: 'reco' })} style={{ marginTop: -8 }} />}
      </View>}
      renderItem={({item}) => (
        <Pressable accessibilityRole="button" onPress={() => set({ page: 'detail', detailId: item.id, detailBottle: null, backTo: null })}
          style={({ pressed }) => ({ flexDirection: 'row', gap: 14, alignItems: 'center', paddingVertical: 18, paddingHorizontal: 18, marginTop: 10, borderRadius: radius, backgroundColor: C.card, opacity: pressed ? 0.65 : 1 })}>
          <T style={{ color: CAT_INK[item.cat], fontSize: 26, textShadowColor: CAT_INK[item.cat], textShadowRadius: 12 }}>✦</T>
          <View style={{ flex: 1, gap: 4 }}>
            <BottleName of={item} style={typography.body} />
            <T style={{ ...typography.sub, color: C.muted }}>{item.meta}</T>
          </View>
          <T style={{ color: C.accent }}>→</T>
        </Pressable>
      )}
    />
  );
}

// 하단 전환 탭 — 탭 바와 같은 유리 면, 선택 표시가 옆으로 미끄러진다.
function ViewSwitch({ view, onChange }: { view: AtlasView; onChange: (v: AtlasView) => void }) {
  const insets = useAtlasInsets();
  const slide = useRef(new Animated.Value(view === 'reco' ? 0 : 1)).current;
  useEffect(() => {
    const to = view === 'reco' ? 0 : 1;
    if (motionReduced()) slide.setValue(to);
    else Animated.timing(slide, { toValue: to, duration: 180, easing: ease.inOut, useNativeDriver: true }).start();
  }, [view, slide]);
  const items: { k: AtlasView; label: string; Icon: typeof AtlasTabIcon }[] = [
    { k: 'reco', label: tr('For you', '추천'), Icon: RecoFabIcon },
    { k: 'mine', label: tr('Atlas', '도감'), Icon: AtlasTabIcon },
  ];
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 82, alignItems: 'center' }}>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', padding: 4, borderRadius: 28, overflow: 'hidden' }}>
        <BlurView pointerEvents="none" intensity={38} tint="systemUltraThinMaterialDark" style={StyleSheet.absoluteFill} />
        <LinearGradient pointerEvents="none" style={StyleSheet.absoluteFill} colors={['#ffffff14', '#ffffff06']} />
        <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 4, top: 4, bottom: 4, width: SEG_W,
          borderRadius: 23, backgroundColor: C.accent, transform: [{ translateX: Animated.multiply(slide, SEG_W) }] }} />
        {items.map(({ k, label, Icon }) => {
          const selected = view === k;
          const color = selected ? C.night : C.muted;
          return (
            <Pressable key={k} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected }}
              onPress={() => onChange(k)}
              style={({ pressed }) => ({ width: SEG_W, minHeight: 44, paddingHorizontal: 6, borderRadius: 23, flexDirection: 'row',
                alignItems: 'center', justifyContent: 'center', gap: 6, opacity: pressed ? 0.75 : 1 })}>
              <Icon size={20} color={color} />
              <T sb style={{ color, fontSize: 14 }}>{label}</T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function AtlasScreen() {
  const insets = useAtlasInsets();
  const { st, set } = useBU();
  const view = st.atlasView;
  // 한 번 연 화면만 마운트해 유지한다 — 추천은 처음 볼 때 노출을 기록한다.
  // 현재 view 는 useEffect 를 기다리지 않고 같은 렌더에서 즉시 마운트해야 Fabric 네이티브 fade 애니메이션이 0에서 멈추지 않는다.
  const [opened, setOpened] = useState<ReadonlySet<AtlasView>>(() => new Set([view]));
  useEffect(() => { setOpened(s => (s.has(view) ? s : new Set(s).add(view))); }, [view]);
  const showReco = view === 'reco' || opened.has('reco');
  const showMine = view === 'mine' || opened.has('mine');
  // 전환하면 새 화면이 살짝 떠오르며 나타난다.
  const fade = useRef(new Animated.Value(1)).current;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (motionReduced()) { fade.setValue(1); return; }
    fade.setValue(0);
    const anim = Animated.timing(fade, { toValue: 1, duration: 260, easing: ease.out, useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [view, fade]);
  const change = (v: AtlasView) => { if (v !== view) { Keyboard.dismiss(); set({ atlasView: v }); } };

  const tasted = BU.tastedList().length;
  const padTop = insets.headerTop, padBottom = insets.bottom + SWITCH_CLEAR;
  const layer = (v: AtlasView) => [StyleSheet.absoluteFill, view === v
    ? { opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }
    : { display: 'none' as const }];

  return (
    <View style={{ flex: 1 }}>
      {showReco && (
        <Animated.View style={layer('reco')}>
          <RecoView paddingTop={padTop} paddingBottom={padBottom}
            header={<Header title={tr('For you', '추천')}
              sub={tasted ? tr('Picked from the flavors you’ve tasted', '내가 시음한 바틀의 향미 취향으로 골랐어요') : tr('No tastings yet — start with an aroma you like', '아직 시음 기록이 없어요 — 끌리는 향부터 골라 보세요')} />} />
        </Animated.View>
      )}
      {showMine && (
        <Animated.View style={layer('mine')}>
          <MineView paddingTop={padTop} paddingBottom={padBottom} />
        </Animated.View>
      )}
      <ViewSwitch view={view} onChange={change} />
    </View>
  );
}
