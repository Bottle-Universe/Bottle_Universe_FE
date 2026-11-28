// 도감 시트 — 지구본에서 국가를 탭하면 뜨는 팝업. 그 나라 바틀을 열람(읽기 전용).
// 미시음은 ???로 마스킹(카테고리·도수·지역만 힌트), 시음한 것은 공개. 등록은 라벨 스캔으로만 이뤄진다.
// 데이터는 서버 기준(data/atlas.ts): 이름순 50개씩 + 주종 필터, 검색은 서버 /lookup. 서버에 못 닿으면 앱에 든 데이터(오프라인 대비).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, FlatList, Pressable, TextInput, View } from 'react-native';
import { BU, Cat } from '../data/bottles';
import { bus, CountryInfo } from '../lib/events';
import { DogamBottle, regionEn } from '../data/dogam';
import { AtlasSource, atlasIndex, atlasTotal, cachedCountryList, loadCountryList, searchCountryCached } from '../data/atlas';
import { isDrunk, useBU } from '../state/store';
import { isFavorite } from '../collection/favorites';
import { C, GINK, font, ink, paper, shadow } from '../theme/tokens';
import { Overline, ProgressBar, T, Tag } from '../components/ui';

const CAT_KO: Record<Cat, string> = { sake: 'Sake', wine: 'Wine', beer: 'Beer', whisky: 'Whisky' };
const CAT_ORDER: Cat[] = ['whisky', 'wine', 'beer', 'sake'];
const RENDER_CAP = 300; // 앱 데이터(오프라인) 목록 렌더 상한 (대국가 성능)

