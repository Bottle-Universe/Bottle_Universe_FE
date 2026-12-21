import { Cosmos } from '../components/Cosmos';
// 바틀 상세 — 풀스크린 push (z 최상) · dc.html data-screen-label="바틀 상세" 439–521행 사양
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, View } from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import Svg, { Polygon, Text as SvgText } from 'react-native-svg';
import { BU, Bottle } from '../data/bottles';
import { countryName, regionName } from '../data/dogam';
import { getLang, locale, tr } from '../i18n';
import { useBU, isDrunk } from '../state/store';
import { openAuthPatch } from '../state/authNav';
import { C, font, ink } from '../theme/tokens';
import { T, Tag, Btn, CloseBar, FormNotice } from '../components/ui';
import BottleDisplay from '../components/BottleDisplay';
import ReviewSheet from './ReviewSheet';
import ProductReviews from './ProductReviews';
import { CommunityFlavor, ProductInfo, SimilarBottles } from './DetailServerSections';
import { useRemote } from '../lib/useRemote';
import { getFlavor, getProduct, getRecommendations } from '../catalog/api';
import type { ProductRef } from '../catalog/api';
import { useMyReview } from '../reviews/useMyReview';
import { Review, ReviewError, reviewApi, reviewErrorMessage } from '../reviews/api';
import { AXIS_INFO, FLAVOR_AXES, ratedCount } from '../reviews/axes';
import { useCollectionState } from '../collection/useCollectionState';
import { collectionErrorMessage, isSyncableId } from '../collection/api';
import { AiConsentModal } from '../components/AiConsentModal';
import { PRODUCT_DESCRIPTION_ENABLED, PUBLIC_REVIEWS_ENABLED } from '../auth/features';
import { setAiConsent, useAiConsent } from '../legal/aiConsent';

// 섹션 오버라인 — 10px · letter-spacing .11em · uppercase · 55% 잉크 (상세 화면 로컬 규격)
function SectionLabel({ children, top }: { children: string; top: number }) {
  return (
    <T style={{ marginTop: top, fontSize: 13, letterSpacing: 1.1, textTransform: 'uppercase', color: C.accent700 }}>
      {children}
    </T>
  );
}

// 육각 레이더 데이터 폴리곤 points — 각도 -90+60i°, r = val/5*80, 중심 (110, 95)
function radarPts(v: number[]): string {
  return v
    .map((val, i) => {
      const a = ((-90 + 60 * i) * Math.PI) / 180;
      const r = (val / 5) * 80;
      return (110 + r * Math.cos(a)).toFixed(1) + ',' + (95 + r * Math.sin(a)).toFixed(1);
    })
    .join(' ');
}

