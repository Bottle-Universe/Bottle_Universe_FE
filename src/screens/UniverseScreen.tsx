import { useAtlasInsets, useScreenWidth } from '../theme/useAtlasInsets';
// 향미 우주 / 원산지 지구본 — 3D(UniverseView) 위 오버레이 UI 전부
// 레퍼런스: dc.html data-screen-label="향미 우주" (62–190행) + renderVals() 우주 관련 값
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleProp,
  StyleSheet,
  TextInput,
  View,
  ViewStyle,
  useWindowDimensions,
} from 'react-native';
import type { LayoutChangeEvent } from 'react-native';
import BirthLight from '../components/BirthLight';
import GuideCard, { HollowDot } from '../components/GuideCard';
import Slider from '@react-native-community/slider';
import { birthDuration, FLIGHT_MS } from '../three/starBirth';
import { skyFilters } from '../three/skyFilters';
import UniverseView from '../three/UniverseView';
import { BU, Bottle, Cat, subtitleOf } from '../data/bottles';
import { abvText } from '../data/abv';
import { originalName } from '../data/names';
import { atlasIndex } from '../data/atlas';
import { isFavorite } from '../collection/favorites';
import { isSyncableId } from '../collection/api';
import { bus } from '../lib/events';
import { isDrunk, isMember, useBU } from '../state/store';
import { openAuthPatch, recordLabel } from '../state/authNav';
import { useGuides } from '../state/useGuides';
import WelcomeSky from '../components/welcome/WelcomeSky';
import { SkyBuddy } from '../components/buddy/SkyBuddy';
import { HINT_STARS } from '../components/buddy/spots';
import { welcomeLayout } from '../components/welcome/layout';
import { isValidNickname } from '../auth/nickname';
import { track } from '../analytics/events';
import { accountId } from '../data/db';
import type { Guide } from '../data/guides';
import { C, GINK, NEON, font, ink, paper, shadow } from '../theme/tokens';
import { BottleName } from '../components/BottleName';
import { Btn, Overline, T } from '../components/ui';
import { FadePresence, Reveal } from '../components/Motion';
import { FilterIcon, GlobeFabIcon, PlayIcon, SearchIcon, StarFabIcon } from '../components/Icons';
import DogamSheet from './DogamSheet';
import { useMyReview } from '../reviews/useMyReview';
import type { MyReviewState } from '../reviews/useMyReview';
import { ReviewError } from '../reviews/api';
import { ratedCount } from '../reviews/axes';
import { getLang, locale, tr } from '../i18n';
import { countryName } from '../data/dogam';
import { PRODUCT_DESCRIPTION_ENABLED } from '../auth/features';
import BuVideo from '../../modules/bu-video';

// ── 로컬 헬퍼 ──────────────────────────────────────────────
const NAME_ROOM = 54; // 고른 별 아래에 이름 두 줄이 들어갈 높이

// 등장 애니메이션 bu-rise — translateY 16→0 + opacity 0→1, 0.22–0.32s ease
function Rise({
  children,
  duration = 250,
  style,
  onLayout,
}: {
  children: React.ReactNode;
  duration?: number;
  style?: StyleProp<ViewStyle>;
  onLayout?: (e: LayoutChangeEvent) => void;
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
      onLayout={onLayout}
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
    <Pressable accessibilityRole="button" accessibilityLabel={tr("Close", "닫기")} onPress={onPress} hitSlop={6} style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center" }}>
      <T style={{ fontSize: size, color: C.text, lineHeight: size + 4 }}>×</T>
    </Pressable>
  );
}

// 카테고리 칩 — C 사케 / M 와인 / Y 맥주 / K 위스키
function CatChip({ c, on, onPress }: { c: Cat; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={BU.cats[c].ko} hitSlop={{ top: 5, bottom: 5 }} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingVertical: 8,
          paddingHorizontal: 10,
          borderRadius: 18,
          backgroundColor: on ? ink(12) : 'transparent',
          opacity: on ? 1 : 0.7,
        },
        pressed && { transform: [{ scale: 0.96 }] },
      ]}
    >
      <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: on ? NEON[c] : 'transparent', borderWidth: on ? 0 : 1, borderColor: C.muted }} />
      <T style={{ fontSize: 12, color: C.text }}>
        {BU.cats[c].ko}
      </T>
    </Pressable>
  );
}

// 34px 원형 아이콘 버튼 (uIconStyle)
function UIconBtn({
  onPress,
  badge,
  selected,
  label,
  children,
}: {
  onPress: () => void;
  badge?: boolean;
  selected?: boolean;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }}
      hitSlop={5}
      style={({ pressed }) => [
        {
          width: 34,
          height: 34,
          borderRadius: 17,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: C.elevated,
        },
        selected && { backgroundColor: C.accent100 },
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
            borderColor: C.bg,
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
      accessibilityRole="checkbox" accessibilityState={{ checked: on }}
      onPress={onPress}
      style={({ pressed }) => [
        {
          paddingVertical: 9,
          paddingHorizontal: 10,
          borderRadius: 14,
          backgroundColor: on ? C.accent100 : 'transparent',
        },
        pressed && { transform: [{ scale: 0.96 }] },
      ]}
    >
      <T style={{ fontSize: 12, color: on ? C.accent800 : C.text }}>{label}</T>
    </Pressable>
  );
}

