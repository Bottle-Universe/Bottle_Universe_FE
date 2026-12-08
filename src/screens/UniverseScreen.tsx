// 향미 우주 / 원산지 지구본 — 3D(UniverseView) 위 오버레이 UI 전부
// 레퍼런스: dc.html data-screen-label="향미 우주" (62–190행) + renderVals() 우주 관련 값
import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleProp,
  TextInput,
  View,
  ViewStyle,
} from 'react-native';
import Slider from '@react-native-community/slider';
import UniverseView from '../three/UniverseView';
import { BU, Bottle, Cat } from '../data/bottles';
import { atlasIndex } from '../data/atlas';
import { isFavorite } from '../collection/favorites';
import { bus } from '../lib/events';
import { isDrunk, useBU } from '../state/store';
import { C, GINK, NEON, font, ink, paper, shadow } from '../theme/tokens';
import { Btn, Overline, ProgressBar, T } from '../components/ui';
import { FilterIcon, GlobeFabIcon, SearchIcon, StarFabIcon } from '../components/Icons';
import DogamSheet from './DogamSheet';
import { useMyReview } from '../reviews/useMyReview';
import type { MyReviewState } from '../reviews/useMyReview';
import { ReviewError } from '../reviews/api';
import { ratedCount } from '../reviews/axes';
import { getLang, locale, tr } from '../i18n';
import { countryName } from '../data/dogam';

// ── 로컬 헬퍼 ──────────────────────────────────────────────

// 등장 애니메이션 bu-rise — translateY 16→0 + opacity 0→1, 0.22–0.32s ease
function Rise({
  children,
  duration = 250,
  style,
}: {
  children: React.ReactNode;
  duration?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration,
      easing: Easing.bezier(0.25, 0.1, 0.25, 1),
      useNativeDriver: true,
    }).start();
  }, [v, duration]);
  return (
    <Animated.View
      style={[
        style,
        { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] },
      ]}
    >
      {children}
    </Animated.View>
  );
}

// × 텍스트 닫기 버튼
function XBtn({ onPress, size = 16 }: { onPress: () => void; size?: number }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} style={{ paddingHorizontal: 2 }}>
      <T style={{ fontSize: size, color: C.text, lineHeight: size + 4 }}>×</T>
    </Pressable>
  );
}

// 카테고리 칩 — C 사케 / M 와인 / Y 맥주 / K 위스키
function CatChip({ c, dark, on, onPress }: { c: Cat; dark: boolean; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingVertical: 4,
          paddingHorizontal: 10,
          borderRadius: 2,
          borderWidth: 1,
          // 우주 = 다크 칩 / 지구본 = 라이트 지도에 맞춘 종이 칩 (모드 전환 시 함께 바뀜)
          borderColor: dark ? ink(30) : 'rgba(28,33,54,0.20)',
          backgroundColor: on ? (dark ? ink(12) : '#ffffff') : 'transparent',
          opacity: on ? 1 : 0.4,
        },
        pressed && { transform: [{ scale: 0.96 }] },
      ]}
    >
      {/* 우주: 네온 점 + 밝은 글자 / 지구본: 진한 잉크 점 + 진한 글자 (라이트 지도 위 대비) */}
      <View style={{ width: 9, height: 9, borderRadius: 1, backgroundColor: dark ? NEON[c] : GINK[c] }} />
      <T style={{ fontSize: 11, color: dark ? C.text : '#1c2136' }}>
        {BU.cats[c].plate + ' ' + BU.cats[c].ko}
      </T>
    </Pressable>
  );
}