// 10px 원형 스와치
function Swatch({ color }: { color: string }) {
  return <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color, flexShrink: 0 }} />;
}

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
    if (intent === 'add' && my.signedIn && !my.error) { setReviewOn(true); return; }
    setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, reviewY.current - 24), animated: true }), 350);
  }, [st.reviewIntent, d, masked, syncable, my.loading, my.signedIn, my.error, set]);

  // 내 보관함 상태(관심) — 로그인 계정 + 서버 상품일 때만. 시음 취소 확인 단계.
  const signedIn = !!st.profile && !st.profile.ghost;
  const col = useCollectionState(d && syncable ? d.id : null, !!d && syncable && signedIn);
  const [confirmRm, setConfirmRm] = useState(false);
  useEffect(() => { setConfirmRm(false); }, [st.detailId]);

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
  const neighbors = BU.near(d.id, 3).map((n) => ({ ...n, b: BU.get(n.id) as Bottle }));
  const drunk = isDrunk(d.id);
  const tastedAt = drunk ? BU.getTasted(d.id)?.at : undefined;
  // 시음 취소 → 로컬·서버에서 빼고 상세를 닫는다(미시음 데이터셋 바틀은 상세가 다시 잠기므로)
  const removeTasted = () => { unmarkTasted(d.id); setConfirmRm(false); close(); };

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
      <CloseBar onPress={close} />
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: 0, paddingHorizontal: 22, paddingBottom: 46 }}
        showsVerticalScrollIndicator={false}
      >

        <BottleDisplay bottle={d} masked={masked} tasted={drunk} uri={prod.data?.id === d.id ? prod.data.imageUrl : null} />
        {!masked && !drunk && (
          <Btn block style={{ marginTop: 16 }} label={tr('Add to my universe', '내 우주에 기록하기')}
            onPress={() => registerTasting({ id: d.id, n: d.ko, iso: d.country, cl: d.cl, cat: d.cat, abv: d.abv, fpos: d.fpos })} />
        )}

        {/* 내 보관함 — 관심(서버 상품 + 로그인) · 마신 날짜 */}
        {(col.available || !!tastedAt) && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 12 }}>
            {col.available && col.state && (
              <Btn
                kind="secondary"
                label={col.state.isFavorite ? tr('★ Saved', '★ 저장됨') : tr('☆ Save', '☆ 저장')}
                onPress={col.toggleFavorite}
                disabled={col.busy}
                style={{ paddingVertical: 5, paddingHorizontal: 12 }}
                textStyle={{ fontSize: 12, color: col.state.isFavorite ? C.accent700 : C.text }}
              />
            )}
            {!!tastedAt && (
              <T style={{ fontSize: 13, color: C.muted }}>
                {tr('Tasted ', '시음일 ') + new Date(tastedAt).toLocaleDateString(locale(), { year: 'numeric', month: 'short', day: 'numeric' })}
              </T>
            )}
          </View>
        )}
        {!!col.error && (
          <View style={{ marginTop: 6 }}><FormNotice tone="error">{collectionErrorMessage(col.error)}</FormNotice></View>
        )}

        {/* 서버 상품 정보 — 사진·스타일, 앱 데이터에 없는 원산지·소개만 */}
        <ProductInfo
          remote={prod}
          hasOrigin={!!d.country && (!!d.region || !prod.data?.origin.region)}
          hasAbout={!PRODUCT_DESCRIPTION_ENABLED || !!hero || (d.src === 'dataset' && !!d.desc && (getLang() === 'ko' || !/[가-힣]/.test(d.desc)))}
        />

        {/* 원산지 (데이터셋 바틀 — CSV 원산지_국가·지역, 영어 표준 표기) */}
        {d.src === 'dataset' && d.country && !!d.region && (
          <View style={{ marginTop: 14 }}>
            <SectionLabel top={0}>{tr('Origin', '원산지')}</SectionLabel>
            <T style={{ fontSize: 13, marginTop: 5, color: ink(82) }}>
              {[countryName(d.country), regionName(d.region)].filter(Boolean).join(' · ')}
            </T>
          </View>
        )}

        {/* 미시음 안내 — 스캔 등록으로 잠금 해제 */}
        {masked && (
          <T style={{ fontSize: 12, color: ink(55), marginTop: 16, lineHeight: 18 }}>
            {tr('Untasted — scan the label to register and reveal its name and story.', '미시음 — 라벨을 스캔해 등록하면 이름과 이야기가 공개돼요.')}
          </T>
        )}

        {/* hero 본문 */}
        {!!hero && (
          <T style={{ fontSize: 16, lineHeight: 24, marginTop: 16, color: ink(82) }}>{hero.body}</T>
        )}

        {/* 소개 · 출처 (데이터셋 바틀 — CSV 설명/출처) · PRODUCT_DESCRIPTION_ENABLED 가 켜진 빌드에서만 표시 */}
        {PRODUCT_DESCRIPTION_ENABLED && d.src === 'dataset' && !masked && !!d.desc && (getLang() === 'ko' || !/[가-힣]/.test(d.desc)) && (
          <>
            <SectionLabel top={22}>{tr('About', '소개')}</SectionLabel>
            <T style={{ fontSize: 16, lineHeight: 24, marginTop: 8, color: ink(82) }}>{d.desc}</T>
          </>
        )}
        {PRODUCT_DESCRIPTION_ENABLED && d.src === 'dataset' && !masked && !!d.source && (
          <T style={{ fontSize: 10, letterSpacing: 10 * 0.04, color: ink(45), marginTop: 14 }}>{tr('Source · ', '출처 · ') + d.source}</T>
        )}

        {/* 향미 프로필 (육각 레이더) — 시드(hero) 또는 데이터셋(정량 데이터) */}
        {radar && (
        <>
        <SectionLabel top={26}>{tr('Flavor profile', '향미 프로필')}</SectionLabel>
          <View style={{ marginTop: 12, alignItems: 'center', paddingVertical: 16, backgroundColor: C.card, borderRadius: 18 }}>
            <Svg width={220} height={198} viewBox="0 0 220 198">
              {/* 3단 육각 그리드 */}
              <Polygon
                points="110,15 179.3,55 179.3,135 110,175 40.7,135 40.7,55"
                fill="none" stroke={C.neutral300} strokeWidth={1}
              />
              <Polygon
                points="110,41.7 156.2,68.3 156.2,121.7 110,148.3 63.8,121.7 63.8,68.3"
                fill="none" stroke={C.neutral200} strokeWidth={1}
              />
              <Polygon
                points="110,68.3 133.1,81.7 133.1,108.3 110,121.7 86.9,108.3 86.9,81.7"
                fill="none" stroke={C.neutral200} strokeWidth={1}
              />
              {/* 데이터 폴리곤 — 시안 18% 채움 + 1.5 스트로크 */}
              <Polygon points={radarPts(radar)} fill="rgba(155,174,255,0.22)" stroke={C.accent} strokeWidth={1.5} />
              {/* 축 라벨 */}
              <SvgText x={110} y={9} textAnchor="middle" fontSize={10} fill={C.neutral600} fontFamily={font.regular}>{tr('Fruit', '과일')}</SvgText>
              <SvgText x={186} y={53} textAnchor="start" fontSize={10} fill={C.neutral600} fontFamily={font.regular}>{tr('Floral', '꽃')}</SvgText>
              <SvgText x={186} y={143} textAnchor="start" fontSize={10} fill={C.neutral600} fontFamily={font.regular}>{tr('Oak', '오크')}</SvgText>
              <SvgText x={110} y={192} textAnchor="middle" fontSize={10} fill={C.neutral600} fontFamily={font.regular}>{tr('Spice', '스파이스')}</SvgText>
              <SvgText x={34} y={143} textAnchor="end" fontSize={10} fill={C.neutral600} fontFamily={font.regular}>{tr('Smoke', '스모크')}</SvgText>
              <SvgText x={34} y={53} textAnchor="end" fontSize={10} fill={C.neutral600} fontFamily={font.regular}>{tr('Sweet', '단맛')}</SvgText>
            </Svg>
          </View>
        </>
        )}

        {/* 향미 노트 태그 — 노트 보유 시(주로 시드) */}
        {!masked && d.notes.length > 0 && (
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', marginTop: 10 }}>
            {d.notes.map((n) => (
              <Tag key={n} kind="neutral">{n}</Tag>
            ))}
          </View>
        )}

        {/* 향미 평균 — 서버(사용자 리뷰 + AI 평가) 15축 */}
        <CommunityFlavor remote={flavor} />

        {/* 비슷한 바틀 — 서버 추천이 있으면 그것, 없으면(실패·리뷰 부족) 앱이 계산한 향미 이웃(시드만) */}
        <SimilarBottles remote={recs} onOpen={openRef} />

        {/* 향미 이웃 — 시드 바틀만 관계 계산(데이터셋 바틀은 이웃 없음) */}
        {neighbors.length > 0 && !recs.data?.items.length && (
        <>
        <SectionLabel top={28}>{tr('Flavor neighbors — nearest in the universe', '향미 이웃 — 우주에서 가장 가까운 바틀')}</SectionLabel>
        <View style={{ marginTop: 4 }}>
          {neighbors.map(({ b, dist, cross }) => (
            <Pressable
              key={b.id}
              onPress={() => set({ detailId: b.id })}
              style={({ pressed }) => [
                {
                  flexDirection: 'row', alignItems: 'center', gap: 10,
                  paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: ink(8),
                },
                pressed && { opacity: 0.55 },
              ]}
            >
              <Swatch color={BU.cats[b.cat].color} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T sb style={{ fontSize: 13.5 }}>{b.ko}</T>
                <T style={{ fontSize: 12, color: C.muted }}>{b.subKo}</T>
              </View>
              {cross && (
                <Tag kind="accent2" style={{ flexShrink: 0 }}>
                  <T sb style={{ fontSize: 10, letterSpacing: 0.3, color: C.accent2_800 }}>{tr('Cross-category', '주종 경계')}</T>
                </Tag>
              )}
              <T style={{ fontSize: 13, color: C.muted, flexShrink: 0 }}>{'d ' + dist.toFixed(2)}</T>
            </Pressable>
          ))}
        </View>
        </>
        )}

        {/* 내 리뷰 — 향미 강도 평가(짧은 리뷰) 또는 장문(긴 리뷰). 시음한 바틀만(로컬 전용 바틀은 중립 안내) */}
        {!masked && (
          <View onLayout={(e) => { reviewY.current = e.nativeEvent.layout.y; }}>
            <MyReviewSection
              productId={d.id}
              localOnly={!syncable}
              state={my}
              onOpen={() => { if (syncable) setReviewOn(true); }}
              onSignIn={() => set(openAuthPatch)}
            />
          </View>
        )}

        {/* 다른 사용자 리뷰 — PUBLIC_REVIEWS_ENABLED 가 켜진 빌드 + 서버 상품에서만 표시(1.0 에서는 가이드라인 1.2 대응으로 비노출) */}
        {PUBLIC_REVIEWS_ENABLED && !masked && syncable && (
          <ProductReviews
            productId={d.id}
            myReviewId={my.review?.id ?? null}
            refreshKey={my.review ? `${my.review.id}:${my.review.updatedAt ?? ''}` : 'none'}
          />
        )}

        {/* 하단 액션 — 시음: 지구본에서 원산지 위치 보기 / 미시음: 스캐너로 등록 유도 */}
        <View style={{ marginTop: 24 }}>
          {masked ? (
            <Btn kind="primary" label={tr('Register with scanner', '스캐너로 등록하기')} block onPress={() => set({ page: null, tab: 'scan' })} />
          ) : (
            <Btn
              kind="primary"
              label={tr('View on the globe', '지구본에서 보기')}
              block
              // 지구본은 원산지 국가 도감시트가 하단에 뜨므로 선택 카드(sel)를 비워 겹침 방지.
              // 바틀 강조는 focus(지도 마커) + 도감시트 내 '시음' 표기로 충분.
              onPress={() => set({ page: null, tab: 'universe', uniMode: 'globe', focus: st.detailId, sel: null })}
            />
          )}
        </View>

        {/* 시음 취소 — 잘못 등록했을 때. 한 번 더 확인 */}
        {drunk && (
          <View style={{ marginTop: 18, alignItems: 'flex-start' }}>
            {confirmRm ? (
              <>
                <T style={{ fontSize: 11.5, color: ink(70), lineHeight: 17 }}>
                  {signedIn && syncable ? tr('Remove this bottle from your tastings on all your devices?', '모든 기기의 시음 기록에서 이 바틀을 지울까요?') : tr('Remove this bottle from your tastings?', '시음 기록에서 이 바틀을 지울까요?')}
                </T>
                <View style={{ flexDirection: 'row', gap: 4, marginTop: 4, marginLeft: -5 }}>
                  <Btn kind="ghost" label={tr('Remove', '지우기')} onPress={removeTasted} textStyle={{ fontSize: 12, color: C.accent2_700 }} />
                  <Btn kind="ghost" label={tr('Cancel', '취소')} onPress={() => setConfirmRm(false)} textStyle={{ fontSize: 12, color: ink(60) }} />
                </View>
              </>
            ) : (
              <Btn kind="ghost" label={tr('Remove from my tastings', '시음 기록에서 지우기')} onPress={() => setConfirmRm(true)} style={{ marginLeft: -5 }} textStyle={{ fontSize: 12, color: ink(55) }} />
            )}
          </View>
        )}
      </ScrollView>

      {reviewOn && syncable && (
        <ReviewSheet
          productId={d.id}
          name={d.ko}
          cat={d.cat}
          existing={my.review}
          onClose={() => setReviewOn(false)}
          onSaved={(r) => { my.apply(r); setReviewOn(false); }}
        />
      )}
    </Animated.View>
  );
}

