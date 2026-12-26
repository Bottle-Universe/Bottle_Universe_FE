import { Cosmos } from '../components/Cosmos';
// 내 리뷰 — 내가 쓴 리뷰 전체(GET /v1/users/me/reviews), 최신순, 더 보기. 행을 누르면 그 바틀 상세로.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useBU } from '../state/store';
import { C, ink } from '../theme/tokens';
import { BottleName } from '../components/BottleName';
import { Btn, CLOSE_BAR_H, CloseBar, FormNotice, NewsRule, Overline, T, useBarScroll } from '../components/ui';
import { Review, canReview, reviewApi, reviewErrorMessage } from '../reviews/api';
import { BU } from '../data/bottles';
import { displayName } from '../data/names';
import { ReviewCard } from './ProductReviews';
import { tr } from '../i18n';

export default function MyReviewsScreen() {
  const { st, set, openProduct } = useBU();
  // 닫기 막대는 화면 위에 떠 있고, 내용이 밑으로 들어가면 흐려진다
  const bar = useBarScroll();
  const signedIn = !!st.profile && !st.profile.ghost && canReview();
  const [items, setItems] = useState<Review[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const seq = useRef(0);

  const load = useCallback((from: string | null) => {
    const mySeq = ++seq.current;
    setLoading(true); setError(null);
    reviewApi.listMine(from, 20)
      .then((p) => {
        if (mySeq !== seq.current) return;
        setItems((cur) => (from ? cur.concat(p.items.filter((x) => !cur.some((c) => c.id === x.id))) : p.items));
        setCursor(p.nextCursor); setLoaded(true);
      })
      .catch((e) => { if (mySeq === seq.current) setError(e); })
      .finally(() => { if (mySeq === seq.current) setLoading(false); });
  }, []);
  useEffect(() => { if (signedIn) load(null); }, [signedIn, load]);

  // 바틀 이름 — 앱에 있는 이름(시드·시음 기록) 우선, 없으면 서버 이름, 둘 다 비었으면 상품 ID
  const namesOf = (r: Review) =>
    [BU.resolve(r.productId)?.names, r.product?.names].find((x) => x && displayName(x)) ?? { n: r.productId };
  const open = (r: Review) => openProduct({
    id: r.productId, name: r.product?.name || r.productId, names: r.product?.names ?? { n: r.productId }, brand: '', category: r.product?.category || '',
    country: '', region: '', abv: null, image_url: null, is_active: r.product?.isActive !== false,
  });

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Cosmos />
      <ScrollView style={{ flex: 1 }} onScroll={bar.onScroll} scrollEventThrottle={bar.scrollEventThrottle} contentContainerStyle={{ paddingTop: CLOSE_BAR_H, paddingHorizontal: 22, paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
        <Overline>{tr('Bottle Universe · My account', 'Bottle Universe · 내 계정')}</Overline>
        <T sb style={{ fontSize: 24, letterSpacing: -0.4, marginTop: 4, marginBottom: 3 }}>{tr('My reviews', '내 리뷰')}</T>
        <T style={{ fontSize: 11, color: ink(55), lineHeight: 16 }}>{tr('Every review you’ve written, newest first', '내가 쓴 리뷰 전체, 최신순')}</T>

        <View style={{ marginTop: 22 }}>
          <NewsRule left={tr('Reviews', '리뷰')} right={loaded ? String(items.length) + (cursor ? '+' : '') : undefined} />
        </View>

        {!signedIn ? (
          <T style={{ fontSize: 11.5, color: ink(55), marginTop: 10 }}>{tr('Sign in to see your reviews.', '로그인하면 내 리뷰를 볼 수 있어요.')}</T>
        ) : (
          <>
            {items.map((r) => (
              <Pressable key={r.id} onPress={() => open(r)} style={({ pressed }) => [pressed && { opacity: 0.6 }]}>
                <ReviewCard r={r} title={<BottleName of={namesOf(r)} after={r.product && !r.product.isActive ? ' (unavailable)' : ''} style={{ fontSize: 13.5, marginBottom: 3 }} numberOfLines={1} />} />
              </Pressable>
            ))}
            {loaded && !items.length && !error && (
              <T style={{ fontSize: 11.5, color: ink(55), marginTop: 10 }}>{tr('No reviews yet — open a bottle you’ve tasted and add one.', '아직 리뷰가 없어요 — 시음한 바틀을 열어 리뷰를 남겨 보세요.')}</T>
            )}
            {loading && <T style={{ fontSize: 11.5, color: ink(55), marginTop: 10 }}>{tr('Loading…', '불러오는 중…')}</T>}
            {!!error && (
              <View style={{ marginTop: 10 }}>
                <FormNotice tone="error">{reviewErrorMessage(error)}</FormNotice>
                <Btn kind="ghost" label={tr('Try again', '다시 시도')} onPress={() => load(loaded ? cursor : null)} style={{ alignSelf: 'flex-start', marginLeft: -5, marginTop: 4 }} textStyle={{ fontSize: 12 }} />
              </View>
            )}
            {!!cursor && !loading && !error && (
              <Btn kind="ghost" label={tr('Load more', '더 보기')} onPress={() => load(cursor)} style={{ alignSelf: 'flex-start', marginLeft: -5, marginTop: 8 }} textStyle={{ fontSize: 12 }} />
            )}
          </>
        )}
      </ScrollView>
      <CloseBar onPress={() => set({ page: null })} scrolled={bar.scrolled} />
    </View>
  );
}
