// 스캔 기록 — 로그인 상태로 찍은 라벨 스캔(서버 GET /v1/users/me/scans). 최신순, 더 보기, 삭제(한 번 더 확인).
// 매칭된 상품이 있으면 탭해서 상세로. 매칭이 없으면 서버가 읽은 라벨 문구만 보여 준다.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useBU } from '../state/store';
import { C, ink } from '../theme/tokens';
import { Btn, CloseBar, FormNotice, NewsRule, Overline, T } from '../components/ui';
import { ScanItem, canSync, collectionErrorMessage, deleteScan, listScans } from '../collection/api';

const STATUS: Record<string, string> = {
  HIT: 'Matched', ENRICHED: 'Matched (web)', AMBIGUOUS: 'Several candidates', LOW_CONFIDENCE: 'Low confidence', MISS: 'No match',
};

function when(t: number | null): string {
  if (!t) return '';
  return new Date(t).toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function ScanRow({ s, onOpen, onDelete }: { s: ScanItem; onOpen: (() => void) | null; onDelete: () => Promise<void> }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const title = s.product?.name || s.label || 'Unreadable label';
  const meta = [STATUS[s.status] || s.status, when(s.createdAt)].filter(Boolean).join(' · ');
  return (
    <View style={{ paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: ink(8) }}>
      <Pressable disabled={!onOpen} onPress={onOpen || undefined} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10 }, pressed && { opacity: 0.6 }]}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T sb style={{ fontSize: 13, color: s.product ? C.text : ink(70) }} numberOfLines={1}>{title}</T>
          <T style={{ fontSize: 10.5, color: ink(55) }} numberOfLines={1}>{meta}</T>
        </View>
        {onOpen && <T style={{ fontSize: 11, color: C.accent700 }}>View →</T>}
      </Pressable>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2, marginLeft: -5 }}>
        {confirm ? (
          <>
            <Btn kind="ghost" label={busy ? 'Deleting…' : 'Delete'} disabled={busy}
              onPress={() => { setBusy(true); onDelete().finally(() => { setBusy(false); setConfirm(false); }); }}
              textStyle={{ fontSize: 11.5, color: C.accent2_700 }} />
            <Btn kind="ghost" label="Cancel" disabled={busy} onPress={() => setConfirm(false)} textStyle={{ fontSize: 11.5, color: ink(60) }} />
          </>
        ) : (
          <Btn kind="ghost" label="Delete" onPress={() => setConfirm(true)} textStyle={{ fontSize: 11.5, color: ink(50) }} />
        )}
      </View>
    </View>
  );
}

export default function ScansScreen() {
  const { st, set, openProduct } = useBU();
  const signedIn = !!st.profile && !st.profile.ghost && canSync();
  const [items, setItems] = useState<ScanItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const seq = useRef(0);

  const load = useCallback((from: string | null) => {
    const mySeq = ++seq.current;
    setLoading(true); setError(null);
    listScans(from)
      .then((p) => {
        if (mySeq !== seq.current) return;
        setItems((cur) => (from ? cur.concat(p.items.filter((x) => !cur.some((c) => c.id === x.id))) : p.items));
        setCursor(p.nextCursor); setLoaded(true);
      })
      .catch((e) => { if (mySeq === seq.current) setError(e); })
      .finally(() => { if (mySeq === seq.current) setLoading(false); });
  }, []);
  useEffect(() => { if (signedIn) load(null); }, [signedIn, load]);

  const remove = async (id: string) => {
    try { await deleteScan(id); setItems((cur) => cur.filter((x) => x.id !== id)); } catch (e) { setError(e); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <CloseBar onPress={() => set({ page: null })} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 0, paddingHorizontal: 22, paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
        <Overline>Bottle Universe · My account</Overline>
        <T sb style={{ fontSize: 24, letterSpacing: -0.4, marginTop: 4, marginBottom: 3 }}>Scan history</T>
        <T style={{ fontSize: 11, color: ink(55), lineHeight: 16 }}>Label scans made while signed in, newest first</T>

        <View style={{ marginTop: 22 }}>
          <NewsRule left="Scans" right={loaded ? String(items.length) + (cursor ? '+' : '') : undefined} />
        </View>

        {!signedIn ? (
          <T style={{ fontSize: 11.5, color: ink(55), marginTop: 10 }}>Sign in to keep a history of your scans.</T>
        ) : (
          <>
            {items.map((s) => (
              <ScanRow key={s.id} s={s} onOpen={s.product ? () => openProduct(s.product!) : null} onDelete={() => remove(s.id)} />
            ))}
            {loaded && !items.length && !error && (
              <T style={{ fontSize: 11.5, color: ink(55), marginTop: 10 }}>No scans yet — scan a label while signed in and it will show up here.</T>
            )}
            {loading && <T style={{ fontSize: 11.5, color: ink(55), marginTop: 10 }}>Loading…</T>}
            {!!error && (
              <View style={{ marginTop: 10 }}>
                <FormNotice tone="error">{collectionErrorMessage(error)}</FormNotice>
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