// 내 리뷰 요약 + 작성/수정/삭제. 집계(항목별 평균)는 서버가 하므로 여기선 내 점수만 보여준다.
function MyReviewSection({
  productId, localOnly, state, onOpen, onSignIn,
}: {
  productId: string;
  localOnly: boolean;
  state: ReturnType<typeof useMyReview>;
  onOpen: () => void;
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

  let content: React.ReactNode;
  if (localOnly) {
    content = (
      <T style={{ fontSize: 12, lineHeight: 18, color: ink(60), marginTop: 6 }}>
        {tr(
          'Saved on this device only. Account sync and reviews aren’t available for this bottle.',
          '이 바틀은 이 기기에만 저장돼요. 계정 동기화와 리뷰는 지원하지 않아요.',
        )}
      </T>
    );
  } else if (!signedIn) {
    content = (
      <>
        <T style={{ fontSize: 12, lineHeight: 18, color: ink(60), marginTop: 6 }}>
          {tr('Sign in to rate this bottle\'s flavor and help refine its profile.', '로그인하고 이 바틀의 향미를 평가해 프로필을 다듬는 데 힘을 보태 주세요.')}
        </T>
        <Btn kind="secondary" label={tr('Sign in to review', '로그인하고 리뷰 쓰기')} onPress={onSignIn} style={{ alignSelf: 'flex-start', marginTop: 10 }} textStyle={{ fontSize: 12.5 }} />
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
    content = (
      <>
        <T style={{ fontSize: 12, lineHeight: 18, color: ink(60), marginTop: 6 }}>
          {tr('Tasted it? Share how strong each flavor note was — quick sliders or a written note.', '마셔 보셨나요? 향미가 얼마나 강했는지 남겨 주세요 — 간단한 슬라이더나 글로.')}
        </T>
        <Btn kind="secondary" label={tr('+ Add a review', '+ 리뷰 쓰기')} onPress={onOpen} style={{ alignSelf: 'flex-start', marginTop: 10 }} textStyle={{ fontSize: 12.5 }} />
      </>
    );
  } else {
    content = (
      <>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <Tag kind="accent">{review.type === 'short' ? tr('Quick review', '간단 리뷰') : tr('Written review', '글 리뷰')}</Tag>
          {review.type === 'long' && <AnalysisTag review={review} />}
        </View>
        {review.type === 'long' && !!review.body && (
          <T numberOfLines={4} style={{ fontSize: 12.5, lineHeight: 19, color: ink(80), marginTop: 8 }}>{review.body}</T>
        )}
        <MyScores review={review} />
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
    <View style={{ marginTop: 28 }}>
      <SectionLabel top={0}>{tr('My review', '내 리뷰')}</SectionLabel>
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

// 내가 매긴(또는 분석된) 축만 막대로 — null 축은 생략
function MyScores({ review }: { review: Review }) {
  const axes = FLAVOR_AXES.filter((ax) => review.scores[ax] != null);
  if (!axes.length) return null;
  return (
    <View style={{ marginTop: 10, gap: 6 }}>
      {axes.map((ax) => {
        const v = review.scores[ax] as number;
        return (
          <View key={ax} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <T style={{ width: 104, fontSize: 11, color: ink(65) }}>{AXIS_INFO[ax].label}</T>
            <View style={{ flex: 1, height: 4, borderRadius: 14, backgroundColor: C.neutral200, overflow: 'hidden' }}>
              <View style={{ width: `${v * 10}%`, height: '100%', backgroundColor: C.accent }} />
            </View>
            <T sb style={{ width: 20, fontSize: 11, textAlign: 'right' }}>{String(v)}</T>
          </View>
        );
      })}
    </View>
  );
}