// 선택 카드(스캔 등록 직후 포함)의 리뷰 버튼 — 작성 전: 작성 창으로 / 작성 후: 상세의 My review 로 / 로그인 전: 계정 탭.
// 리뷰 창은 상세 화면(탭바 위 레이어)의 것을 그대로 쓴다 — 우주 화면은 탭바 아래 레이어라 여기서 띄우면 가려진다.
const selReviewUnavailable = (r: MyReviewState) => r.error instanceof ReviewError && r.error.code === 'product_unavailable';
function SelReviewButton({ review, onIntent, onSignIn }: { review: MyReviewState; onIntent: (i: 'add' | 'view') => void; onSignIn: () => void }) {
  const style = { paddingVertical: 7, paddingHorizontal: 14 };
  if (!review.signedIn) return <Btn kind="ghost" label={tr('Sign in to review', '로그인하고 리뷰 쓰기')} textStyle={{ fontSize: 14 }} onPress={onSignIn} />;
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
  return <T style={{ fontSize: 12, color: C.muted, marginTop: 8 }}>{detail}</T>;
}

// 내 별 카드의 한 줄 — 둘레에 떠오른 길잡이 별(추천)이 무엇인지 알려 준다. 고리 모양은 하늘의 추천 별과 같다.
function GuideNote({ list, color }: { list: Guide[] | null; color: string }) {
  return (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 9 }}>
      <HollowDot color={list && !list.length ? C.neutral600 : color} size={10} />
      <T style={{ fontSize: 13, lineHeight: 18, color: C.muted, flex: 1 }}>
        {!list ? tr('Looking for similar bottles…', '비슷한 술을 찾는 중이에요…')
          : list.length ? tr(`${list.length} similar ${list.length > 1 ? 'bottles' : 'bottle'} nearby. Tap a hollow star.`, `비슷한 술 ${list.length}개가 떴어요. 속 빈 별을 눌러 보세요.`)
            : tr('No suggestions near this star yet.', '가까운 추천이 아직 없어요.')}
      </T>
    </View>
  );
}

