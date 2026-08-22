// 도감 시트 — 지구본에서 국가를 탭하면 뜨는 팝업. 그 나라 데이터셋 바틀을 열람(읽기 전용).
// 미시음은 ???로 마스킹(카테고리·도수·지역만 힌트), 시음한 것은 공개. 등록은 라벨 스캔으로만 이뤄진다.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, FlatList, Pressable, TextInput, View } from 'react-native';
import { BU, Cat } from '../data/bottles';
import { bus, CountryInfo } from '../lib/events';
import { loadCountry, DogamBottle, countryTotal, regionEn } from '../data/dogam';
import { isDrunk, useBU } from '../state/store';
import { C, GINK, font, ink, paper, shadow } from '../theme/tokens';
import { Overline, ProgressBar, T, Tag } from '../components/ui';

const CAT_KO: Record<Cat, string> = { sake: 'Sake', wine: 'Wine', beer: 'Beer', whisky: 'Whisky' };
const RENDER_CAP = 300; // 검색/렌더 상한 (대국가 성능)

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
        <T sb style={{ fontSize: 13 }} numberOfLines={1}>{tasted ? b.n : '???'}</T>
        <T style={{ fontSize: 10.5, color: ink(55) }} numberOfLines={1}>{tasted ? `${clKo} · ${meta}` : meta}</T>
      </View>
      {tasted
        ? <Tag kind="accent" style={{ paddingVertical: 2 }}>Tasted</Tag>
        : <Tag kind="neutral" style={{ paddingVertical: 2 }}>Untasted</Tag>}
      <T style={{ fontSize: 15, color: ink(35), marginLeft: 1 }}>›</T>
    </Pressable>
  );
}

export default function DogamSheet({ country }: { country: CountryInfo }) {
  const { st, set } = useBU();
  const [all, setAll] = useState<DogamBottle[] | null>(null);
  const [q, setQ] = useState('');
  const [dq, setDq] = useState(''); // 디바운스된 검색어 — 대국가(95K) 필터를 매 키입력마다 돌리지 않음
  const iso = country.id;

  useEffect(() => {
    let alive = true;
    setAll(null);
    loadCountry(iso).then((d) => { if (alive) setAll(d); });
    return () => { alive = false; };
  }, [iso]);

  useEffect(() => { const t = setTimeout(() => setDq(q), 220); return () => clearTimeout(t); }, [q]);

  const total = countryTotal(iso);
  // 검색 필터 + 상한. 시음 표시(dataVersion)로는 재필터하지 않고 FlatList extraData로 행만 갱신.
  const rows = useMemo(() => {
    if (!all) return [];
    const qt = dq.trim().toLowerCase();
    const src = qt ? all.filter((b) => (b.n + ' ' + (b.rg || '') + ' ' + (regionEn(b.rg) || '')).toLowerCase().includes(qt)) : all;
    return src.slice(0, RENDER_CAP);
  }, [all, dq]);

  const pct = total ? Math.round((country.drunk / total) * 100) : 0;

  // 바틀 없는 나라(지도에서 회색) = 준비 중 — 빈 목록 대신 Coming soon 안내
  if (total === 0) {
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

  return (
    <Rise>
      <View style={{ paddingTop: 12, paddingHorizontal: 14, paddingBottom: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Overline>Atlas · Origin</Overline>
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
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Search name · region"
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

      {all == null ? (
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
            <T style={{ fontSize: 11.5, color: ink(55), paddingVertical: 16, textAlign: 'center' }}>
              No matching bottles
            </T>
          }
          ListFooterComponent={
            all.length > RENDER_CAP && !q.trim() ? (
              <T style={{ fontSize: 10, color: ink(45), paddingVertical: 10, textAlign: 'center' }}>
                Showing {RENDER_CAP.toLocaleString('en-US')} / {all.length.toLocaleString('en-US')} — narrow with search
              </T>
            ) : null
          }
        />
      )}
    </Rise>
  );
}
