// 내 리뷰 — 내가 쓴 리뷰 전체(GET /v1/users/me/reviews), 최신순, 더 보기. 행을 누르면 그 바틀 상세로.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useBU } from '../state/store';
import { C, ink } from '../theme/tokens';
import { Btn, CloseBar, FormNotice, NewsRule, Overline, T } from '../components/ui';
import { Review, canReview, reviewApi, reviewErrorMessage } from '../reviews/api';
import { BU } from '../data/bottles';
import { ReviewCard } from './ProductReviews';

export default function MyReviewsScreen() {
  const { st, set, openProduct } = useBU();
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

  // 바틀 이름 — 앱에 있는 이름(시드·시음 기록) 우선, 없으면 서버 이름
  const nameOf = (r: Review) => BU.resolve(r.productId)?.ko || r.product?.name || r.productId;
  const open = (r: Review) => openProduct({
    id: r.productId, name: r.product?.name || r.productId, brand: '', category: r.product?.category || '',
    country: '', region: '', abv: null, image_url: null, is_active: r.product?.isActive !== false,
  });

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <CloseBar onPress={() => set({ page: null })} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 0, paddingHorizontal: 22, paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
        <Overline>Bottle Universe · My account</Overline>
        <T sb style={{ fontSize: 24, letterSpacing: -0.4, marginTop: 4, marginBottom: 3 }}>My reviews</T>
        <T style={{ fontSize: 11, color: ink(55), lineHeight: 16 }}>Every review you’ve written, newest first</T>

        <View style={{ marginTop: 22 }}>
          <NewsRule left="Reviews" right={loaded ? String(items.length) + (cursor ? '+' : '') : undefined} />
        </View>

        {!signedIn ? (
          <T style={{ fontSize: 11.5, color: ink(55), marginTop: 10 }}>Sign in to see your reviews.</T>
        ) : (
          <>
            {items.map((r) => (
              <Pressable key={r.id} onPress={() => open(r)} style={({ pressed }) => [pressed && { opacity: 0.6 }]}>
                <ReviewCard r={r} title={nameOf(r) + (r.product && !r.product.isActive ? ' (unavailable)' : '')} />
              </Pressable>
            ))}
            {loaded && !items.length && !error && (
              <T style={{ fontSize: 11.5, color: ink(55), marginTop: 10 }}>No reviews yet — open a bottle you’ve tasted and add one.</T>
            )}
            {loading && <T style={{ fontSize: 11.5, color: ink(55), marginTop: 10 }}>Loading…</T>}
            {!!error && (
              <View style={{ marginTop: 10 }}>
                <FormNotice tone="error">{reviewErrorMessage(error)}</FormNotice>
                <Btn kind="ghost" label="Try again" onPress={() => load(loaded ? cursor : null)} style={{ alignSelf: 'flex-start', marginLeft: -5, marginTop: 4 }} textStyle={{ fontSize: 12 }} />
              </View>
            )}
            {!!cursor && !loading && !error && (
              <Btn kind="ghost" label="Load more" onPress={() => load(cursor)} style={{ alignSelf: 'flex-start', marginLeft: -5, marginTop: 8 }} textStyle={{ fontSize: 12 }} />
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}