// 34px 원형 아이콘 버튼 (uIconStyle)
function UIconBtn({
  dark,
  onPress,
  badge,
  children,
}: {
  dark: boolean;
  onPress: () => void;
  badge?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        {
          width: 34,
          height: 34,
          borderRadius: 17,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: 1,
          // 우주 = 다크(인디고 칩과 통일) / 지구본 = 라이트 지도에 맞춘 종이색 — 모드 전환 시 함께 바뀜
          borderColor: dark ? ink(20) : 'rgba(28,33,54,0.20)',
          backgroundColor: dark ? 'rgba(23,27,48,0.85)' : 'rgba(243,242,242,0.92)',
        },
        pressed && { transform: [{ scale: 0.92 }] },
      ]}
    >
      {children}
      {badge && (
        <View
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            width: 9,
            height: 9,
            borderRadius: 4.5,
            backgroundColor: C.accent2,
            borderWidth: 1.5,
            borderColor: dark ? C.bg : '#f3f2f2',
          }}
        />
      )}
    </Pressable>
  );
}

// 향미 계열 필터 칩 (clChipStyle)
function ClChip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        {
          paddingVertical: 4,
          paddingHorizontal: 10,
          borderRadius: 2,
          borderWidth: 1,
          borderColor: on ? 'transparent' : C.neutral200,
          backgroundColor: on ? C.accent100 : 'transparent',
        },
        pressed && { transform: [{ scale: 0.96 }] },
      ]}
    >
      <T style={{ fontSize: 11, color: on ? C.accent800 : C.text }}>{label}</T>
    </Pressable>
  );
}

// 선택 카드(스캔 등록 직후 포함)의 리뷰 버튼 — 작성 전: 작성 창으로 / 작성 후: 상세의 My review 로 / 로그인 전: 계정 탭.
// 리뷰 창은 상세 화면(탭바 위 레이어)의 것을 그대로 쓴다 — 우주 화면은 탭바 아래 레이어라 여기서 띄우면 가려진다.
const selReviewUnavailable = (r: MyReviewState) => r.error instanceof ReviewError && r.error.code === 'product_unavailable';
function SelReviewButton({ review, onIntent, onSignIn }: { review: MyReviewState; onIntent: (i: 'add' | 'view') => void; onSignIn: () => void }) {
  const style = { paddingVertical: 7, paddingHorizontal: 14 };
  if (!review.signedIn) return <Btn kind="ghost" label={tr('Sign in to review', '로그인하고 리뷰 쓰기')} textStyle={{ fontSize: 12 }} onPress={onSignIn} />;
  if (review.loading && !review.review) return null;
  if (selReviewUnavailable(review)) return null;
  if (review.review) return <Btn kind="secondary" label={tr('My review', '내 리뷰')} textStyle={{ fontSize: 12.5 }} style={style} onPress={() => onIntent('view')} />;
  // 작성 전이거나 조회 오류(서버 미배포 등) — 상세에서 다시 불러오고 상태를 보여 준다
  return <Btn kind="secondary" label={review.error ? tr('Review', '리뷰') : tr('+ Add a review', '+ 리뷰 쓰기')} textStyle={{ fontSize: 12.5 }} style={style} onPress={() => onIntent(review.error ? 'view' : 'add')} />;
}

// 버튼 아래 한 줄 상태 — 내 리뷰가 있을 때만(종류·분석 상태)
function SelReviewStatus({ review }: { review: MyReviewState }) {
  const r = review.review;
  if (!r) return null;
  const s = r.analysis.status;
  const detail = r.type === 'short'
    ? tr(`Quick review · ${ratedCount(r.scores)} notes rated`, `간단 리뷰 · 향미 ${ratedCount(r.scores)}개 평가`)
    : s === 'succeeded' ? tr(`Written review · analyzed (${ratedCount(r.scores)} notes)`, `글 리뷰 · 분석 완료 (향미 ${ratedCount(r.scores)}개)`)
      : s === 'no_flavor' ? tr('Written review · no flavor notes found', '글 리뷰 · 향미 표현을 찾지 못함')
        : s === 'failed' ? tr('Written review · analysis failed', '글 리뷰 · 분석 실패')
          : tr('Written review · analyzing flavor…', '글 리뷰 · 향미 분석 중…');
  return <T style={{ fontSize: 10.5, color: ink(55), marginTop: 8 }}>{detail}</T>;
}

// ── 메인 화면 ──────────────────────────────────────────────

