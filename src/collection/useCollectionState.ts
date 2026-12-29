// useCollectionState — 상세 화면의 "내 보관함 상태"(관심·마셔 봄). GET /v1/users/me/products/{id}.
// 서버 상품이 아니면(product_not_found) available=false → 관심 버튼을 숨긴다.
import { useCallback, useEffect, useRef, useState } from 'react';
import { CollectionState, canSync, getState, isSyncableId, setFavorite } from './api';
import { markFavorite } from './favorites';

export interface CollectionStateHook {
  state: CollectionState | null;
  available: boolean; // 서버 상품이라 관심 표시 가능
  loading: boolean;
  busy: boolean; // 관심 토글 요청 중
  error: unknown; // 마지막 조회·토글 오류
  toggleFavorite: () => void;
}

export function useCollectionState(productId: string | null, enabled: boolean): CollectionStateHook {
  const signedIn = canSync();
  const [state, setState] = useState<CollectionState | null>(null);
  const [available, setAvailable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const seq = useRef(0);

  useEffect(() => {
    const mySeq = ++seq.current; // 받지 않게 된 때도 센다 — 로그아웃하거나 마신 술로 기록한 뒤에 온 답과 오류를 버리게
    setState(null); setAvailable(false); setError(null); setBusy(false); setLoading(false);
    if (!productId || !isSyncableId(productId) || !enabled || !signedIn) return;
    setLoading(true);
    getState(productId)
      .then((s) => {
        if (s) markFavorite(productId, s.isFavorite); // 목록의 ★ 도 서버 상태에 맞춘다
        if (mySeq === seq.current) { setState(s); setAvailable(!!s); }
      })
      .catch((e) => { if (mySeq === seq.current) setError(e); })
      .finally(() => { if (mySeq === seq.current) setLoading(false); });
  }, [productId, enabled, signedIn]);

  const toggleFavorite = useCallback(() => {
    if (!productId || !isSyncableId(productId) || !state || busy) return;
    const next = !state.isFavorite;
    const mySeq = seq.current;
    setBusy(true); setError(null);
    setState({ ...state, isFavorite: next }); // 바로 반영, 실패하면 되돌림
    setFavorite(productId, next)
      .then((s) => { markFavorite(productId, s.isFavorite); if (mySeq === seq.current) setState(s); })
      .catch((e) => { if (mySeq === seq.current) { setState(state); setError(e); } })
      .finally(() => { if (mySeq === seq.current) setBusy(false); });
  }, [productId, state, busy]);

  return { state, available, loading, busy, error, toggleFavorite };
}
