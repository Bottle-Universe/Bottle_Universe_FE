// 상세 화면 "Reviews" — 이 바틀의 모든 사용자 리뷰(GET /v1/products/{id}/reviews). 로그인 없이도 보인다.
// 처음 5개, "Load more" 로 더. 내 리뷰는 "You" 로 표시. 서버 상품이 아니면 섹션을 숨긴다.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { C, ink } from '../theme/tokens';
import { Btn, FormNotice, T, Tag } from '../components/ui';
import { Review, ReviewError, reviewApi, reviewErrorMessage } from '../reviews/api';
import { PUBLIC_REVIEWS_ENABLED } from '../auth/features';
import { isSyncableId } from '../collection/api';
import { AXIS_INFO, FLAVOR_AXES } from '../reviews/axes';
import { locale, tr } from '../i18n';

const PAGE = 5;

// 점수가 높은 축 순으로 최대 n개 — "Sweetness 7 · Oak & vanilla 6"
export function topNotes(r: Review, n = 4): string {
  return FLAVOR_AXES.filter((a) => r.scores[a] != null)
    .sort((a, b) => (r.scores[b] as number) - (r.scores[a] as number))
    .slice(0, n)
    .map((a) => `${AXIS_INFO[a].label} ${r.scores[a]}`)
    .join(' · ');
}

export const shortDate = (t: number | null | undefined) =>
  t ? new Date(t).toLocaleDateString(locale(), { year: 'numeric', month: 'short', day: 'numeric' }) : '';

export function ReviewCard({ r, mine, title }: { r: Review; mine?: boolean; title?: string }) {
  const notes = topNotes(r);
  const analyzing = r.type === 'long' && (r.analysis.status === 'pending' || r.analysis.status === 'processing');
  return (
    <View style={{ paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: ink(8) }}>
      {!!title && <T sb style={{ fontSize: 13.5, marginBottom: 3 }} numberOfLines={1}>{title}</T>}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flexWrap: 'wrap' }}>
        {!title && <T sb style={{ fontSize: 12.5 }}>{r.author || tr('Anonymous', '익명')}</T>}
        {mine && <Tag kind="accent" style={{ paddingVertical: 1 }}>{tr('You', '나')}</Tag>}
        <T style={{ fontSize: 10.5, color: ink(50) }}>
          {[r.type === 'short' ? tr('Quick review', '간단 리뷰') : tr('Written review', '글 리뷰'), shortDate(r.createdAt ?? r.updatedAt)].filter(Boolean).join(' · ')}
        </T>
      </View>
      {r.type === 'long' && !!r.body && (
        <T style={{ fontSize: 12.5, lineHeight: 19, color: ink(82), marginTop: 5 }} numberOfLines={4}>{r.body}</T>
      )}
      {!!notes && <T style={{ fontSize: 11, color: C.accent700, marginTop: 5 }}>{notes}</T>}
      {analyzing && <T style={{ fontSize: 10.5, color: ink(50), marginTop: 4 }}>{tr('Analyzing flavor…', '향미 분석 중…')}</T>}
    </View>
  );
}

export default function ProductReviews({ productId, myReviewId, refreshKey }: { productId: string; myReviewId: string | null; refreshKey: string }) {
  if (!PUBLIC_REVIEWS_ENABLED || !isSyncableId(productId)) return null;
  return <ProductReviewsInner productId={productId} myReviewId={myReviewId} refreshKey={refreshKey} />;
}

function ProductReviewsInner({ productId, myReviewId, refreshKey }: { productId: string; myReviewId: string | null; refreshKey: string }) {
  const [items, setItems] = useState<Review[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const seq = useRef(0);

  const load = useCallback((from: string | null) => {
    const mySeq = ++seq.current;
    setLoading(true); setError(null);
    reviewApi.listForProduct(productId, from, PAGE)
      .then((p) => {
        if (mySeq !== seq.current) return;
        setItems((cur) => (from ? cur.concat(p.items.filter((x) => !cur.some((c) => c.id === x.id))) : p.items));
        setCursor(p.nextCursor); setLoaded(true);
      })
      .catch((e) => { if (mySeq === seq.current) setError(e); })
      .finally(() => { if (mySeq === seq.current) setLoading(false); });
  }, [productId]);

  useEffect(() => { setItems([]); setCursor(null); setLoaded(false); load(null); }, [load, refreshKey]);

  // 서버 상품이 아니면 리뷰 자체가 없다 — 섹션 숨김
  if (error instanceof ReviewError && error.code === 'product_unavailable') return null;

  return (
    <View style={{ marginTop: 28 }}>
      <T style={{ fontSize: 10, letterSpacing: 10 * 0.11, textTransform: 'uppercase', color: ink(55) }}>
        {tr('Reviews', '리뷰') + (loaded && items.length ? ` · ${items.length}${cursor ? '+' : ''}` : '')}
      </T>
      {items.map((r) => <ReviewCard key={r.id} r={r} mine={!!myReviewId && r.id === myReviewId} />)}
      {loaded && !items.length && !error && (
        <T style={{ fontSize: 12, color: ink(55), marginTop: 6 }}>{tr('No reviews yet — be the first to share how it tasted.', '아직 리뷰가 없어요 — 첫 번째로 맛을 남겨 주세요.')}</T>
      )}
      {!loaded && loading && <T style={{ fontSize: 12, color: ink(55), marginTop: 6 }}>{tr('Loading reviews…', '리뷰 불러오는 중…')}</T>}
      {!!error && (
        <View style={{ marginTop: 6 }}>
          <FormNotice tone="error">{reviewErrorMessage(error)}</FormNotice>
          <Btn kind="ghost" label={tr('Try again', '다시 시도')} onPress={() => load(loaded ? cursor : null)} style={{ alignSelf: 'flex-start', marginLeft: -5, marginTop: 2 }} textStyle={{ fontSize: 12 }} />
        </View>
      )}
      {!!cursor && !loading && !error && (
        <Btn kind="ghost" label={tr('Load more', '더 보기')} onPress={() => load(cursor)} style={{ alignSelf: 'flex-start', marginLeft: -5, marginTop: 6 }} textStyle={{ fontSize: 12 }} />
      )}
    </View>
  );
}