export default function UniverseScreen() {
  const { st, set, mode, dark } = useBU();
  const [showCatLines, setShowCatLines] = useState(false);

  // 우상단 필터 버튼 등장/합체 애니메이션 — 1=우주(검색+필터 2개), 0=지구본(검색 1개).
  // space→globe: 필터가 고정된 검색 버튼으로 슬라이드·축소되며 합쳐짐 / globe→space: 검색 버튼에서 분리돼 나옴.
  const filterAnim = useRef(new Animated.Value(dark ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(filterAnim, {
      toValue: dark ? 1 : 0,
      duration: 240,
      easing: Easing.bezier(0.25, 0.1, 0.25, 1),
      useNativeDriver: true,
    }).start();
  }, [dark, filterAnim]);

  // renderVals와 동일한 파생 계산 (BU.list × BU.drunk — 매 렌더 계산, st.dataVersion으로 리렌더 전파)
  const pinSw = (b: Bottle) => (dark ? NEON[b.cat] : isDrunk(b.id) ? GINK[b.cat] : '#201e1d');

  // 실제 시음한 전체 바틀(시드+데이터셋) — 별자리에 뜨는 것과 동일한 소스, 필터 카운터·onlyIds 모두 이 기준
  const tastedList = BU.tastedList();

  const flt = st.flt;
  const abvNarrowed = flt.abvMin > 0 || flt.abvMax < 70;
  const fltActive = !!flt.cl || abvNarrowed;
  // ABV 미상(null)은 기본(전체) 범위일 땐 항상 통과시키되, 사용자가 실제로 ABV 슬라이더를 좁히면
  // (예: min=0·max=0) "도수를 모르는 바틀"까지 우연히 통과하지 않도록 제외한다.
  const passesAbv = (abv: number | null | undefined) =>
    abv == null ? !abvNarrowed : abv >= flt.abvMin && abv <= flt.abvMax;
  const passes = (b: Bottle) => (!flt.cl || !!flt.cl[b.cl]) && passesAbv(b.abv);
  // "X / Y shown"은 시드 데모 카탈로그가 아니라 실제 시음한 바틀 기준 — 카테고리 칩 on + 필터 통과 개수
  const visCount = tastedList.filter((r) => st.cats[r.cat] && (!fltActive || passes(r as unknown as Bottle))).length;

  const hiddenId: string | null = null; // 실제 스캔 도입으로 고정 데모 타겟 숨김 제거
  const catKeys = Object.keys(BU.cats) as Cat[];
  const catsCsv = catKeys.filter((c) => st.cats[c]).join(',');
  // 별자리에 실제로 뜨는 별은 시드(BU.list)뿐 아니라 시음한 데이터셋 바틀도 포함되므로,
  // 필터 통과 id도 두 소스를 합쳐야 함 — 안 그러면 데이터셋만 시음한 경우 필터 켜자마자 별이 전부 사라짐.
  const passIdSet = fltActive
    ? new Set<string>([
        ...BU.list.filter(passes).map((b) => b.id),
        ...tastedList.filter((r) => passes(r as unknown as Bottle)).map((r) => r.id),
      ])
    : null;
  const onlyIds = fltActive ? (passIdSet && passIdSet.size ? Array.from(passIdSet).join(',') : 'none') : '';

  // 우주(다크) = 밝은 스타라이트 텍스트 / 지구본(라이트 지도) = 진한 잉크 텍스트
  const inkC = dark ? C.text : '#1c2136';
  const mutedC = dark ? ink(60) : 'rgba(28,33,54,0.6)';

  const uniTitle = dark ? tr('Flavor Universe', '향미 우주') : tr('Origin Globe', '원산지 지구본');
  // 별자리 = 시음한 바틀 수, 지구본 = 도감 전체 데이터셋 수 (st.dataVersion으로 재계산)
  const tastedCount = tastedList.length;
  const uniSub = dark
    ? tr(`${tastedCount} tastings · flavor vectors in 3D (UMAP)`, `시음 ${tastedCount}개 · 향미 벡터 3D 배치 (UMAP)`)
    : tr(`${atlasIndex().total.toLocaleString('en-US')} bottles · projected on true origin`, `바틀 ${atlasIndex().total.toLocaleString(locale())}개 · 실제 원산지에 표시`);

  // 검색 결과 — 기본 바틀(BU.list)과 시음한 바틀(스캔·도감 등록 포함)을 함께, 시음한 것 먼저. 상위 6
  const qt = st.q.trim().toLowerCase();
  const results = qt ? BU.search(qt, 6, hiddenId) : [];

  const goResult = (b: Bottle) => {
    set({ searchOn: false, q: '', sel: b.id, focus: b.id, page: null });
    setTimeout(() => bus.emit('bu-pulse', { id: b.id }), 350);
  };

  const toggleCl = (k: string) =>
    set((s) => {
      let cl: Record<string, true> | null = s.flt.cl ? { ...s.flt.cl } : null;
      if (!cl) cl = { [k]: true };
      else if (cl[k]) {
        delete cl[k];
        if (!Object.keys(cl).length) cl = null;
      } else cl[k] = true;
      return { flt: { ...s.flt, cl } };
    });

  // 바틀 선택 카드
  // resolve = seed + 시음한 데이터셋 바틀 — 새로 등록된 도감 바틀을 클릭해도 카드가 뜨도록
  const sb = st.sel ? BU.resolve(st.sel) : undefined;
  const isData = sb?.src === 'dataset';
  const snippet = (s?: string) => (s ? (s.length > 84 ? s.slice(0, 84).replace(/\s+\S*$/, '') + '…' : s) : '');
  const selMasked = !!(sb && !dark && !isDrunk(sb.id));
  const selCard = sb
    ? selMasked
      ? { ko: '???', en: tr('Unknown bottle — infer from the description', '정체불명 바틀 — 설명으로 추리해 보세요'), sub: sb.subKo, notes: sb.notes.join(' · '), sw: '#201e1d' }
      // 가격/시세 표시 안 함(실제 데이터 아님) — 데이터셋은 CSV 설명 스니펫을 노트 자리에.
      // 영어 표준 — 한국어 설명(일부 소스)은 스니펫으로 쓰지 않음
      : { ko: sb.ko, en: sb.en, sub: sb.subKo, notes: isData ? snippet(sb.desc && (getLang() === 'ko' || !/[가-힣]/.test(sb.desc)) ? sb.desc : '') : sb.notes.join(' · '), sw: pinSw(sb) }
    : null;

  // 선택 카드(스캔 등록 직후 포함)의 내 리뷰 — 상세 화면과 같은 조건: 시음한 바틀 + 로그인(데모 계정 제외)
  const selReview = useMyReview(sb && !selMasked ? sb.id : null, !!sb && !selMasked && !!st.profile && !st.profile.ghost);
  // 상세 화면에서 리뷰를 쓰거나 지우고 돌아오면 카드 상태를 다시 불러온다
  const prevPage = useRef(st.page);
  useEffect(() => {
    if (prevPage.current && !st.page && sb) selReview.reload();
    prevPage.current = st.page;
  }, [st.page]); // eslint-disable-line react-hooks/exhaustive-deps

  const ctry = !dark && st.country ? st.country : null;
  const showFab = !sb && !st.filterOn && !ctry;
  const showHint = !sb && !st.searchOn && !st.filterOn && !ctry;
  const hintText = dark
    ? tr('Drag to rotate · two fingers to pan/zoom · tap a star to select', '드래그해 회전 · 두 손가락으로 이동/확대 · 별을 눌러 선택')
    : st.country
      ? tr('Tap a pin to view · zoom out to return to the map', '핀을 눌러 보기 · 축소하면 지도로 돌아가요')
      : tr('Tap a country to zoom into its collection', '나라를 누르면 그 나라 컬렉션으로 확대돼요');

  return (
    <View style={{ flex: 1 }}>
      {/* 3D — 화면 전체 */}
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
        <UniverseView
          mode={mode}
          focusId={st.focus || st.sel || ''}
          cats={catsCsv}
          hiddenIds={hiddenId || ''}
          onlyIds={onlyIds}
          autoRotate
          visible={st.tab === 'universe' && st.page !== 'detail'}
          showCatLines={showCatLines}
        />
      </View>

      {/* 헤더 — 텍스트는 터치 통과, 칩·아이콘만 auto */}
      <View style={{ position: 'absolute', top: 64, left: 20, right: 20 }} pointerEvents="box-none">
        <View pointerEvents="none">
          <Overline color={mutedC}>Bottle Universe</Overline>
          <T sb style={{ fontSize: 24, letterSpacing: -0.4, marginTop: 4, marginBottom: 3, color: inkC }}>{uniTitle}</T>
          <T style={{ fontSize: 11, color: mutedC }}>{uniSub}</T>
        </View>
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 10, flexWrap: 'wrap' }} pointerEvents="box-none">
          {catKeys.map((c) => (
            <CatChip
              key={c}
              c={c}
              dark={dark}
              on={!!st.cats[c]}
              onPress={() => set((s) => ({ cats: { ...s.cats, [c]: !s.cats[c] } }))}
            />
          ))}
        </View>
        {/* 우상단 아이콘 버튼 묶음 — 필터(우주 전용, 전환 애니메이션) + 선표시(우주 전용) + 검색(고정). 폭 118 = 34+8+34+8+34 */}
        <View style={{ position: 'absolute', top: 0, right: 0, width: 118, height: 34 }} pointerEvents="box-none">
          {/* 필터 — 항상 마운트, filterAnim으로 검색 버튼에서 분리/합체. globe 모드에선 터치 비활성 */}
          <Animated.View
            pointerEvents={dark ? 'auto' : 'none'}
            style={{
              position: 'absolute',
              right: 84,
              top: 0,
              opacity: filterAnim,
              transform: [
                { translateX: filterAnim.interpolate({ inputRange: [0, 1], outputRange: [84, 0] }) },
                { scale: filterAnim.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) },
              ],
            }}
          >
            <UIconBtn
              dark={dark}
              badge={fltActive}
              onPress={() => set((s) => ({ filterOn: !s.filterOn, searchOn: false, sel: null }))}
            >
              {/* 아이콘도 버튼 배경 테마에 맞춤 — 우주=밝게 / 지구본=진한 잉크 */}
              <FilterIcon size={16} color={inkC} />
            </UIconBtn>
          </Animated.View>

          {/* 검색 — 두 모드 공통 고정. 버튼·아이콘 색은 모드에 따라 함께 전환 */}
          <View style={{ position: 'absolute', right: 0, top: 0, flexDirection: 'row', gap: 8 }}>
            {/* 별자리 연결선 토글 — 우주 모드 전용 */}
            {dark && (
              <UIconBtn dark={dark} onPress={() => setShowCatLines((v) => !v)}>
                <T style={{ fontSize: 15, lineHeight: 16, color: showCatLines ? C.accent : C.text }}>✦</T>
              </UIconBtn>
            )}
            <UIconBtn dark={dark} onPress={() => set((s) => ({ searchOn: !s.searchOn, filterOn: false }))}>
              <SearchIcon size={16} color={inkC} />
            </UIconBtn>
          </View>
        </View>
      </View>

      {/* 빈 별자리 안내 — 첫 접속(시음 0)엔 별이 없어 비어 보이므로 */}
      {dark && tastedCount === 0 && (
        <View
          style={{ position: 'absolute', left: 40, right: 40, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}
          pointerEvents="none"
        >
          <T style={{ fontSize: 13, color: ink(72), textAlign: 'center', lineHeight: 20 }}>
            {tr('No bottles tasted yet', '아직 시음한 바틀이 없어요')}
          </T>
          <T style={{ fontSize: 11, color: ink(45), textAlign: 'center', lineHeight: 17, marginTop: 8 }}>
            {tr('Scan a label with the scanner,\nor open a country on the globe to record a tasting —\neach one is carved into this constellation', '스캐너로 라벨을 스캔하거나\n지구본에서 나라를 열어 시음을 기록하세요 —\n하나하나가 이 별자리에 새겨져요')}
          </T>
        </View>
      )}

      {/* 국가 칩 — 지구본 모드에서 국가 선택 시 */}
      {ctry && (
        <Rise
          duration={250}
          style={{
            position: 'absolute',
            top: 172,
            left: 20,
            zIndex: 1,
            backgroundColor: paper(96),
            borderRadius: 2,
            paddingVertical: 8,
            paddingHorizontal: 11,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 9,
            ...shadow.md,
          }}
        >
          <T sb style={{ fontSize: 13 }}>{countryName(ctry.id) || ctry.ko || ctry.name}</T>
          {ctry.total > 0 && (
            <ProgressBar
              pct={Math.round((ctry.drunk / ctry.total) * 100)}
              color={C.green}
              height={5}
              style={{ width: 46, borderRadius: 2 }}
            />
          )}
          <T style={{ fontSize: 10.5, color: ink(55) }}>
            {ctry.total ? ctry.drunk + '/' + ctry.total + tr(' tasted', ' 시음') : tr('Coming soon', '준비 중')}
          </T>
          <XBtn size={14} onPress={() => bus.emit('bu-country-clear')} />
        </Rise>
      )}

      {/* 하단 중앙 힌트 */}
      {showHint && (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 96, alignItems: 'center' }} pointerEvents="none">
          <T style={{ fontSize: 10.5, letterSpacing: 10.5 * 0.05, color: mutedC, textAlign: 'center' }}>{hintText}</T>
        </View>
      )}

      {/* 모드 전환 FAB */}
      {showFab && (
        <Pressable
          onPress={() => set({ uniMode: dark ? 'globe' : 'space' })}
          style={({ pressed }) => [
            {
              position: 'absolute',
              right: 14,
              bottom: 104,
              zIndex: 2,
              width: 46,
              height: 46,
              borderRadius: 23,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 1,
              borderColor: dark ? 'rgba(139,157,255,0.55)' : C.neutral200,
              backgroundColor: dark ? 'rgba(23,27,48,0.9)' : C.bg,
              ...shadow.md,
            },
            pressed && { transform: [{ scale: 0.92 }] },
          ]}
        >
          {dark ? <GlobeFabIcon size={21} color="#f3f2f2" /> : <StarFabIcon size={21} color={C.text} />}
        </Pressable>
      )}

      {/* 필터 시트 */}
      {st.filterOn && (
        <Rise
          duration={250}
          style={{
            position: 'absolute',
            left: 12,
            right: 12,
            bottom: 92,
            zIndex: 2,
            maxHeight: '58%',
            backgroundColor: paper(97),
            borderRadius: 2,
            ...shadow.lg,
          }}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingTop: 14, paddingHorizontal: 16, paddingBottom: 12 }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T sb style={{ fontSize: 14 }}>{tr('Filter', '필터')}</T>
              <T style={{ fontSize: 10.5, color: ink(55), flex: 1 }}>{visCount + ' / ' + tastedCount + tr(' shown', ' 표시')}</T>
              <XBtn onPress={() => set({ filterOn: false })} />
            </View>

            <T style={{ marginTop: 12, fontSize: 9.5, letterSpacing: 9.5 * 0.11, textTransform: 'uppercase', color: ink(55) }}>
              {tr('Flavor family', '향미 계열')}
            </T>
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
              <ClChip label={tr('All', '전체')} on={!flt.cl} onPress={() => set((s) => ({ flt: { ...s.flt, cl: null } }))} />
              {Object.keys(BU.clusters).map((k) => (
                <ClChip key={k} label={BU.clusters[k].ko} on={!!(flt.cl && flt.cl[k])} onPress={() => toggleCl(k)} />
              ))}
            </View>

            <T style={{ marginTop: 14, fontSize: 9.5, letterSpacing: 9.5 * 0.11, textTransform: 'uppercase', color: ink(55) }}>
              {tr('ABV', '도수')}
            </T>
            <View style={{ gap: 2, marginTop: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <T style={{ fontSize: 10.5, color: ink(55), width: 26 }}>{tr('Min', '최소')}</T>
                <Slider
                  style={{ flex: 1, height: 32 }}
                  minimumValue={0}
                  maximumValue={70}
                  step={1}
                  value={flt.abvMin}
                  onValueChange={(v: number) =>
                    set((s) => ({ flt: { ...s.flt, abvMin: Math.min(Math.round(v), s.flt.abvMax) } }))
                  }
                  minimumTrackTintColor={C.accent}
                  maximumTrackTintColor={C.neutral300}
                  thumbTintColor={C.accent}
                />
                <T sb style={{ fontSize: 11.5, width: 36, textAlign: 'right' }}>{flt.abvMin + '%'}</T>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <T style={{ fontSize: 10.5, color: ink(55), width: 26 }}>{tr('Max', '최대')}</T>
                <Slider
                  style={{ flex: 1, height: 32 }}
                  minimumValue={0}
                  maximumValue={70}
                  step={1}
                  value={flt.abvMax}
                  onValueChange={(v: number) =>
                    set((s) => ({ flt: { ...s.flt, abvMax: Math.max(Math.round(v), s.flt.abvMin) } }))
                  }
                  minimumTrackTintColor={C.accent}
                  maximumTrackTintColor={C.neutral300}
                  thumbTintColor={C.accent}
                />
                <T sb style={{ fontSize: 11.5, width: 36, textAlign: 'right' }}>{flt.abvMax + '%'}</T>
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              <Btn
                kind="ghost"
                label={tr('Reset', '초기화')}
                textStyle={{ fontSize: 12 }}
                onPress={() => set({ flt: { cl: null, abvMin: 0, abvMax: 70 } })}
              />
              <Btn
                kind="primary"
                label={tr('Done', '완료')}
                textStyle={{ fontSize: 12 }}
                style={{ marginLeft: 'auto' }}
                onPress={() => set({ filterOn: false })}
              />
            </View>
          </ScrollView>
        </Rise>
      )}

      {/* 바틀 선택 카드 */}
      {sb && selCard && (
        <Rise
          duration={250}
          style={{
            position: 'absolute',
            left: 12,
            right: 12,
            bottom: 92,
            zIndex: 2,
            backgroundColor: paper(96),
            borderRadius: 2,
            paddingVertical: 14,
            paddingHorizontal: 16,
            ...shadow.lg,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: selCard.sw }} />
            <T style={{ fontSize: 10.5, color: ink(55), flex: 1 }}>{selCard.sub}</T>
            <XBtn size={15} onPress={() => set({ sel: null, focus: null, hintOn: false })} />
          </View>
          <T sb style={{ fontSize: 16.5, marginTop: 6 }}>{!!sb && isFavorite(sb.id) && <T style={{ color: C.accent700 }}>★ </T>}{selCard.ko}</T>
          {!!selCard.en && selCard.en !== selCard.ko && <T style={{ fontSize: 11, color: ink(55) }}>{selCard.en}</T>}
          {!!selCard.notes && <T style={{ fontSize: 11.5, marginTop: 7, color: ink(75) }}>{selCard.notes}</T>}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 }}>
            {selMasked ? (
              <Btn
                kind="secondary"
                label={st.hintOn ? tr('Hide hint', '힌트 숨기기') : tr('Show hint', '힌트 보기')}
                textStyle={{ fontSize: 12.5 }}
                style={{ paddingVertical: 7, paddingHorizontal: 16 }}
                onPress={() => set((s) => ({ hintOn: !s.hintOn }))}
              />
            ) : (
              <>
                <Btn
                  kind="primary"
                  label={tr('Details', '자세히')}
                  textStyle={{ fontSize: 12.5 }}
                  style={{ paddingVertical: 7, paddingHorizontal: 16 }}
                  onPress={() => set({ detailId: sb.id, page: 'detail', backTo: null })}
                />
                <SelReviewButton review={selReview} onIntent={(intent) => set({ detailId: sb.id, page: 'detail', backTo: null, reviewIntent: intent })} onSignIn={() => set({ tab: 'acct' })} />
              </>
            )}
          </View>
          {!selMasked && <SelReviewStatus review={selReview} />}

          {/* ??? 라벨 힌트 카드 */}
          {st.hintOn && (
            <Rise
              duration={220}
              style={{
                marginTop: 12,
                borderWidth: 1,
                borderColor: C.neutral200,
                backgroundColor: C.card,
                borderRadius: 2,
                paddingVertical: 12,
                paddingHorizontal: 10,
                alignItems: 'center',
              }}
            >
              <T style={{ fontSize: 8.5, letterSpacing: 8.5 * 0.16, textTransform: 'uppercase', color: ink(55) }}>
                {tr('LABEL HINT', '라벨 힌트')}
              </T>
              <T sb style={{ fontSize: 15, marginTop: 5, lineHeight: 15 * 1.25, textAlign: 'center' }}>{sb.en}</T>
              <View
                style={{ height: 1, backgroundColor: '#201e1d', opacity: 0.35, alignSelf: 'stretch', marginVertical: 8, marginHorizontal: 30 }}
              />
              <T style={{ fontSize: 10, letterSpacing: 10 * 0.08 }}>
                {[(sb.country && countryName(sb.country)) || '', sb.abv + '% vol'].filter(Boolean).join(' · ')}
              </T>
            </Rise>
          )}
        </Rise>
      )}

      {/* 검색 패널 — 상단 드롭 (다른 오버레이 위) */}
      {st.searchOn && (
        <Rise
          duration={220}
          style={{
            position: 'absolute',
            top: 148,
            left: 16,
            right: 16,
            zIndex: 2,
            backgroundColor: paper(97),
            borderRadius: 2,
            paddingVertical: 12,
            paddingHorizontal: 14,
            ...shadow.lg,
          }}
        >
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            <TextInput
              value={st.q}
              onChangeText={(q) => set({ q })}
              placeholder={tr('Search name · notes', '이름 · 노트 검색')}
              placeholderTextColor={C.neutral400}
              autoFocus
              autoCorrect={false}
              underlineColorAndroid="transparent"
              style={{
                flex: 1,
                minWidth: 0,
                fontFamily: font.regular,
                fontSize: 13,
                color: C.text,
                paddingVertical: 8,
                paddingHorizontal: 10,
                borderWidth: 1,
                borderColor: C.neutral300,
                borderRadius: 2,
                backgroundColor: C.card,
              }}
            />
            <XBtn onPress={() => set({ searchOn: false })} />
          </View>
          {results.map((b) => (
            <Pressable
              key={b.id}
              onPress={() => goResult(b)}
              style={({ pressed }) => [
                {
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 9,
                  borderTopWidth: 1,
                  borderTopColor: ink(7),
                  paddingVertical: 9,
                  paddingHorizontal: 2,
                },
                pressed && { opacity: 0.6 },
              ]}
            >
              <View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: pinSw(b) }} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T sb style={{ fontSize: 13 }}>{!dark && !isDrunk(b.id) ? tr('??? — untasted', '??? — 미시음') : b.ko}</T>
                <T style={{ fontSize: 10.5, color: ink(55) }}>{b.subKo}</T>
              </View>
              <T style={{ fontSize: 10, color: ink(55) }}>{tr('Go →', '이동 →')}</T>
            </Pressable>
          ))}
          {!!qt && !results.length && (
            <T style={{ fontSize: 11.5, color: ink(55), paddingTop: 10, paddingBottom: 4, paddingHorizontal: 2 }}>
              {tr('No matching bottles', '맞는 바틀이 없어요')}
            </T>
          )}
        </Rise>
      )}

      {/* 도감 시트 — 지구본에서 국가 선택 시 그 나라 바틀 열람 */}
      {ctry && <DogamSheet country={ctry} />}
    </View>
  );
}
