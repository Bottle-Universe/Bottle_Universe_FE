import { Cosmos } from '../components/Cosmos';
// 바틀 상세 — 풀스크린 push (z 최상) · dc.html data-screen-label="바틀 상세" 439–521행 사양
import React, { useEffect, useRef, useState } from 'react';
import { Animated, BackHandler, Easing, Pressable, ScrollView, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { BU } from '../data/bottles';
import { countryName, regionName } from '../data/dogam';
import { getLang, locale, tr } from '../i18n';
import { useBU, isDrunk } from '../state/store';
import { openAuthPatch } from '../state/authNav';
import { C, ink, radius } from '../theme/tokens';
import { T, Tag, Btn, CloseBar, FormNotice } from '../components/ui';
import BottleDisplay from '../components/BottleDisplay';
import ReviewSheet from './ReviewSheet';
import ProductReviews from './ProductReviews';
import { FlavorSection, ProductInfo, SimilarBottles } from './DetailServerSections';
import { useRemote } from '../lib/useRemote';
import { getFlavor, getProduct, getRecommendations } from '../catalog/api';
import type { ProductRef } from '../catalog/api';
import { useMyReview } from '../reviews/useMyReview';
import { Review, ReviewError, reviewApi, reviewErrorMessage } from '../reviews/api';
import { AXIS_INFO, ratedCount } from '../reviews/axes';
import type { FlavorAxis } from '../reviews/axes';
import type { ReviewType } from '../reviews/api';
import { splitAxes } from '../reviews/focus';
import type { Cat } from '../data/bottles';
import { shadow } from '../theme/tokens';
import { useCollectionState } from '../collection/useCollectionState';
import { collectionErrorMessage, isSyncableId } from '../collection/api';
import { AiConsentModal } from '../components/AiConsentModal';
import { PRODUCT_DESCRIPTION_ENABLED, PUBLIC_REVIEWS_ENABLED } from '../auth/features';
import { setAiConsent, useAiConsent } from '../legal/aiConsent';

export default function DetailScreen() {
  const { st, set, registerTasting, unmarkTasted, openProduct } = useBU();
  // seed → 시음한 데이터셋 레코드 → (미시음이면) 도감 시트에서 넘어온 바틀 순으로 해석
  const d = BU.resolve(st.detailId)
    || (st.detailBottle && st.detailBottle.id === st.detailId
      ? BU.dogamToBottle(st.detailBottle, st.detailBottle.iso)
      : undefined);
  // 미시음 도감 바틀 → 이름·소개 마스킹(리스트의 ??? 잠금 규칙과 일관)
  const masked = !!d && d.src === 'dataset' && !isDrunk(st.detailId);

  // 등장 bu-rise — translateY 16→0 + opacity 0→1, .3s cubic-bezier(.2,.7,.2,1)
  const rise = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(rise, {
      toValue: 1,
      duration: 300,
      easing: Easing.bezier(0.2, 0.7, 0.2, 1),
      useNativeDriver: true,
    }).start();
  }, [rise]);

  // 이웃 탭으로 화면 교체 시 스크롤 상단 복귀
  const scrollRef = useRef<ScrollViewInstance>(null);
  const prevId = useRef(st.detailId);
  useEffect(() => {
    if (prevId.current !== st.detailId) {
      prevId.current = st.detailId;
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [st.detailId]);

  // 내 리뷰 — 시음(마스킹 해제)한 서버 상품에서만. 로컬 전용(user:*) 바틀은 요청을 보내지 않고 중립 안내만 표시한다.
  const [reviewOn, setReviewOn] = useState(false);
  // 시트를 어떻게 열지 — 상세 카드의 향미 버블(그 향미를 펼친 채) 또는 '글로 쓰기 ›'(글 탭)
  const [reviewInit, setReviewInit] = useState<{ step?: ReviewType; axis?: FlavorAxis }>({});
  const openReview = (init: { step?: ReviewType; axis?: FlavorAxis } = {}) => { setReviewInit(init); setReviewOn(true); };
  const syncable = !!d && isSyncableId(d.id);
  const my = useMyReview(d && syncable ? d.id : null, !!d && syncable && !masked && !!st.profile && !st.profile.ghost);
  useEffect(() => { setReviewOn(false); }, [st.detailId]);

  // 다른 화면(스캔 후 선택 카드)에서 "리뷰로 바로" 요청 — 내 리뷰를 불러온 뒤 처리하고 비운다.
  // 'add' 는 기존 리뷰가 있으면 수정 모드로 열리도록 로딩이 끝난 다음에 연다. 로그인 전이면 My review 위치만 보여 준다.
  const reviewY = useRef(0);
  useEffect(() => {
    if (!st.reviewIntent || !d || masked || my.loading) return;
    const intent = st.reviewIntent;
    set({ reviewIntent: null });
    if (!syncable) return;
    if (intent === 'add' && my.signedIn && !my.error) { openReview(); return; }
    setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, reviewY.current - 24), animated: true }), 350);
  }, [st.reviewIntent, d, masked, syncable, my.loading, my.signedIn, my.error, set]);

  // 내 보관함 상태(관심) — 로그인 계정 + 서버 상품일 때만. 시음 취소 확인 단계.
  const signedIn = !!st.profile && !st.profile.ghost;
  const col = useCollectionState(d && syncable ? d.id : null, !!d && syncable && signedIn);
  const [confirmRm, setConfirmRm] = useState(false);
  // ⋯ 메뉴 — 자주 쓰지 않는 동작(시음 기록에서 지우기)을 화면 끝 대신 여기에 둔다
  const [menuOn, setMenuOn] = useState(false);
  const closeMenu = () => { setMenuOn(false); setConfirmRm(false); };
  useEffect(() => { closeMenu(); }, [st.detailId]);
  // Android 뒤로가기 — 메뉴가 열려 있으면 메뉴만 닫는다(앱 전체 처리보다 나중에 등록돼 먼저 받는다)
  useEffect(() => {
    if (!menuOn) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { closeMenu(); return true; });
    return () => sub.remove();
  }, [menuOn]);

  // 서버 상품 정보·향미 평균·비슷한 바틀 — 로그인 없이 된다. 미시음(이름 가림)·직접 추가(user:) 바틀은 부르지 않는다.
  const serverId = d && !masked && isSyncableId(d.id) ? d.id : null;
  const prod = useRemote(serverId && `p:${serverId}`, () => getProduct(serverId as string));
  const flavor = useRemote(serverId && `f:${serverId}`, () => getFlavor(serverId as string));
  const recs = useRemote(serverId && `r:${serverId}`, () => getRecommendations(serverId as string, 5));
  const openRef = (p: ProductRef) => openProduct({
    id: p.id, name: p.name, brand: p.brand, category: p.category, country: p.country, region: p.region,
    abv: p.abv, image_url: p.imageUrl, is_active: true,
  });

  // 닫기 — 목록 화면(스캔 기록·내 리뷰·추천·리포트)에서 열었으면 그 화면으로, 아니면 탭 화면으로
  const close = () => set((s) => ({ page: s.backTo ?? null, backTo: null }));

  if (!d) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <Cosmos />
        <CloseBar onPress={close} />
      </View>
    );
  }

  const hero = d.hero;
  // 육각 레이더 값 — 데이터셋 바틀은 d.radar(정량 데이터셋), 시드는 hero.radar. 미시음은 숨김.
  const radar = masked ? null : (d.radar && d.radar.length === 6 ? d.radar : hero?.radar || null);
  // 향미 이웃 — 시드 바틀만 관계 계산(데이터셋 바틀은 이웃 없음)
  const neighbors = BU.near(d.id, 3).flatMap(({ id, cross }) => {
    const b = BU.get(id);
    return b ? [{ id, cross, name: b.ko, sub: b.subKo, cat: b.cat }] : [];
  });
  // 소개 — 시드 본문 또는 데이터셋 설명(PRODUCT_DESCRIPTION_ENABLED 가 켜진 빌드에서만). 영어 화면에서는 한국어 원문을 숨긴다
  const desc = PRODUCT_DESCRIPTION_ENABLED && !masked && d.desc && (getLang() === 'ko' || !/[가-힣]/.test(d.desc)) ? d.desc : '';
  const drunk = isDrunk(d.id);
  const tastedAt = drunk ? BU.getTasted(d.id)?.at : undefined;
  // 시음 취소 → 로컬·서버에서 빼고 상세를 닫는다(미시음 데이터셋 바틀은 상세가 다시 잠기므로)
  const removeTasted = () => { unmarkTasted(d.id); closeMenu(); close(); };
  // 지구본 — 원산지 국가 도감시트가 하단에 뜨므로 선택 카드(sel)를 비워 겹침 방지.
  // 바틀 강조는 focus(지도 마커) + 도감시트 내 '시음' 표기로 충분.
  const openGlobe = () => set({ page: null, tab: 'universe', uniMode: 'globe', focus: st.detailId, sel: null });
  const tastedNote = !masked && drunk
    ? (tastedAt
      ? (() => { const day = new Date(tastedAt).toLocaleDateString(locale(), { year: 'numeric', month: 'short', day: 'numeric' }); return tr(`✦ Tasted ${day}`, `✦ ${day} 시음`); })()
      : tr('✦ Tasted', '✦ 시음함'))
    : undefined;
  const photoUri = prod.data?.id === d.id ? prod.data.imageUrl : null;
  // 서버 상품 정보를 아직 받는 중 — 사진이 올 수 있으니 큰 틀을 유지한다
  const photoPending = !!serverId && prod.data?.id !== d.id && prod.error == null;

  return (
    <Animated.View
      style={{
        flex: 1,
        backgroundColor: C.bg,
        opacity: rise,
        transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
      }}
    >
      <Cosmos />
      {/* 관심 저장(별)과 ⋯ 메뉴 — 리뷰보다 덜 중요해서 위 막대 오른쪽에 작게 둔다 */}
      <CloseBar
        onPress={close}
        right={(col.available && col.state) || drunk ? (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            {col.available && col.state && (
              <Pressable
                onPress={col.busy ? undefined : col.toggleFavorite}
                hitSlop={8}
                style={({ pressed }) => ({ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', opacity: col.busy ? 0.45 : pressed ? 0.6 : 1 })}
                accessibilityRole="button"
                accessibilityLabel={col.state.isFavorite ? tr('Saved — tap to remove', '저장됨 — 누르면 해제') : tr('Save', '저장')}
                accessibilityState={{ selected: col.state.isFavorite, disabled: col.busy }}
              >
                <T style={{ fontSize: 24, lineHeight: 28, color: col.state.isFavorite ? C.gold : C.text }}>{col.state.isFavorite ? '★' : '☆'}</T>
              </Pressable>
            )}
            {drunk && (
              <Pressable
                onPress={() => (menuOn ? closeMenu() : setMenuOn(true))}
                hitSlop={8}
                style={({ pressed }) => ({ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10, opacity: pressed ? 0.6 : 1 })}
                accessibilityRole="button"
                accessibilityLabel={tr('More', '더 보기')}
                accessibilityState={{ expanded: menuOn }}
              >
                <T sb style={{ fontSize: 22, lineHeight: 26, color: C.text }}>⋯</T>
              </Pressable>
            )}
          </View>
        ) : null}
      />
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: 0, paddingHorizontal: 22, paddingBottom: 46 }}
        showsVerticalScrollIndicator={false}
      >

        <BottleDisplay
          bottle={d}
          masked={masked}
          uri={photoUri}
          pending={photoPending}
          note={tastedNote}
          onCountry={masked || !d.country ? undefined : openGlobe}
        />
        {!masked && !drunk && (
          <Btn block style={{ marginTop: 16 }} label={tr('Add to my universe', '내 우주에 기록하기')}
            onPress={() => registerTasting({ id: d.id, n: d.ko, iso: d.country, cl: d.cl, cat: d.cat, abv: d.abv, fpos: d.fpos })} />
        )}

        {!!col.error && (
          <View style={{ marginTop: 6 }}><FormNotice tone="error">{collectionErrorMessage(col.error)}</FormNotice></View>
        )}

        {/* 미시음 안내 — 스캔 등록으로 잠금 해제 */}
        {masked && (
          <T style={{ fontSize: 13, color: C.muted, marginTop: 14, lineHeight: 19, textAlign: 'center' }}>
            {tr('Untasted — scan the label to register and reveal its name and story.', '미시음 — 라벨을 스캔해 등록하면 이름과 이야기가 공개돼요.')}
          </T>
        )}

        {/* 내 리뷰 — 향미 강도 평가(짧은 리뷰) 또는 장문(긴 리뷰). 시음한 바틀만(로컬 전용 바틀은 중립 안내) */}
        {!masked && (
          <View onLayout={(e) => { reviewY.current = e.nativeEvent.layout.y; }}>
            <MyReviewSection
              productId={d.id}
              localOnly={!syncable}
              state={my}
              cat={d.cat}
              onOpen={(init) => { if (syncable) openReview(init); }}
              onSignIn={() => set(openAuthPatch)}
            />
          </View>
        )}

        {/* 바틀이 바뀌면 펼친 상태를 접는다 */}
        <FlavorSection key={`f:${d.id}`} remote={flavor} requested={!!serverId} radar={radar} notes={masked ? [] : d.notes} mine={masked ? null : my.review?.scores ?? null} />

        <ProductInfo
          remote={prod}
          country={(d.country && countryName(d.country)) || ''}
          region={(d.region && regionName(d.region)) || ''}
          about={hero?.body || desc}
          source={hero ? '' : d.source}
          shownAbove={[...d.en.split(' · '), ...d.subKo.split(' · ')]}
        />

        <SimilarBottles key={`s:${d.id}`} remote={recs} neighbors={neighbors} onOpen={openRef} onOpenLocal={(id) => set({ detailId: id })} />

        {/* 다른 사용자 리뷰 — PUBLIC_REVIEWS_ENABLED 가 켜진 빌드 + 서버 상품에서만 표시(1.0 에서는 가이드라인 1.2 대응으로 비노출) */}
        {PUBLIC_REVIEWS_ENABLED && !masked && syncable && (
          <ProductReviews
            productId={d.id}
            myReviewId={my.review?.id ?? null}
            refreshKey={my.review ? `${my.review.id}:${my.review.updatedAt ?? ''}` : 'none'}
          />
        )}

        {/* 미시음 — 스캐너로 등록 유도. 시음한 바틀의 지구본은 위쪽 나라 이름, 시음 취소는 ⋯ 메뉴에 있다 */}
        {masked && (
          <View style={{ marginTop: 32 }}>
            <Btn kind="primary" label={tr('Register with scanner', '스캐너로 등록하기')} block onPress={() => set({ page: null, tab: 'scan' })} />
          </View>
        )}
      </ScrollView>

      {menuOn && (
        <DetailMenu
          confirming={confirmRm}
          message={signedIn && syncable ? tr('Remove this bottle from your tastings on all your devices?', '모든 기기의 시음 기록에서 이 바틀을 지울까요?') : tr('Remove this bottle from your tastings?', '시음 기록에서 이 바틀을 지울까요?')}
          onClose={closeMenu}
          onAsk={() => setConfirmRm(true)}
          onRemove={removeTasted}
        />
      )}

      {reviewOn && syncable && (
        <ReviewSheet
          productId={d.id}
          name={d.ko}
          cat={d.cat}
          existing={my.review}
          initialStep={reviewInit.step}
          initialAxis={reviewInit.axis ?? null}
          onClose={() => setReviewOn(false)}
          onSaved={(r) => { my.apply(r); setReviewOn(false); }}
        />
      )}
    </Animated.View>
  );
}

