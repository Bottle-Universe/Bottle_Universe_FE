// useMyReview — 상세 화면의 "내 리뷰" 상태. 로드 + 긴 리뷰 분석 대기 중 폴링.
// 늦게 도착한 응답이 최신 상태를 덮지 않도록 요청 순번(seq)으로 걸러낸다.
// (분석 중 본문을 고치면 이전 버전의 늦은 분석 결과는 백엔드가 content_version 으로 폐기한다.)
// before 는 받은 리뷰를 화면에 놓기 바로 앞에 부른다 — 리뷰가 부드럽게 들어오고 바뀌게 할 때 쓴다.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Review, ReviewError, canReview, reviewApi } from './api';
import { keepRating, wroteReview } from './mine';
import { isSyncableId } from '../collection/api';

const POLL_MS = 4000;
const POLL_MAX = 30; // 약 2분 — 이후엔 수동 새로고침(재진입)으로 확인

export interface MyReviewState {
  review: Review | null;
  loading: boolean;
  sure: boolean; // 서버의 답을 들어, 이 바틀에 쓴 리뷰가 있는지 없는지 아는지
  error: unknown;
  signedIn: boolean;
  reload: () => void;
  apply: (r: Review | null) => void; // 저장·삭제·재시도 결과 반영
}

export function useMyReview(productId: string | null, enabled: boolean, before?: () => void): MyReviewState {
  const signedIn = canReview();
  const syncable = isSyncableId(productId);
  const [review, setReview] = useState<Review | null>(null);
  const [loading, setLoading] = useState(!!productId && syncable && enabled && signedIn); // 처음 그릴 때부터 — 받기 전에 '리뷰 없음'이 스치지 않게
  const [error, setError] = useState<unknown>(null);
  const seq = useRef(0); // 마지막으로 반영한 요청 순번 — 이보다 오래된 응답은 버린다
  const [tick, setTick] = useState(0);

  const ahead = useRef(before);
  ahead.current = before;
  const keep = useCallback((r: Review | null) => {
    ahead.current?.();
    setReview(r);
    if (productId) keepRating(productId, r); // 추천도 내가 매긴 점수를 바로 따르게
  }, [productId]);
  const accept = useCallback((r: Review | null, mySeq: number) => {
    if (mySeq === seq.current) keep(r);
  }, [keep]);

  useEffect(() => {
    setReview(null);
    setError(null);
    setLoading(false);
    if (!productId || !syncable || !enabled || !signedIn) return;
    const mySeq = ++seq.current;
    let alive = true;
    setLoading(true);
    reviewApi.getMine(productId)
      .then((r) => { if (alive) accept(r, mySeq); })
      .catch((e) => { if (alive && mySeq === seq.current) { ahead.current?.(); setError(e); } })
      .finally(() => { if (alive && mySeq === seq.current) setLoading(false); });
    return () => { alive = false; };
  }, [productId, syncable, enabled, signedIn, tick, accept]);

  // 긴 리뷰 분석 대기 중이면 폴링
  const waiting = !!review && review.type === 'long'
    && (review.analysis.status === 'pending' || review.analysis.status === 'processing');
  const waitKey = review ? `${review.id}:${review.updatedAt ?? ''}` : '';
  useEffect(() => {
    if (!waiting || !productId || !syncable) return;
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
    keep(r);
  }, [keep]);

  const reload = useCallback(() => setTick((t) => t + 1), []);

  // 쓴 적이 없는 바틀인 줄 이미 알면 기다리지 않는다. 답은 그래도 받아, 다른 기기에서 쓴 리뷰가 있으면 바꿔 보여 준다
  return { review, loading: loading && !(productId && wroteReview(productId) === false), sure: !loading && !error, error, signedIn, reload, apply };
}