// ── 검색 패널 ──────────────────────────────────────────────
// 입력값은 패널 안에서만 관리한다 — 글자마다 앱 전체 상태를 바꾸면 3D 화면까지 다시 그려져 타이핑이 끊긴다.
// 키보드는 패널이 자리 잡은 뒤에 올린다 — 등장 애니메이션과 키보드 애니메이션이 겹치면 버벅여 보인다.
function SearchPanel({ top, dark, pinSw, onClose, onPick }: {
  top: number; dark: boolean; pinSw: (b: Bottle) => string; onClose: () => void; onPick: (b: Bottle) => void;
}) {
  const { st } = useBU();
  const [q, setQ] = useState('');
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true })
      .start(() => input.current?.focus());
  }, [v]);
  const qt = q.trim().toLowerCase();
  const results = useMemo(() => (qt ? BU.search(qt, 8) : []), [qt, st.dataVersion, getLang()]);
  // 빈 검색창에는 최근 시음한 바틀을 바로 고를 수 있게 보여 준다.
  const recent = useMemo(() => BU.tastedList().slice().sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 5)
    .map((r) => BU.resolve(r.id)).filter((b): b is Bottle => !!b), [st.dataVersion]);
  const rows = qt ? results : recent;
  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 4 }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(4,5,12,0.82)', opacity: v }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr('Dismiss search', '검색 닫기')} onPress={onClose} style={{ flex: 1 }} />
      </Animated.View>
      <Animated.View style={{ position: 'absolute', top, left: 16, right: 16, maxHeight: '70%', opacity: v,
        transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] }) }] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9, height: 48, borderRadius: 24, paddingHorizontal: 16, backgroundColor: C.sheet }}>
            <SearchIcon size={17} color={C.muted} />
            <TextInput
              ref={input}
              value={q}
              onChangeText={setQ}
              accessibilityLabel={tr('Search bottles', '바틀 검색')}
              placeholder={tr('Bottle name or tasting note', '바틀 이름이나 향미 노트')}
              placeholderTextColor={C.neutral400}
              returnKeyType="search"
              onSubmitEditing={() => { if (results[0]) onPick(results[0]); }}
              clearButtonMode="while-editing"
              autoCorrect={false}
              underlineColorAndroid="transparent"
              style={{ flex: 1, minWidth: 0, fontFamily: font.regular, fontSize: 16, color: C.text, paddingVertical: 0 }}
            />
          </View>
          <Pressable accessibilityRole="button" onPress={onClose} hitSlop={10}>
            <T sb style={{ fontSize: 15 }}>{tr('Cancel', '취소')}</T>
          </Pressable>
        </View>
        {(rows.length > 0 || !!qt) && (
          <View style={{ marginTop: 10, flexShrink: 1, backgroundColor: C.sheet, borderRadius: 22, overflow: 'hidden' }}>
            {!qt && <Overline color={C.muted} style={{ paddingHorizontal: 18, paddingTop: 14, paddingBottom: 4 }}>{tr('Recently tasted', '최근 시음')}</Overline>}
            <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingVertical: 6 }}
              keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets>
              {rows.map((b, i) => (
                <Pressable
                  key={b.id} accessibilityRole="button" onPress={() => onPick(b)}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 18,
                    borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderTopColor: ink(10), backgroundColor: pressed ? ink(5) : 'transparent' })}
                >
                  <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: pinSw(b), shadowColor: pinSw(b), shadowOpacity: 0.9, shadowRadius: 5, shadowOffset: { width: 0, height: 0 } }} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <BottleName of={!dark && !isDrunk(b.id) ? { n: tr('??? — untasted', '??? — 미시음') } : b.names} numberOfLines={1} style={{ fontSize: 15 }} />
                    {!!b.subKo && <T numberOfLines={1} style={{ fontSize: 12.5, color: C.muted, marginTop: 2 }}>{b.subKo}</T>}
                  </View>
                  <T style={{ fontSize: 18, color: ink(35) }}>›</T>
                </Pressable>
              ))}
              {!!qt && !results.length && (
                <T style={{ fontSize: 13, color: C.muted, paddingVertical: 14, paddingHorizontal: 18 }}>{tr('No matching bottles', '맞는 바틀이 없어요')}</T>
              )}
            </ScrollView>
          </View>
        )}
        {!qt && !rows.length && (
          <T style={{ fontSize: 13, color: C.muted, marginTop: 16, textAlign: 'center' }}>{tr('Try a bottle name or a tasting note.', '바틀 이름이나 향미 노트를 입력해 보세요.')}</T>
        )}
      </Animated.View>
    </View>
  );
}

// ── 메인 화면 ──────────────────────────────────────────────