function Rise({ children }: { children: React.ReactNode }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 260, easing: Easing.out(Easing.ease), useNativeDriver: true }).start();
  }, [v]);
  return (
    <Animated.View
      style={{
        // 화면을 덜 가려 국가·핀이 보이도록 낮춤(56%→40%) + 반투명(지도가 비쳐 핀 확인 가능)
        position: 'absolute', left: 12, right: 12, bottom: 92, zIndex: 3, maxHeight: '40%',
        backgroundColor: paper(85), borderRadius: 2, ...shadow.lg,
        opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

// 탭하면 상세로 접속. 시음=공개, 미시음=???(상세는 마스킹). 등록은 스캔으로만.
function Row({ b, tasted, onOpen }: { b: DogamBottle; tasted: boolean; onOpen: () => void }) {
  const clKo = BU.clusters[b.cl]?.ko || b.cl;
  const meta = [CAT_KO[b.cat], b.abv != null ? b.abv + '%' : null, regionEn(b.rg)].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={onOpen}
      style={({ pressed }) => [
        { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: ink(7) },
        pressed && { opacity: 0.55 },
      ]}
    >
      <View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: tasted ? GINK[b.cat] : '#201e1d' }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T sb style={{ fontSize: 13 }} numberOfLines={1}>{isFavorite(b.id) && <T style={{ color: C.accent700 }}>★ </T>}{tasted ? b.n : '???'}</T>
        <T style={{ fontSize: 10.5, color: ink(55) }} numberOfLines={1}>{tasted ? `${clKo} · ${meta}` : meta}</T>
      </View>
      {tasted
        ? <Tag kind="accent" style={{ paddingVertical: 2 }}>Tasted</Tag>
        : <Tag kind="neutral" style={{ paddingVertical: 2 }}>Untasted</Tag>}
      <T style={{ fontSize: 15, color: ink(35), marginLeft: 1 }}>›</T>
    </Pressable>
  );
}

interface ListState { source: AtlasSource; rows: DogamBottle[]; cursor: string | null; total: number; loading: boolean; failed: boolean }

export default function DogamSheet({ country }: { country: CountryInfo }) {
  const { st, set } = useBU();
  const iso = country.id;
  const [cat, setCat] = useState<Cat | null>(null);
  const [list, setList] = useState<ListState | null>(null);
  const [q, setQ] = useState('');
  const [dq, setDq] = useState(''); // 디바운스된 검색어 — 입력마다 서버를 부르지 않음
  const [found, setFound] = useState<{ q: string; source: AtlasSource; rows: DogamBottle[] } | null>(null);
  const [searching, setSearching] = useState(false);
  const seq = useRef(0);
  const sseq = useRef(0);

  // 목록 — (국가, 주종)별로 기억해 둔 것이 있으면 요청 없이 바로 보여 주고, 없을 때만 서버에 묻는다(data/atlas.ts 캐시).
  // more=true 는 "더 보기"(다음 페이지를 이어 붙임). 응답이 왔을 때 화면이 다른 주종이면 화면은 그대로 두되 캐시에는 남는다.
  const loadPage = useCallback((c: Cat | null, more: boolean) => {
    const mySeq = ++seq.current;
    if (!more) {
      const cached = cachedCountryList(iso, c);
      if (cached) { setList({ ...cached, loading: false, failed: false }); return; }
    }
    setList((s) => (more && s ? { ...s, loading: true, failed: false } : { source: 'server', rows: [], cursor: null, total: 0, loading: true, failed: false }));
    loadCountryList(iso, c, more)
      .then((l) => { if (mySeq === seq.current) setList({ ...l, loading: false, failed: false }); })
      .catch(() => { if (mySeq === seq.current) setList((s) => (s ? { ...s, loading: false, failed: true } : s)); });
  }, [iso]);

  useEffect(() => { setCat(null); setQ(''); setDq(''); setFound(null); }, [iso]);
  useEffect(() => { loadPage(cat, false); }, [loadPage, cat]);

  useEffect(() => { const t = setTimeout(() => setDq(q.trim()), 350); return () => clearTimeout(t); }, [q]);
  // 검색 — 검색어가 바뀔 때만 부른다(결과는 국가·검색어별로 기억). 주종 필터는 아래 rows 에서 걸러, 주종을 바꿔도 다시 검색하지 않는다.
  useEffect(() => {
    if (!dq) { setFound(null); setSearching(false); return; }
    const mySeq = ++sseq.current;
    setSearching(true);
    searchCountryCached(iso, dq, regionEn)
      .then((r) => { if (mySeq === sseq.current) setFound({ q: dq, source: r.source, rows: r.rows }); })
      .catch(() => { if (mySeq === sseq.current) setFound({ q: dq, source: 'local', rows: [] }); })
      .finally(() => { if (mySeq === sseq.current) setSearching(false); });
  }, [iso, dq]);

  const total = atlasTotal(iso);
  const cats = atlasIndex().countries[iso]?.cats || {};
  const catList = CAT_ORDER.filter((c) => (cats[c] || 0) > 0);
  const searchMode = !!dq;
  // 내가 시음한 이 나라 바틀 — 목록 맨 위에(최근 시음 순). 서버 목록은 이름순 50개씩이라 시음한 바틀이 아직 안 불러온
  // 페이지에 있을 수 있으므로, 목록에서 찾지 않고 시음 기록에서 바로 꺼내 붙이고 아래 목록에서는 뺀다.
  const tastedRows = useMemo<DogamBottle[]>(() => BU.tastedList()
    .filter((r) => r.iso === iso && (!cat || r.cat === cat))
    .sort((a, b) => (b.at || 0) - (a.at || 0))
    .map((r) => ({ id: r.id, n: r.n, cat: r.cat, cl: r.cl, abv: r.abv, rg: r.rg ?? null, sub: r.sub ?? null, desc: r.desc ?? null, src: r.src ?? null })),
  [iso, cat, st.dataVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const baseRows = searchMode ? (found?.rows ?? []).filter((b) => !cat || b.cat === cat) : (list ? (list.source === 'local' ? list.rows.slice(0, RENDER_CAP) : list.rows) : []);
  const rows = searchMode
    // 검색 결과는 그대로 두되 시음한 것을 앞으로(같은 그룹 안에서는 원래 순서 유지)
    ? [...baseRows.filter((b) => isDrunk(b.id)), ...baseRows.filter((b) => !isDrunk(b.id))]
    : [...tastedRows, ...baseRows.filter((b) => !tastedRows.some((t) => t.id === b.id))];
  const pct = total ? Math.round((country.drunk / total) * 100) : 0;
  const offline = (searchMode ? found?.source : list?.source) === 'local';

  // 바틀 없는 나라(지도에서 회색) = 준비 중 — 빈 목록 대신 Coming soon 안내. 목록을 확인하는 중이면 기다린다.
  if (total === 0 && !(list?.loading) && !(list && list.rows.length)) {
    return (
      <Rise>
        <View style={{ paddingTop: 12, paddingHorizontal: 14, paddingBottom: 26 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Overline>Atlas · Origin</Overline>
            <View style={{ flex: 1 }} />
            <Pressable onPress={() => bus.emit('bu-country-clear')} hitSlop={10}>
              <T style={{ fontSize: 16, color: C.text, lineHeight: 20 }}>×</T>
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
            <T sb style={{ fontSize: 18 }}>{country.ko || country.name}</T>
            <Tag kind="neutral" style={{ paddingVertical: 2 }}>Coming soon</Tag>
          </View>
          <View style={{ alignItems: 'center', paddingTop: 20, paddingBottom: 6 }}>
            <T sb style={{ fontSize: 15, color: ink(60), letterSpacing: 0.3 }}>Coming soon</T>
            <T style={{ fontSize: 11.5, color: ink(45), marginTop: 7, textAlign: 'center', lineHeight: 18 }}>
              No bottles for this region yet{'\n'}this country’s collection is coming soon
            </T>
          </View>
        </View>
      </Rise>
    );
  }

  const footer = () => {
    if (searchMode) {
      if (searching) return <ActivityIndicator color={C.accent} style={{ paddingVertical: 10 }} />;
      return found && found.source === 'server' && found.rows.length ? (
        <T style={{ fontSize: 10, color: ink(45), paddingVertical: 10, textAlign: 'center' }}>Closest matches by name</T>
      ) : null;
    }
    if (!list) return null;
    if (list.loading) return <ActivityIndicator color={C.accent} style={{ paddingVertical: 10 }} />;
    if (list.source === 'server') {
      if (list.failed) {
        return (
          <Pressable onPress={() => loadPage(cat, true)} hitSlop={6} style={{ paddingVertical: 10, alignItems: 'center' }}>
            <T sb style={{ fontSize: 11.5, color: C.accent2_700 }}>Couldn’t load more — tap to retry</T>
          </Pressable>
        );
      }
      return list.cursor ? (
        <Pressable onPress={() => loadPage(cat, true)} hitSlop={6} style={{ paddingVertical: 10, alignItems: 'center' }}>
          <T sb style={{ fontSize: 11.5, color: C.accent700 }}>
            {`Load more · ${list.rows.length.toLocaleString('en-US')} / ${list.total.toLocaleString('en-US')}`}
          </T>
        </Pressable>
      ) : null;
    }
    return list.rows.length > RENDER_CAP ? (
      <T style={{ fontSize: 10, color: ink(45), paddingVertical: 10, textAlign: 'center' }}>
        Showing {RENDER_CAP.toLocaleString('en-US')} / {list.rows.length.toLocaleString('en-US')} — narrow with search
      </T>
    ) : null;
  };

  return (
    <Rise>
      <View style={{ paddingTop: 12, paddingHorizontal: 14, paddingBottom: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Overline>Atlas · Origin</Overline>
          {offline && <Tag kind="neutral" style={{ paddingVertical: 1 }}>Offline copy</Tag>}
          <View style={{ flex: 1 }} />
          <Pressable onPress={() => bus.emit('bu-country-clear')} hitSlop={10}>
            <T style={{ fontSize: 16, color: C.text, lineHeight: 20 }}>×</T>
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 2 }}>
          <T sb style={{ fontSize: 18 }}>{country.name || country.ko}</T>
          <T style={{ fontSize: 11, color: ink(55) }}>{total.toLocaleString('en-US')} bottles</T>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <ProgressBar pct={pct} color={C.green} height={5} style={{ flex: 1, borderRadius: 2 }} />
          <T style={{ fontSize: 10.5, color: ink(55) }}>{country.drunk}/{total} tasted · {pct}%</T>
        </View>
        {catList.length > 1 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 9 }}>
            {[null, ...catList].map((c) => {
              const on = cat === c;
              return (
                <Pressable key={c || 'all'} onPress={() => setCat(c)} hitSlop={4}
                  style={{ paddingVertical: 3, paddingHorizontal: 9, borderRadius: 2, borderWidth: 1, borderColor: on ? C.accent : C.neutral300, backgroundColor: on ? C.accent100 : 'transparent' }}>
                  <T sb style={{ fontSize: 10.5, color: on ? C.accent800 : ink(65) }}>
                    {c ? `${CAT_KO[c]} ${(cats[c] || 0).toLocaleString('en-US')}` : 'All'}
                  </T>
                </Pressable>
              );
            })}
          </View>
        )}
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search by name"
          placeholderTextColor={C.neutral400}
          autoCorrect={false}
          underlineColorAndroid="transparent"
          style={{
            marginTop: 10, fontFamily: font.regular, fontSize: 13, color: C.text,
            paddingVertical: 7, paddingHorizontal: 10, borderWidth: 1, borderColor: C.neutral300,
            borderRadius: 2, backgroundColor: C.card,
          }}
        />
      </View>

      {!searchMode && !tastedRows.length && (!list || (list.loading && !list.rows.length)) ? (
        <View style={{ paddingVertical: 30, alignItems: 'center' }}>
          <ActivityIndicator color={C.accent} />
          <T style={{ fontSize: 11, color: ink(55), marginTop: 8 }}>Loading atlas…</T>
        </View>
      ) : (
        <FlatList
          data={rows}
          extraData={st.dataVersion}
          keyExtractor={(b) => b.id}
          keyboardShouldPersistTaps="handled"
          style={{ paddingHorizontal: 14 }}
          contentContainerStyle={{ paddingBottom: 14 }}
          initialNumToRender={12}
          windowSize={7}
          renderItem={({ item }) => (
            <Row
              b={item}
              tasted={isDrunk(item.id)}
              onOpen={() => set({ detailBottle: { ...item, iso }, detailId: item.id, page: 'detail', backTo: null })}
            />
          )}
          ListEmptyComponent={
            (searchMode && searching) || (!searchMode && list?.loading) ? null : (
              <T style={{ fontSize: 11.5, color: ink(55), paddingVertical: 16, textAlign: 'center' }}>
                {searchMode ? 'No matching bottles' : list?.failed ? 'Couldn’t load this country’s bottles' : 'No bottles'}
              </T>
            )
          }
          ListFooterComponent={footer()}
        />
      )}
    </Rise>
  );
}
