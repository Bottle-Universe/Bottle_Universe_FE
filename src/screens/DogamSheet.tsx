// 도감 시트 — 지구본에서 국가를 탭하면 뜨는 팝업. 그 나라 바틀을 열람(읽기 전용).
// 미시음은 ???로 마스킹(카테고리·도수·지역만 힌트), 시음한 것은 공개. 등록은 라벨 스캔으로만 이뤄진다.
// 데이터는 서버 기준(data/atlas.ts): 이름순 50개씩 + 주종 필터, 검색은 서버 /lookup. 서버에 못 닿으면 앱에 든 데이터(오프라인 대비).
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Pressable, TextInput, View } from 'react-native';
import { abvText } from '../data/abv';
import { BU, Cat } from '../data/bottles';
import { bus, CountryInfo } from '../lib/events';
import { countryName, DogamBottle, regionEn, regionName } from '../data/dogam';
import { AtlasSource, LOCAL_ROWS, atlasIndex, atlasTotal, cachedCountryList, loadCountryList, previewCountryList } from '../data/atlas';
import { isDrunk, useBU } from '../state/store';
import { isFavorite } from '../collection/favorites';
import { C, GINK, font, ink, shadow } from '../theme/tokens';
import { BottleName } from '../components/BottleName';
import { Press, Reveal, Tone } from '../components/Motion';
import { ProgressBar, T, Tag } from '../components/ui';
import { matchesName } from '../data/names';
import { locale, tr, useLang } from '../i18n';

const CAT_ORDER: Cat[] = ['whisky', 'wine', 'beer', 'sake'];
const ROW_H = 51; // 목록 한 줄의 높이

// 시트의 바탕. 떠오르고 물러나는 일과 놓이는 자리(화면 아래 40%까지 — 국가·핀이 보이게)는 우주 화면이 정한다.
// 지도 경계선이 목록 위로 비쳐 산만하지 않게 불투명하게 칠한다
const Sheet = ({ children }: { children: React.ReactNode }) => <View style={{ maxHeight: '100%', backgroundColor: C.sheet, borderRadius: 18, ...shadow.lg }}>{children}</View>;

// 탭하면 상세로 접속. 시음=공개, 미시음=???(상세는 마스킹). 등록은 스캔으로만.
function Row({ b, tasted, onOpen }: { b: DogamBottle; tasted: boolean; onOpen: () => void }) {
  const clKo = BU.clusters[b.cl]?.ko || b.cl;
  const meta = [BU.cats[b.cat].ko, abvText(b), regionName(b.rg)].filter(Boolean).join(' · ');
  return (
    <Pressable
      onPress={onOpen}
      style={({ pressed }) => [
        { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: ink(7) },
        pressed && { opacity: 0.55 },
      ]}
    >
      <View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: tasted ? GINK[b.cat] : C.unkInk }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <BottleName of={tasted ? b : { n: '???' }} style={{ fontSize: 13 }} numberOfLines={1}
          before={!tasted && isFavorite(b.id) && <T style={{ color: C.accent700 }}>★ </T>} />
        <T style={{ fontSize: 12, color: C.muted }} numberOfLines={1}>{tasted ? `${clKo} · ${meta}` : meta}</T>
      </View>
      {tasted
        ? <Tag kind="accent" style={{ paddingVertical: 2 }}>{tr('Tasted', '시음함')}</Tag>
        : <Tag kind="neutral" style={{ paddingVertical: 2 }}>{tr('Untasted', '미시음')}</Tag>}
      <T style={{ fontSize: 15, color: ink(35), marginLeft: 1 }}>›</T>
    </Pressable>
  );
}

// syncing = 앱 데이터를 먼저 보여 주고 서버 목록을 기다리는 중
interface ListState { source: AtlasSource; rows: DogamBottle[]; cursor: string | null; total: number; loading: boolean; failed: boolean; syncing?: boolean }