export default function UniverseScreen() {
  const insets = useAtlasInsets();
  const { st, set, mode, dark, registerTasting, endWelcome } = useBU();
  const birth = st.birth;
  const presenting = !!birth && st.tab === 'universe' && dark && st.sel === birth.id &&
    !st.page && !st.introOn && !st.scanResultOn && !st.emailVerify && !st.searchOn && !st.filterOn;
  const [motion, setMotion] = useState(false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled().then(reduce => { if (live) setMotion(!reduce); });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', reduce => setMotion(!reduce));
    return () => { live = false; sub.remove(); };
  }, []);
  useEffect(() => {
    if (!birth) return;
    const clear = () => set(s => s.birth === birth ? { birth: null } : {});
    if (!presenting) { clear(); return; }
    // Allow the GL engine to finish. Keep a fallback if GL is unavailable.
    const timer = setTimeout(clear, motion ? 3600 : birthDuration(birth.first));
    return () => clearTimeout(timer);
  }, [birth, presenting, motion, set]);

  const [linePreference, setShowCatLines] = useState<boolean | null>(null);

  const pinSw = (b: Bottle) => (dark ? NEON[b.cat] : isDrunk(b.id) ? GINK[b.cat] : C.unkInk);

  // 실제 시음한 전체 바틀(시드+데이터셋) — 별자리에 뜨는 것과 동일한 소스, 필터 카운터·onlyIds 모두 이 기준
  const tastedList = useMemo(() => BU.tastedList(), [st.dataVersion]);

  // 기록이 많으면 복잡한 별자리 연결은 사용자가 켤 때만 계산한다.
  const showCatLines = linePreference ?? tastedList.length <= 100;
  const flt = st.flt;
  const hiddenId: string | null = null; // 실제 스캔 도입으로 고정 데모 타겟 숨김 제거
  const catKeys = Object.keys(BU.cats) as Cat[];
  const { catsCsv, onlyIds, visCount, canConnect, fltActive } = useMemo(
    () => skyFilters(tastedList, st.cats, flt), [tastedList, st.cats, flt],
  );
  const openGuide = () => {
    track('reco', { kind: 'list_open', first: st.newcomer || undefined });
    set({ page: 'bottleguide', withGuide: motion, newcomer: false }); // 동작 줄이기에서는 길잡이가 뛰어가지 않고 리스트에 바로 앉아 있다
  };
  const resetFilters = () => set({
    cats: { sake: true, whisky: true, wine: true, beer: true },
    flt: { cl: null, abvMin: 0, abvMax: 70 },
  });
  const inkC = C.text;
  const mutedC = C.muted;

  // 가입할 때 정한 이름의 우주. 닉네임이 없는 계정(이메일로만 아는 계정)과 게스트는 그냥 '나의 우주'
  const owner = st.profile && !st.profile.ghost && isValidNickname(st.profile.name) ? st.profile.name : null;
  const uniTitle = !dark ? tr('Origin Globe', '원산지 지구본') : owner ? tr(`${owner}’s Universe`, `${owner}의 우주`) : tr('My Universe', '나의 우주');
  // 별자리 = 시음한 바틀 수, 지구본 = 도감 전체 데이터셋 수 (st.dataVersion으로 재계산)
  const tastedCount = tastedList.length;
  const countries = useMemo(() => new Set(tastedList.map(r => r.iso).filter(Boolean)).size, [tastedList]);
  const uniSub = dark
    ? visCount !== tastedCount
      ? tr(`Showing ${visCount} of ${tastedCount} stars`, `별 ${tastedCount}개 중 ${visCount}개 표시`)
      : tr(`Stars ${tastedCount} · Countries ${countries}`, `별 ${tastedCount}개 · ${countries}개국`)
    : tr(`${atlasIndex().total.toLocaleString('en-US')} bottles by origin`, `바틀 ${atlasIndex().total.toLocaleString(locale())}개 · 원산지별 분포`);

  // 검색 결과 — 기본 바틀(BU.list)과 시음한 바틀(스캔·도감 등록 포함)을 함께, 시음한 것 먼저. 상위 6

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
      ? {
          ko: '???',
          en: PRODUCT_DESCRIPTION_ENABLED
            ? tr('Unknown bottle — infer from the description', '정체불명 바틀 — 설명으로 추리해 보세요')
            : tr('Untasted bottle — check hints or taste to unlock', '미시음 바틀 — 힌트를 보거나 시음해 잠금을 해제해 보세요'),
          sub: sb.subKo,
          notes: sb.notes.join(' · '),
          sw: C.unkInk,
        }
      // 가격/시세 표시 안 함(실제 데이터 아님) — 데이터셋 설명 스니펫은 PRODUCT_DESCRIPTION_ENABLED 일 때만 표시.
      : {
          ko: sb.ko,
          en: [originalName(sb.names), subtitleOf(sb)].filter(Boolean).join(' · '), // 라벨의 원래 이름 · 세부 종류
          sub: sb.subKo,
          notes: isData
            ? (PRODUCT_DESCRIPTION_ENABLED ? snippet(sb.desc && (getLang() === 'ko' || !/[가-힣]/.test(sb.desc)) ? sb.desc : '') : '')
            : sb.notes.join(' · '),
          sw: pinSw(sb),
        }
    : null;

  // 선택 카드(스캔 등록 직후 포함)의 내 리뷰 — 상세 화면과 같은 조건: 시음한 서버 상품 + 로그인(로컬 전용 user:* 제외)
  const selSyncable = !!(sb && isSyncableId(sb.id));
  const selReview = useMyReview(sb && selSyncable && !selMasked ? sb.id : null, !!sb && selSyncable && !selMasked && !!st.profile && !st.profile.ghost);
  // 상세 화면에서 리뷰를 쓰거나 지우고 돌아오면 카드 상태를 다시 불러온다
  const prevPage = useRef(st.page);
  useEffect(() => {
    if (prevPage.current && !st.page && sb && selSyncable) selReview.reload();
    prevPage.current = st.page;
  }, [st.page]); // eslint-disable-line react-hooks/exhaustive-deps

  // 길잡이 별 — 내 별을 고르면 그 둘레에 비슷한 술을 띄운다
  const front = st.tab === 'universe' && !st.page && !st.introOn && !st.scanResultOn && !st.emailVerify && !st.socialNicknamePrompt && st.welcome !== 'sea';
  // 온보딩 끝에 바다가 물러나며 이 하늘이 드러난다. 다 드러난 뒤에 안내와 추천을 띄운다.
  // 맛을 고르고 들어올 때는 하늘에 세 별이 모이기를 기다렸다가, 길잡이가 태어나면서 제목과 버튼이 함께 나타난다.
  const guided = st.welcome === 'sky', gathering = st.welcome === 'gather' && !st.page;
  const [skyReady, setSkyReady] = useState(false);
  useEffect(() => {
    if (!guided) { setSkyReady(false); return; }
    const timer = setTimeout(() => setSkyReady(true), motion ? 1900 : 500);
    return () => clearTimeout(timer);
  }, [guided]); // eslint-disable-line react-hooks/exhaustive-deps
  const calm = dark && !presenting && !st.searchOn && !st.filterOn && (!guided || skyReady);
  const mySky = calm && sb && isDrunk(sb.id) ? sb : null;
  const guides = useGuides(mySky, accountId(st.profile), st.dataVersion, front);

  const ctry = !dark && st.country ? st.country : null;
  const showHint = !sb && !guides.picked && !st.searchOn && !st.filterOn && !ctry && !presenting && !guided && !gathering;
  const firstStar = guided ? tastedList[0]?.id ?? null : null;
  const enter = (keep: boolean) => { track('onboarding', { step: 'done' }); if (keep) set({ welcome: null }); else endWelcome(); };
  // 안내 중에 속 빈 별을 바로 눌러 보면 안내를 마치고 그 술의 카드를 보여 준다
  useEffect(() => { if (guided && guides.picked) enter(true); }, [guided, guides.picked]); // eslint-disable-line react-hooks/exhaustive-deps
  // 국가를 고르거나 검색 중이면 헤더를 걷어 내 한 가지에 집중하게 한다(국가 이름·진행률은 시트가 보여 준다).
  const headerFade = useRef(new Animated.Value(ctry ? 0 : 1)).current, arrived = useRef(true);
  useEffect(() => {
    const away = guided || gathering;
    Animated.timing(headerFade, { toValue: ctry || st.searchOn || away ? 0 : 1, duration: away ? 0 : arrived.current ? 200 : 900, useNativeDriver: true }).start();
    arrived.current = !gathering;
  }, [!!ctry, st.searchOn, guided, gathering]); // eslint-disable-line react-hooks/exhaustive-deps
  // 두 장면이 완전히 가려진 순간에만 GL 모드를 바꾼다. 재탭하면 진행 중인 전환을 되돌린다.
  const veil = useRef(new Animated.Value(0)).current;
  const slide = useRef(new Animated.Value(dark ? 0 : 1)).current;
  const switching = useRef(false);
  const canSwitch = st.tab === 'universe' && !st.page && !st.introOn && showHint;
  useLayoutEffect(() => {
    slide.setValue(dark ? 0 : 1);
    if (switching.current && canSwitch && motion) {
      Animated.timing(veil, {
        toValue: 0, duration: 270, easing: Easing.bezier(0.32, 0.1, 0.26, 1), useNativeDriver: true,
      }).start();
    } else veil.setValue(0);
    switching.current = false;
    return () => { veil.stopAnimation(); slide.stopAnimation(); };
  }, [dark, canSwitch, motion, veil, slide]);

  const switchMode = (target: 'space' | 'globe') => {
    if (!motion) { set({ uniMode: target }); return; }
    if (target === mode && !switching.current) return;
    if (target !== mode && switching.current) return;
    switching.current = target !== mode;
    Animated.timing(slide, {
      toValue: target === 'space' ? 0 : 1, duration: 120, easing: Easing.inOut(Easing.quad), useNativeDriver: true,
    }).start();
    Animated.timing(veil, {
      toValue: target === mode ? 0 : 1, duration: 120,
      easing: Easing.inOut(Easing.quad), useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished && switching.current) set({ uniMode: target });
    });
  };

  // 작은 화면에서는 카드가 화면 가운데의 별 이름을 덮는다 — 덮는 만큼 하늘을 올린다
  const viewW = useScreenWidth(), { height: viewH } = useWindowDimensions();
  const [cardH, setCardH] = useState(0);
  const cardOn = !presenting && !guided && !!(guides.picked || sb);
  const lift = dark && cardOn && cardH ? Math.max(0, Math.round(viewH / 2 + NAME_ROOM - (viewH - insets.bottom - 78 - cardH))) : 0;
  const WL = useMemo(() => welcomeLayout(viewW, viewH, insets.headerTop, insets.bottom), [viewW, viewH, insets.headerTop, insets.bottom]);
  const onCard = (e: LayoutChangeEvent) => setCardH(e.nativeEvent.layout.height);
  const cardStyle: ViewStyle = {
    position: 'absolute', left: 12, right: 12, bottom: insets.bottom + 78, zIndex: 2,
    backgroundColor: C.sheet, borderRadius: 14, paddingVertical: 14, paddingHorizontal: 16, ...shadow.lg,
  };
  const filteredOut = dark && tastedCount > 0 && visCount === 0;
  const canRecap = !!BuVideo && dark && tastedCount > 0 && !filteredOut;
  const hintText = !dark && catsCsv === 'none'
    ? tr('Select a category above to show pins', '위에서 주종을 선택하면 핀이 표시돼요')
    : dark
    ? tastedCount === 1 && isMember(st.profile) ? tr('Next time, just scan the label', '다음 잔은 라벨만 찍으면 돼요')
    : tr('Drag to rotate · Tap a star for details', '드래그해 회전하고 별을 눌러 살펴보세요')
    : tr('Tap a country to explore its bottles', '나라를 눌러 그곳의 바틀을 살펴보세요');

  return (
    <View style={{ flex: 1, overflow: 'hidden', backgroundColor: C.night }}>
      {/* 별을 향해 다가가고, 지구본에서 멀어지는 방향을 전환 전후에 유지한다. */}
      <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
        opacity: Animated.subtract(1, veil),
        transform: [{ scale: veil.interpolate({ inputRange: [0, 1], outputRange: [1, dark ? 1.12 : 0.9] }) }],
      }}>
        <UniverseView
          onBirthEnd={() => set(s => s.birth === birth ? { birth: null } : {})}
          birth={presenting && motion ? birth : null}
          mode={mode}
          focusId={st.focus || st.sel || ''}
          cats={catsCsv}
          hiddenIds={hiddenId || ''}
          onlyIds={dark ? onlyIds : ''}
          motion={motion}
          autoRotate={motion && !presenting}
          visible={front}
          showCatLines={showCatLines}
          guides={guides.request}
          lift={lift}
        />
      </Animated.View>

      {/* 헤더 — 텍스트는 터치 통과, 칩·아이콘만 auto */}
      <Animated.View style={{ position: 'absolute', top: insets.headerTop, left: 20, right: 20, opacity: presenting ? 0.15 : headerFade }} pointerEvents={presenting || ctry || st.searchOn || guided || gathering ? 'none' : 'box-none'}>
        <View pointerEvents="none">
          <Overline color={mutedC}>Bottle Universe</Overline>
          <T sb numberOfLines={1} adjustsFontSizeToFit style={{ marginRight: insets.headerRight + (dark && tastedCount ? (canConnect ? 130 : 86) : 44), fontSize: 28, letterSpacing: -0.6, marginTop: 4, marginBottom: 3, color: inkC }}>{uniTitle}</T>
          {(!dark || tastedCount > 0) && <T style={{ fontSize: 14, color: mutedC }}>{uniSub}</T>}
        </View>
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 10, flexWrap: 'wrap' }} pointerEvents="box-none">
          {(!dark || tastedCount > 0) && catKeys.map((c) => (
            <CatChip
              key={c}
              c={c}
              on={!!st.cats[c]}
              onPress={() => set((s) => ({ cats: { ...s.cats, [c]: !s.cats[c] }, sel: null, focus: null }))}
            />
          ))}
        </View>
        <View style={{ position: 'absolute', right: insets.headerRight, top: 12, flexDirection: 'row', gap: 10 }}>
          {dark && tastedCount > 0 && (
            <UIconBtn label={tr('Filters', '필터')} badge={fltActive} selected={st.filterOn}
              onPress={() => set(s => ({ filterOn: !s.filterOn, searchOn: false, sel: null }))}>
              <FilterIcon size={18} color={inkC} />
            </UIconBtn>
          )}
          {dark && canConnect && (
            <UIconBtn label={tr('Connections', '연결선')} selected={showCatLines} onPress={() => setShowCatLines(!showCatLines)}>
              <T style={{ fontSize: 17, color: showCatLines ? C.gold : C.text }}>✦</T>
            </UIconBtn>
          )}
          <UIconBtn label={tr('Search', '검색')} onPress={() => set({ searchOn: true, filterOn: false })}>
            <SearchIcon size={18} color={inkC} />
          </UIconBtn>
        </View>
      </Animated.View>

      {filteredOut && showHint && (
        <View style={{ position: 'absolute', top: '41%', left: 20, right: 20, alignItems: 'center', gap: 12 }}>
          <T sb accessibilityLiveRegion="polite" style={{ fontSize: 18 }}>{tr('No stars match these filters', '조건에 맞는 별이 없어요')}</T>
          <Btn kind="secondary" label={tr('Show all stars', '모든 별 보기')} onPress={resetFilters} />
        </View>
      )}

      {/* 바틀 길잡이 — 누르면 추천 리스트. 아직 별이 없는 하늘에서는 한가운데에 길잡이만 둔다 */}
      <Animated.View pointerEvents="box-none" style={[StyleSheet.absoluteFill, { opacity: Animated.subtract(1, veil) }]}>
        <SkyBuddy show={dark && showHint && front} sky={dark} empty={tastedCount === 0} onOpen={openGuide} />
      </Animated.View>

      {showHint && (
        <Animated.View pointerEvents="box-none" style={{ position: 'absolute', bottom: insets.bottom + 82, alignSelf: 'center', alignItems: 'center', gap: 12, opacity: headerFade }}>
          {!filteredOut && (!dark || tastedCount > 0) && !(canRecap && tastedCount >= HINT_STARS) && (
            <Animated.View pointerEvents="none" style={{ opacity: Animated.subtract(1, veil), backgroundColor: paper(40), paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 }}>
              <T style={{ fontSize: 13, color: C.muted, textAlign: 'center' }}>{hintText}</T>
            </Animated.View>
          )}
          {canRecap && (
            <Animated.View style={{ opacity: Animated.subtract(1, veil) }}>
              <Pressable onPress={() => set({ page: 'recap' })} hitSlop={6} accessibilityRole="button"
                style={({ pressed }) => ({ minHeight: 36, paddingLeft: 13, paddingRight: 16, borderRadius: 18, flexDirection: 'row', alignItems: 'center', gap: 7,
                  backgroundColor: paper(68), borderWidth: 1, borderColor: C.neutral300, transform: [{ scale: pressed ? 0.97 : 1 }] })}>
                <PlayIcon size={13} color={C.gold} />
                <T sb style={{ fontSize: 13 }}>{tr('Share as a video', '영상으로 공유')}</T>
              </Pressable>
            </Animated.View>
          )}
          <View style={{ flexDirection: 'row', padding: 4, backgroundColor: C.elevated, borderRadius: 28 }}>
            <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 4, top: 4, bottom: 4, width: 112,
              borderRadius: 23, backgroundColor: C.accent, transform: [{ translateX: Animated.multiply(slide, 112) }],
            }} />
            {(['space', 'globe'] as const).map(target => {
              const selected = mode === target;
              const label = target === 'space' ? tr('Stars', '별자리') : tr('Globe', '지구본');
              const Icon = target === 'space' ? StarFabIcon : GlobeFabIcon;
              const color = selected ? C.night : C.muted;
              return (
                <Pressable key={target} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }}
                  onPress={() => switchMode(target)}
                  style={({ pressed }) => ({ width: 112, minHeight: 44, paddingHorizontal: 6, borderRadius: 23, flexDirection: 'row',
                    alignItems: 'center', justifyContent: 'center', gap: 6, opacity: pressed ? 0.75 : 1 })}>
                  <Icon size={21} color={color} />
                  <T sb style={{ color, fontSize: 14 }}>{label}</T>
                </Pressable>
              );
            })}
          </View>
        </Animated.View>
      )}

      {/* 필터 시트 */}
      {st.filterOn && (
        <Rise
          duration={250}
          style={{
            position: 'absolute',
            left: 12,
            right: 12,
            bottom: insets.bottom + 78,
            zIndex: 2,
            maxHeight: '65%',
            backgroundColor: paper(97),
            borderRadius: 14,
            ...shadow.lg,
          }}
        >
          <View style={{ paddingHorizontal: 16, paddingTop: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <T sb style={{ fontSize: 14 }}>{tr('Filter', '필터')}</T>
              <T style={{ fontSize: 12, color: C.muted, flex: 1 }}>{visCount + ' / ' + tastedCount + tr(' shown', ' 표시')}</T>
              <XBtn onPress={() => set({ filterOn: false })} />
            </View>

          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 12 }}>
            <T sb style={{ marginTop: 10, fontSize: 13, color: C.muted }}>
              {tr('Flavor family', '향미 계열')}
            </T>
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
              <ClChip label={tr('All', '전체')} on={!flt.cl} onPress={() => set((s) => ({ flt: { ...s.flt, cl: null } }))} />
              {Object.keys(BU.clusters).map((k) => (
                <ClChip key={k} label={BU.clusters[k].ko} on={!!(flt.cl && flt.cl[k])} onPress={() => toggleCl(k)} />
              ))}
            </View>

            <T sb style={{ marginTop: 14, fontSize: 13, color: C.muted }}>
              {tr('ABV', '도수')}
            </T>
            <View style={{ gap: 2, marginTop: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <T style={{ fontSize: 12, color: C.muted, width: 26 }}>{tr('Min', '최소')}</T>
                <Slider
                  style={{ flex: 1, height: 32 }}
                  minimumValue={0}
                  maximumValue={70}
                  step={1}
                  accessibilityLabel={tr('Minimum ABV', '최소 도수')}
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
                <T style={{ fontSize: 12, color: C.muted, width: 26 }}>{tr('Max', '최대')}</T>
                <Slider
                  style={{ flex: 1, height: 32 }}
                  minimumValue={0}
                  maximumValue={70}
                  step={1}
                  accessibilityLabel={tr('Maximum ABV', '최대 도수')}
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

          </ScrollView>
          <View style={{ flexDirection: 'row', gap: 12, paddingVertical: 10, paddingHorizontal: 16, borderTopWidth: 1, borderColor: C.neutral200 }}>
              <Btn
                kind="ghost"
                label={tr('Reset', '초기화')}
                textStyle={{ fontSize: 14 }}
                onPress={resetFilters}
              />
              <Btn
                kind="primary"
                label={tr(`Show ${visCount} stars`, `별 ${visCount}개 보기`)}
                textStyle={{ fontSize: 14 }}
                style={{ flex: 1 }}
                onPress={() => set({ filterOn: false })}
              />
          </View>
        </Rise>
      )}

      {/* 바틀 선택 카드 */}
      {presenting && motion && !birth.guide && <BirthLight key={birth.id} duration={birthDuration(birth.first)} />}
      {presenting && sb && (
        <View pointerEvents="none" accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 24, right: 24, bottom: 126 }}>
          {/* 추천에서 기록했으면 빛이 날아가 별에 닿을 즈음에 */}
          <Reveal key={birth.id} dy={8} delay={birth.guide ? FLIGHT_MS * 0.45 : 0} style={{ alignItems: 'center', gap: 8 }}>
            <T sb style={{ color: C.gold, fontSize: 16 }}>✦  {birth.first ? tr('Your first star', '첫 번째 별이 탄생했어요') : tr('A new star', '새로운 별이 탄생했어요')}</T>
            <T sb numberOfLines={2} style={{ fontSize: 24, textAlign: 'center' }}>{sb.ko}</T>
          </Reveal>
        </View>
      )}
      {guides.picked && !guided && (
        <Rise key={guides.picked.id} duration={250} style={cardStyle} onLayout={onCard}>
          <GuideCard guide={guides.picked} front={front} close={<XBtn size={15} onPress={() => guides.pick(null)} />} />
        </Rise>
      )}
      {!presenting && !guides.picked && sb && selCard && !guided && (
        <Rise duration={250} style={cardStyle} onLayout={onCard}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: selCard.sw }} />
            <T style={{ fontSize: 12, color: C.muted, flex: 1 }}>{selCard.sub}</T>
            <XBtn size={15} onPress={() => set({ sel: null, focus: null, hintOn: false })} />
          </View>
          <T sb style={{ fontSize: 21, marginTop: 6 }}>{!!sb && isFavorite(sb.id) && <T style={{ color: C.accent700 }}>★ </T>}{selCard.ko}</T>
          {!!selCard.en && <T style={{ fontSize: 11, color: ink(55) }}>{selCard.en}</T>}
          {!!selCard.notes && <T style={{ fontSize: 14, marginTop: 7, color: ink(75) }}>{selCard.notes}</T>}
          {mySky && <GuideNote list={guides.list} color={NEON[mySky.cat]} />}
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
                {!isDrunk(sb.id) ? (
                  <Btn label={recordLabel(isMember(st.profile), tr('Log tasting', '시음 기록하기'))} onPress={() => {
                    registerTasting({ id: sb.id, ...sb.names, iso: sb.country, cl: sb.cl, cat: sb.cat, abv: sb.abv, fpos: sb.fpos });
                  }} />
                ) : selSyncable ? (
                  <SelReviewButton review={selReview} onIntent={(intent) => set({ detailId: sb.id, page: 'detail', backTo: null, reviewIntent: intent })} onSignIn={() => set(openAuthPatch)} />
                ) : null}
              </>
            )}
          </View>
          {!selMasked && (selSyncable ? (
            <SelReviewStatus review={selReview} />
          ) : (
            <T style={{ fontSize: 11.5, lineHeight: 16.5, color: C.muted, marginTop: 8 }}>
              {tr(
                'Saved on this device only. Account sync and reviews aren’t available for this bottle.',
                '이 바틀은 이 기기에만 저장돼요. 계정 동기화와 리뷰는 지원하지 않아요.',
              )}
            </T>
          ))}

          {/* ??? 라벨 힌트 카드 */}
          {st.hintOn && (
            <Rise
              duration={220}
              style={{
                marginTop: 12,
                backgroundColor: C.card,
                borderRadius: 14,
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
                style={{ height: 1, backgroundColor: C.unkInk, opacity: 0.35, alignSelf: 'stretch', marginVertical: 8, marginHorizontal: 30 }}
              />
              <T style={{ fontSize: 10, letterSpacing: 10 * 0.08 }}>
                {[(sb.country && countryName(sb.country)) || '', abvText(sb) && abvText(sb) + ' vol'].filter(Boolean).join(' · ')}
              </T>
            </Rise>
          )}
        </Rise>
      )}

      {/* 가입 직후 온보딩의 마지막 장면 */}
      <FadePresence show={guided} through duration={380} style={StyleSheet.absoluteFill}>
        <WelcomeSky show={guided} ready={skyReady} layout={WL} opened={!!mySky} list={guides.list}
          onOpen={() => { if (firstStar) set({ sel: firstStar, focus: firstStar }); }} onDone={() => enter(false)} />
      </FadePresence>

      {/* 검색 패널 — 다른 오버레이 위 */}
      {st.searchOn && (
        <SearchPanel top={insets.headerTop} dark={dark} pinSw={pinSw}
          onClose={() => set({ searchOn: false, q: '' })} onPick={goResult} />
      )}

      {/* 도감 시트 — 지구본에서 국가 선택 시 그 나라 바틀 열람 */}
      {ctry && <DogamSheet country={ctry} />}
    </View>
  );
}