// 내 리뷰 요약 + 작성/수정/삭제. 집계(항목별 평균)는 서버가 하므로 여기선 내 점수만 보여준다.
function MyReviewSection({
  productId, localOnly, cat, state, onOpen, onSignIn,
}: {
  productId: string;
  localOnly: boolean;
  cat: Cat;
  state: ReturnType<typeof useMyReview>;
  onOpen: (init?: { step?: ReviewType; axis?: FlavorAxis }) => void;
  onSignIn: () => void;
}) {
  const { review, loading, error, signedIn, reload, apply } = state;
  const [busy, setBusy] = useState<null | 'delete' | 'retry'>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [actErr, setActErr] = useState<string | null>(null);
  const aiConsent = useAiConsent();
  const [consentOpen, setConsentOpen] = useState(false);
  const [aiDeclinedNote, setAiDeclinedNote] = useState(false);
  useEffect(() => { setConfirmDel(false); setActErr(null); setAiDeclinedNote(false); }, [productId, review?.id]);

  const del = async () => {
    if (!confirmDel) { setConfirmDel(true); return; }
    setBusy('delete'); setActErr(null);
    try { await reviewApi.remove(productId); apply(null); } catch (e) { setActErr(reviewErrorMessage(e)); }
    setBusy(null); setConfirmDel(false);
  };
  const runRetry = async () => {
    setBusy('retry'); setActErr(null);
    try { apply(await reviewApi.retryAnalysis(productId)); } catch (e) { setActErr(reviewErrorMessage(e)); }
    setBusy(null);
  };
  const retry = () => {
    if (aiConsent !== 'granted') { setConsentOpen(true); return; }
    void runRetry();
  };
  const handleConsentAgree = async () => {
    setConsentOpen(false);
    setAiDeclinedNote(false);
    await setAiConsent('granted');
    void runRetry();
  };
  const handleConsentDecline = async () => {
    setConsentOpen(false);
    await setAiConsent('denied');
    setAiDeclinedNote(true);
  };

  // 로그인했고 아직 리뷰가 없으면 카드 제목을 질문으로 — 아래 버블과 이어진다
  const asking = !localOnly && signedIn && !review && !loading && !error;
  let content: React.ReactNode;
  if (localOnly) {
    content = (
      <T style={{ fontSize: 13, lineHeight: 19, color: ink(65), marginTop: 6 }}>
        {tr(
          'Saved on this device only. Account sync and reviews aren’t available for this bottle.',
          '이 바틀은 이 기기에만 저장돼요. 계정 동기화와 리뷰는 지원하지 않아요.',
        )}
      </T>
    );
  } else if (!signedIn) {
    content = (
      <>
        <T style={{ fontSize: 13, lineHeight: 19, color: ink(65), marginTop: 6 }}>
          {tr('Sign in to rate how strong this bottle\'s flavors were.', '로그인하면 이 바틀의 향미를 평가할 수 있어요.')}
        </T>
        <Btn kind="secondary" block label={tr('Sign in to review', '로그인하고 리뷰 쓰기')} onPress={onSignIn} style={{ marginTop: 14 }} />
      </>
    );
  } else if (loading && !review) {
    content = <T style={{ fontSize: 12, color: ink(50), marginTop: 6 }}>{tr('Loading your review…', '내 리뷰 불러오는 중…')}</T>;
  } else if (error && !review && error instanceof ReviewError && error.code === 'product_unavailable') {
    // 백엔드에 없거나 비활성인 상품(예: 데모 시드 바틀) — 작성 불가, 재시도도 의미 없음
    content = (
      <T style={{ fontSize: 12, lineHeight: 18, color: ink(55), marginTop: 6 }}>
        {reviewErrorMessage(error)}
      </T>
    );
  } else if (error && !review) {
    content = (
      <>
        <View style={{ marginTop: 6 }}><FormNotice tone="error">{reviewErrorMessage(error)}</FormNotice></View>
        <Btn kind="ghost" label={tr('Try again', '다시 시도')} onPress={reload} style={{ alignSelf: 'flex-start', marginLeft: -8, marginTop: 4 }} textStyle={{ fontSize: 12 }} />
      </>
    );
  } else if (!review) {
    // 리뷰 없음 — '리뷰 쓰기' 버튼 대신 주종별 주요 향미 버블. 누르면 그 향미 슬라이더가 펼쳐진 채로 시트가 열린다
    content = (
      <>
        <T style={{ fontSize: 13, lineHeight: 19, color: ink(65), marginTop: 6 }}>
          {tr('Tap a note you noticed to start rating.', '느낀 향미를 누르면 바로 평가를 시작해요.')}
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
          {splitAxes(cat).primary.map((ax) => (
            <Pressable
              key={ax}
              onPress={() => onOpen({ axis: ax })}
              style={({ pressed }) => ({
                minHeight: 37, paddingHorizontal: 15, borderRadius: 20, justifyContent: 'center',
                borderWidth: 1.5, borderColor: C.neutral300, opacity: pressed ? 0.6 : 1, transform: [{ scale: pressed ? 0.96 : 1 }],
              })}
              accessibilityRole="button"
              accessibilityLabel={tr(`Rate ${AXIS_INFO[ax].label}`, `${AXIS_INFO[ax].label} 평가하기`)}
            >
              <T sb style={{ fontSize: 14, color: ink(85) }}>{AXIS_INFO[ax].label}</T>
            </Pressable>
          ))}
        </View>
        <Btn kind="ghost" label={tr('Write instead ›', '글로 쓰기 ›')} onPress={() => onOpen({ step: 'long' })} style={{ alignSelf: 'flex-start', marginLeft: -8, marginTop: 8 }} textStyle={{ fontSize: 13, color: ink(65) }} />
      </>
    );
  } else {
    content = (
      <>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <Tag kind="accent">{review.type === 'short' ? tr('Quick review', '간단 리뷰') : tr('Written review', '글 리뷰')}</Tag>
          {review.type === 'long' && <AnalysisTag review={review} />}
          {/* 점수 막대는 아래 향미 섹션에서 평균과 함께 보여 준다 */}
          {review.type === 'short' && (
            <T style={{ fontSize: 12.5, color: ink(65) }}>{tr(`${ratedCount(review.scores)} notes rated`, `향미 ${ratedCount(review.scores)}개 평가`)}</T>
          )}
        </View>
        {review.type === 'long' && !!review.body && (
          <T numberOfLines={4} style={{ fontSize: 12.5, lineHeight: 19, color: ink(80), marginTop: 8 }}>{review.body}</T>
        )}
        {aiDeclinedNote && aiConsent !== 'granted' && (
          <T style={{ fontSize: 11.5, lineHeight: 17, color: ink(60), marginTop: 8 }}>
            {tr(
              'External AI data sharing was declined, so analysis was not requested. You can edit this review as a quick slider review instead.',
              '외부 AI 데이터 전송을 거부해 재분석을 요청하지 않았어요. 수정에서 간단 리뷰(슬라이더)로 바꿀 수 있어요.',
            )}
          </T>
        )}
        {!!actErr && <View style={{ marginTop: 8 }}><FormNotice tone="error">{actErr}</FormNotice></View>}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8, marginLeft: -8 }}>
          <Btn kind="ghost" label={tr('Edit', '수정')} onPress={busy ? undefined : onOpen} textStyle={{ fontSize: 12 }} />
          {review.type === 'long' && review.analysis.status === 'failed' && (
            <Btn kind="ghost" label={busy === 'retry' ? tr('Retrying…', '다시 분석 중…') : tr('Retry analysis', '다시 분석')} disabled={!!busy} onPress={retry} textStyle={{ fontSize: 12 }} />
          )}
          <Btn
            kind="ghost"
            label={busy === 'delete' ? tr('Deleting…', '지우는 중…') : confirmDel ? tr('Tap again to delete', '한 번 더 누르면 지워져요') : tr('Delete', '삭제')}
            disabled={!!busy}
            onPress={del}
            textStyle={{ fontSize: 12, color: confirmDel ? C.accent2_700 : ink(55) }}
          />
          {confirmDel && !busy && <Btn kind="ghost" label={tr('Cancel', '취소')} onPress={() => setConfirmDel(false)} textStyle={{ fontSize: 12, color: ink(55) }} />}
        </View>
      </>
    );
  }

  return (
    // 내 리뷰는 카드로 묶어 상태(리뷰 없음·있음·로그인 전·기기 전용)와 상관없이 같은 자리에 보이게 한다
    <View style={{ marginTop: 24, backgroundColor: C.card, borderRadius: radius, paddingVertical: 18, paddingHorizontal: 18 }}>
      <T sb style={{ fontSize: 17, letterSpacing: -0.3 }}>{asking ? tr('How did it taste?', '어떤 맛이었나요?') : tr('My review', '내 리뷰')}</T>
      {content}
      <AiConsentModal
        visible={consentOpen}
        context="review"
        onAgree={() => { void handleConsentAgree(); }}
        onDecline={() => { void handleConsentDecline(); }}
        onClose={() => setConsentOpen(false)}
      />
    </View>
  );
}

