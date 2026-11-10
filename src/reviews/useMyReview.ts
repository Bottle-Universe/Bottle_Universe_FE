// useMyReview — 상세 화면의 "내 리뷰" 상태. 로드 + 긴 리뷰 분석 대기 중 폴링.
// 늦게 도착한 응답이 최신 상태를 덮지 않도록 요청 순번(seq)과 본문 버전(bodyVersion)으로 걸러낸다.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Review, ReviewError, canReview, reviewApi } from './api';

const POLL_MS = 4000;
const POLL_MAX = 30; // 약 2분 — 이후엔 수동 새로고침(재진입)으로 확인

export interface MyReviewState {
  review: Review | null;
  loading: boolean;
  error: unknown;
  signedIn: boolean;
  reload: () => void;
  apply: (r: Review | null) => void; // 저장·삭제·재시도 결과 반영
}

export function useMyReview(productId: string | null, enabled: boolean): MyReviewState {
  const signedIn = canReview();
  const [review, setReview] = useState<Review | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const seq = useRef(0); // 마지막으로 반영한 요청 순번 — 이보다 오래된 응답은 버린다
  const [tick, setTick] = useState(0);

  // 버전 역행 방지: 같은 리뷰의 더 오래된 본문 버전 결과는 무시
  const accept = useCallback((r: Review | null, mySeq: number) => {
    if (mySeq !== seq.current) return;
    setReview((prev) => (r && prev && prev.id === r.id && r.bodyVersion < prev.bodyVersion ? prev : r));
  }, []);

  useEffect(() => {
    setReview(null);
    setError(null);
    if (!productId || !enabled || !signedIn) return;
    const mySeq = ++seq.current;
    let alive = true;
    setLoading(true);
    reviewApi.getMine(productId)
      .then((r) => { if (alive) accept(r, mySeq); })
      .catch((e) => { if (alive && mySeq === seq.current) setError(e); })
      .finally(() => { if (alive && mySeq === seq.current) setLoading(false); });
    return () => { alive = false; };
  }, [productId, enabled, signedIn, tick, accept]);

  // 긴 리뷰 분석 대기 중이면 폴링
  const waiting = !!review && review.type === 'long' && !!review.analysis
    && (review.analysis.status === 'pending' || review.analysis.status === 'processing');
  const waitKey = review ? `${review.id}:${review.bodyVersion}` : '';
  useEffect(() => {
    if (!waiting || !productId) return;
    let n = 0;
    let alive = true;
    const iv = setInterval(() => {
      if (++n > POLL_MAX) { clearInterval(iv); return; }
      const mySeq = seq.current; // 폴링은 새 순번을 만들지 않음 — 그 사이 저장이 있으면 응답 폐기
      reviewApi.getMine(productId)
        .then((r) => { if (alive) accept(r, mySeq); })
        .catch((e) => { if (e instanceof ReviewError && e.code === 'login_required') clearInterval(iv); });
    }, POLL_MS);
    return () => { alive = false; clearInterval(iv); };
  }, [waiting, waitKey, productId, accept]);

  const apply = useCallback((r: Review | null) => {
    seq.current += 1; // 진행 중이던 로드·폴링 응답 무효화
    setLoading(false);
    setError(null);
    setReview(r);
  }, []);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  return { review, loading, error, signedIn, reload, apply };
}