export default function DogamSheet({ country }: { country: CountryInfo }) {
  const { st, set } = useBU();
  const lang = useLang();
  const iso = country.id;
  const cName = countryName(iso) || country.name || country.ko;
  const num = (n: number) => n.toLocaleString(locale());
  const [cat, setCat] = useState<Cat | null>(null);
  const [list, setList] = useState<ListState | null>(null);
  const [q, setQ] = useState('');
  const [dq, setDq] = useState(''); // 디바운스된 검색어 — 입력마다 서버를 부르지 않음
  const seq = useRef(0);

  // 목록 — (국가, 주종, 검색어)별로 기억해 둔 것이 있으면 요청 없이 바로 보여 주고, 없을 때만 서버에 묻는다(data/atlas.ts 캐시).
  // 검색도 같은 목록 API(q = 상품명·지역명 부분 검색)라 주종 필터·더 보기가 그대로 된다.
  // more=true 는 "더 보기"(다음 페이지를 이어 붙임). 응답이 왔을 때 화면 조건이 바뀌었으면 화면은 그대로 두되 캐시에는 남는다.
  // 서버 목록은 한 번에 약 7초라, 기다리는 동안 앱에 든 데이터를 먼저 보여 주고(syncing) 서버 응답이 오면 교체한다.
  const loadPage = useCallback((c: Cat | null, query: string, more: boolean) => {
    const mySeq = ++seq.current;
    let waiting = true; // 서버 답을 기다리는 중 — 앱 데이터는 그동안만 찾는다
    if (!more) {
      const cached = cachedCountryList(iso, c, query);
      if (cached) { setList({ ...cached, loading: false, failed: false }); return; }
      previewCountryList(iso, c, query, () => waiting && mySeq === seq.current).then((l) => {
        if (mySeq !== seq.current || !l.rows.length) return;
        setList((s) => (s && s.loading ? { ...l, loading: false, failed: false, syncing: true } : s));
      });
    }
    setList((s) => (more && s ? { ...s, loading: true, failed: false } : { source: 'server', rows: [], cursor: null, total: 0, loading: true, failed: false }));
    loadCountryList(iso, c, more, query)
      .then((l) => { if (mySeq === seq.current) setList({ ...l, loading: false, failed: false }); })
      .catch(() => { if (mySeq === seq.current) setList((s) => (s ? { ...s, loading: false, failed: true } : s)); })
      .finally(() => { waiting = false; });
  }, [iso, lang]); // 목록은 앱 언어 이름순 — 언어가 바뀌면 다시 불러온다

  useEffect(() => { setCat(null); setQ(''); setDq(''); }, [iso]);
  useEffect(() => { const t = setTimeout(() => setDq(q.trim()), 400); return () => clearTimeout(t); }, [q]);
  useEffect(() => { loadPage(cat, dq, false); return () => { seq.current++; }; }, [loadPage, cat, dq]);

  const total = atlasTotal(iso);
  const cats = atlasIndex().countries[iso]?.cats || {};
  const catList = CAT_ORDER.filter((c) => (cats[c] || 0) > 0);
  const searchMode = !!dq;
  // 내가 시음한 이 나라 바틀 — 목록 맨 위에(최근 시음 순). 서버 목록은 이름순 50개씩이라 시음한 바틀이 아직 안 불러온
  // 페이지에 있을 수 있으므로, 목록에서 찾지 않고 시음 기록에서 바로 꺼내 붙이고 아래 목록에서는 뺀다. 검색 중이면 검색어에 맞는 것만.
  const tastedRows = useMemo<DogamBottle[]>(() => BU.tastedList()
    .filter((r) => r.iso === iso && (!cat || r.cat === cat)
      && (!dq || matchesName(r, dq, r.rg, regionEn(r.rg ?? null))))
    .sort((a, b) => (b.at || 0) - (a.at || 0))
    .map((r) => ({ id: r.id, n: r.n, nk: r.nk, ne: r.ne, cat: r.cat, cl: r.cl, abv: r.abv, rg: r.rg ?? null, sub: r.sub ?? null, desc: r.desc ?? null, src: r.src ?? null })),
  [iso, cat, dq, st.dataVersion]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = [...tastedRows, ...(list?.rows ?? []).filter((b) => !tastedRows.some((t) => t.id === b.id))];
  const pct = total ? Math.round((country.drunk / total) * 100) : 0;
  const offline = list?.source === 'local' && !list.syncing;
  const waiting = !searchMode && !tastedRows.length && (!list || (list.loading && !list.rows.length));

  // 바틀 없는 나라(지도에서 회색) = 준비 중 — 빈 목록 대신 Coming soon 안내. 목록을 확인하는 중이면 기다린다.
  if (total === 0 && !(list?.loading) && !(list && list.rows.length)) {
    return (
      <Sheet>
        <View style={{ paddingTop: 14, paddingHorizontal: 16, paddingBottom: 26 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T sb numberOfLines={1} style={{ fontSize: 20, flexShrink: 1 }}>{cName}</T>
            <Tag kind="neutral" style={{ paddingVertical: 2 }}>{tr('Coming soon', '준비 중')}</Tag>
            <View style={{ flex: 1 }} />
            <Pressable onPress={() => bus.emit('bu-country-clear')} hitSlop={12} accessibilityRole="button" accessibilityLabel={tr('Close', '닫기')}
              style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card }}>
              <T style={{ fontSize: 15, color: C.text, lineHeight: 18 }}>×</T>
            </Pressable>
          </View>
          <View style={{ alignItems: 'center', paddingTop: 20, paddingBottom: 6 }}>
            <T sb style={{ fontSize: 15, color: ink(60), letterSpacing: 0.3 }}>{tr('Coming soon', '준비 중')}</T>
            <T style={{ fontSize: 11.5, color: ink(45), marginTop: 7, textAlign: 'center', lineHeight: 18 }}>
              {tr('No bottles for this region yet\nthis country’s collection is coming soon', '이 지역에는 아직 바틀이 없어요\n이 나라의 컬렉션을 준비하고 있어요')}
            </T>
          </View>
        </View>
      </Sheet>
    );
  }

  const footer = () => {
    if (!list) return null;
    if (list.loading) return <ActivityIndicator color={C.accent} style={{ paddingVertical: 10 }} />;
    if (list.syncing) return null;
    if (list.source === 'server') {
      if (list.failed) {
        return (
          <Pressable onPress={() => loadPage(cat, dq, true)} hitSlop={6} style={{ paddingVertical: 10, alignItems: 'center' }}>
            <T sb style={{ fontSize: 11.5, color: C.accent2_700 }}>{tr('Couldn’t load more — tap to retry', '더 불러오지 못했어요 — 눌러서 다시 시도')}</T>
          </Pressable>
        );
      }
      return list.cursor ? (
        <Pressable onPress={() => loadPage(cat, dq, true)} hitSlop={6} style={{ paddingVertical: 10, alignItems: 'center' }}>
          <T sb style={{ fontSize: 11.5, color: C.accent700 }}>
            {list.total >= 0
              ? tr('Load more', '더 보기') + ` · ${num(list.rows.length)} / ${num(list.total)}`
              : tr(`Load more · ${num(list.rows.length)} found`, `더 보기 · ${num(list.rows.length)}개 찾음`)}
          </T>
        </Pressable>
      ) : null;
    }
    return list.total > LOCAL_ROWS ? (
      <T style={{ fontSize: 10, color: ink(45), paddingVertical: 10, textAlign: 'center' }}>
        {tr(`Showing ${num(LOCAL_ROWS)} / ${num(list.total)} — narrow with search`, `${num(list.total)}개 중 ${num(LOCAL_ROWS)}개 표시 — 검색으로 좁혀 보세요`)}
      </T>
    ) : null;
  };

  return (
    <Sheet>
      <View style={{ paddingTop: 14, paddingHorizontal: 16, paddingBottom: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T sb numberOfLines={1} style={{ fontSize: 20, flexShrink: 1 }}>{cName}</T>
          <T style={{ fontSize: 12, color: ink(55) }}>{tr(`${num(total)} bottles`, `바틀 ${num(total)}개`)}</T>
          {offline && <Tag kind="neutral" style={{ paddingVertical: 1 }}>{tr('Offline copy', '오프라인 사본')}</Tag>}
          {list?.syncing && <ActivityIndicator size="small" color={ink(45)} accessibilityLabel={tr('Updating list', '목록 갱신 중')} />}
          <View style={{ flex: 1 }} />
          <Pressable onPress={() => bus.emit('bu-country-clear')} hitSlop={12} accessibilityRole="button" accessibilityLabel={tr('Close', '닫기')}
            style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: C.card }}>
            <T style={{ fontSize: 15, color: C.text, lineHeight: 18 }}>×</T>
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <ProgressBar pct={pct} color={C.green} height={5} style={{ flex: 1, borderRadius: 2 }} />
          <T style={{ fontSize: 12, color: C.muted }}>{tr(`${country.drunk}/${total} tasted · ${pct}%`, `${country.drunk}/${total} 시음 · ${pct}%`)}</T>
        </View>
        {catList.length > 1 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 9 }}>
            {[null, ...catList].map((c) => {
              const on = cat === c;
              return (
                <Press key={c || 'all'} onPress={() => setCat(c)} hitSlop={4} accessibilityRole="button" accessibilityState={{ selected: on }}>
                  <Tone on={on}>
                    {(on) => (
                      <View style={{ paddingVertical: 3, paddingHorizontal: 9, borderRadius: 14, backgroundColor: on ? C.accent100 : 'transparent' }}>
                        <T sb style={{ fontSize: 10.5, color: on ? C.accent800 : ink(65) }}>{c ? `${BU.cats[c].ko} ${num(cats[c] || 0)}` : tr('All', '전체')}</T>
                      </View>
                    )}
                  </Tone>
                </Press>
              );
            })}
          </View>
        )}
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={tr('Search by name or region', '이름이나 지역으로 검색')}
          placeholderTextColor={C.neutral400}
          autoCorrect={false}
          returnKeyType="search"
          underlineColorAndroid="transparent"
          style={{
            marginTop: 10, fontFamily: font.regular, fontSize: 13, color: C.text,
            paddingVertical: 7, paddingHorizontal: 10,
            borderRadius: 14, backgroundColor: C.card,
          }}
        />
      </View>

      {/* 목록 자리는 다 채웠을 때의 높이로 처음부터 잡아 둔다 — 불러오거나 걸러 보는 동안 시트가 줄었다 늘어나지 않게. 시트의 상한을 넘으면 그만큼 줄어든다 */}
      <View style={{ height: Math.min(Math.max(total, 2), 8) * ROW_H + 14, flexShrink: 1 }}>
        {waiting ? (
          // 금방 오면 보이지 않는다
          <Reveal dy={0} delay={300} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={C.accent} />
            <T style={{ fontSize: 11, color: ink(55), marginTop: 8 }}>{tr('Loading atlas…', '도감 불러오는 중…')}</T>
          </Reveal>
        ) : (
          <Reveal key={`${iso}|${cat}|${dq}`} dy={8} style={{ flex: 1 }}>
            <FlatList
              data={rows}
              extraData={st.dataVersion + lang}
              keyExtractor={(b) => b.id}
              keyboardShouldPersistTaps="handled"
              style={{ paddingHorizontal: 14 }}
              contentContainerStyle={{ paddingBottom: 14 }}
              initialNumToRender={6}
              windowSize={7}
              renderItem={({ item }) => (
                <Row
                  b={item}
                  tasted={isDrunk(item.id)}
                  onOpen={() => { Keyboard.dismiss(); set({ detailBottle: { ...item, iso }, detailId: item.id, detailNamed: null, page: 'detail', backTo: null }); }}
                />
              )}
              ListEmptyComponent={
                list?.loading ? undefined : (
                  <T style={{ fontSize: 11.5, color: ink(55), paddingVertical: 16, textAlign: 'center' }}>
                    {searchMode ? tr('No matching bottles', '맞는 바틀이 없어요') : list?.failed ? tr('Couldn’t load this country’s bottles', '이 나라의 바틀을 불러오지 못했어요') : tr('No bottles', '바틀이 없어요')}
                  </T>
                )
              }
              ListFooterComponent={footer() ?? undefined}
            />
          </Reveal>
        )}
      </View>
    </Sheet>
  );
}