// 긴 리뷰 분석 상태 — 백엔드 analysis.status: pending·processing → succeeded | no_flavor | failed
function AnalysisTag({ review }: { review: Review }) {
  const s = review.analysis.status;
  if (s === 'succeeded') return <Tag kind="neutral">{tr(`Analyzed · ${ratedCount(review.scores)} notes`, `분석 완료 · 향미 ${ratedCount(review.scores)}개`)}</Tag>;
  // 분석은 끝났지만 본문에서 근거 있는 향미를 찾지 못함 — 본문은 유지(명세 §5)
  if (s === 'no_flavor') return <Tag kind="neutral">{tr('Analyzed · no flavor notes found', '분석 완료 · 향미 표현 없음')}</Tag>;
  if (s === 'failed') return <Tag kind="accent2">{tr('Analysis failed', '분석 실패')}</Tag>;
  return <Tag kind="neutral">{tr('Analyzing flavor…', '향미 분석 중…')}</Tag>;
}


// ⋯ 메뉴 — 닫기 막대 아래 오른쪽에 뜨는 작은 판. 웹에서도 동작하도록 Alert 대신 화면 안에서 한 번 더 확인한다.
function DetailMenu({ confirming, message, onClose, onAsk, onRemove }: {
  confirming: boolean; message: string; onClose: () => void; onAsk: () => void; onRemove: () => void;
}) {
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 5 }}>
      <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel={tr('Close menu', '메뉴 닫기')} />
      <View
        style={{
          position: 'absolute', top: 104, right: 16, width: 248, padding: 6, borderRadius: 16,
          backgroundColor: C.sheet, borderWidth: 1, borderColor: C.neutral200, ...shadow.lg,
        }}
        accessibilityViewIsModal
      >
        {confirming ? (
          <View style={{ padding: 10, gap: 10 }}>
            <T style={{ fontSize: 13, lineHeight: 19, color: ink(85) }}>{message}</T>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 4 }}>
              <Btn kind="ghost" label={tr('Cancel', '취소')} onPress={onClose} textStyle={{ fontSize: 13, color: ink(65) }} />
              <Btn kind="secondary" label={tr('Remove', '지우기')} onPress={onRemove} textStyle={{ fontSize: 13, color: C.accent2_700 }} />
            </View>
          </View>
        ) : (
          <Pressable
            onPress={onAsk}
            style={({ pressed }) => ({ paddingVertical: 12, paddingHorizontal: 12, borderRadius: 12, backgroundColor: pressed ? C.card : 'transparent' })}
            accessibilityRole="button"
            accessibilityLabel={tr('Remove from my tastings', '시음 기록에서 지우기')}
          >
            <T style={{ fontSize: 14, color: C.accent2_700 }}>{tr('Remove from my tastings', '시음 기록에서 지우기')}</T>
          </Pressable>
        )}
      </View>
    </View>
  );
}
