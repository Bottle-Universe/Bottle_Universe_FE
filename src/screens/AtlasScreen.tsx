import React, { useMemo, useState } from 'react';
import { FlatList, Keyboard, Pressable, ScrollView, TextInput, View } from 'react-native';
import { BU, Cat } from '../data/bottles';
import { countryName } from '../data/dogam';
import { SearchIcon } from '../components/Icons';
import { Btn, Overline, T } from '../components/ui';
import { C, CAT_INK, radius, type as typography } from '../theme/tokens';
import { useAtlasInsets } from '../theme/useAtlasInsets';
import { useBU } from '../state/store';
import { locale, tr, useLang } from '../i18n';

export default function AtlasScreen() {
  const insets = useAtlasInsets();
  const { st, set } = useBU();
  const lang = useLang();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Cat | null>(null);
  const [byName, setByName] = useState(false);
  const { records, counts } = useMemo(() => {
    const counts = new Map<Cat, number>();
    const records = BU.tastedList().map(r => {
      counts.set(r.cat, (counts.get(r.cat) ?? 0) + 1);
      const meta = [BU.cats[r.cat].ko, r.iso && countryName(r.iso), r.abv != null && r.abv + '%'].filter(Boolean).join(' · ');
      return { ...r, meta, search: (r.n + ' ' + meta).toLowerCase() };
    });
    return { records, counts };
  }, [st.dataVersion, lang]);
  const q = query.trim().toLowerCase();
  const active = category && counts.has(category) && counts.size > 1 ? category : null;
  const rows = useMemo(() => {
    const matches = records.filter(r => (!active || r.cat === active) && (!q || r.search.includes(q)));
    const collator = byName ? new Intl.Collator(locale(), { numeric: true }) : null;
    return matches.sort((a, b) => collator ? collator.compare(a.n, b.n) : (b.at ?? 0) - (a.at ?? 0));
  }, [records, active, q, byName]);

  return (
    <FlatList
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets
      contentContainerStyle={{ paddingTop: insets.headerTop, paddingHorizontal: 20, paddingBottom: insets.bottom + 88 }}
      data={rows} keyExtractor={r => r.id}
      ListHeaderComponent={<>
        <Overline>Bottle Universe</Overline>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <T sb style={typography.title}>{tr('Atlas', '도감')} · {records.length}</T>
          <Btn style={{ marginRight: insets.headerRight }} kind="ghost" label={tr('Globe →', '지구본 →')} onPress={() => set({ tab: 'universe', uniMode: 'globe', sel: null, focus: null, filterOn: false, searchOn: false })} />
        </View>
        {records.length > 0 && <>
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
        </>}
      </>}
      ListEmptyComponent={<View style={{ paddingTop: 54, alignItems: 'center', gap: 16 }}>
        <T style={{ fontSize: 36, color: C.gold }}>✦</T>
        <T sb style={typography.body}>{records.length ? tr('No matches', '검색 결과가 없어요') : tr('Your tastings will appear here', '시음한 바틀이 여기에 모여요')}</T>
        <Btn kind="secondary" label={records.length ? tr('Show all bottles','모든 바틀 보기') : tr('Scan a label','라벨 스캔하기')}
          onPress={() => { if (records.length) { Keyboard.dismiss(); setQuery(''); setCategory(null); } else set({ tab: 'scan' }); }} />
      </View>}
      renderItem={({item}) => (
        <Pressable accessibilityRole="button" onPress={() => set({ page: 'detail', detailId: item.id, detailBottle: null, backTo: null })}
          style={({ pressed }) => ({ flexDirection: 'row', gap: 14, alignItems: 'center', paddingVertical: 18, paddingHorizontal: 18, marginTop: 10, borderRadius: radius, backgroundColor: C.card, opacity: pressed ? 0.65 : 1 })}>
          <T style={{ color: CAT_INK[item.cat], fontSize: 26, textShadowColor: CAT_INK[item.cat], textShadowRadius: 12 }}>✦</T>
          <View style={{ flex: 1, gap: 4 }}>
            <T sb style={typography.body}>{item.n}</T>
            <T style={{ ...typography.sub, color: C.muted }}>{item.meta}</T>
          </View>
          <T style={{ color: C.accent }}>→</T>
        </Pressable>
      )}
    />
  );
}
