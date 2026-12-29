// 스캔 기록 — 로그인 상태로 찍은 라벨 스캔(서버 GET /v1/users/me/scans). 최신순, 더 보기, 삭제(한 번 더 확인).
// 매칭된 상품이 있으면 탭해서 상세로. 매칭이 없으면 서버가 읽은 라벨 문구만 보여 준다.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useBU } from '../state/store';
import { C, ink } from '../theme/tokens';
import { BottleName } from '../components/BottleName';
import { Cosmos } from '../components/Cosmos';
import { PressScale, Reveal, RowIn, Tone, smoothNext } from '../components/Motion';
import { Btn, CLOSE_BAR_H, CloseBar, FormNotice, NewsRule, Overline, T, useBarScroll } from '../components/ui';
import { ScanItem, canSync, collectionErrorMessage, deleteScan, listScans } from '../collection/api';
import { displayName } from '../data/names';
import { locale, tr } from '../i18n';

const STATUS: Record<string, () => string> = {
  HIT: () => tr('Matched', '찾음'), ENRICHED: () => tr('Matched (web)', '찾음 (웹)'), AMBIGUOUS: () => tr('Several candidates', '후보 여러 개'),
  LOW_CONFIDENCE: () => tr('Low confidence', '신뢰도 낮음'), MISS: () => tr('No match', '못 찾음'),
};

function when(t: number | null): string {
  if (!t) return '';
  return new Date(t).toLocaleString(locale(), { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function ScanRow({ s, onOpen, onDelete }: { s: ScanItem; onOpen: (() => void) | null; onDelete: () => Promise<void> }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const names = s.product && displayName(s.product.names) ? s.product.names : { n: s.label || tr('Unreadable label', '읽을 수 없는 라벨') };
  const meta = [STATUS[s.status]?.() || s.status, when(s.createdAt)].filter(Boolean).join(' · ');
  return (
    <View style={{ paddingVertical: 11, borderBottomWidth: 1, borderBottomColor: ink(8) }}>
      <PressScale disabled={!onOpen} onPress={onOpen || undefined} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <BottleName of={names} style={{ fontSize: 13, color: s.product ? C.text : ink(70) }} numberOfLines={1} />
          <T style={{ fontSize: 10.5, color: ink(55) }} numberOfLines={1}>{meta}</T>
        </View>
        {onOpen && <T style={{ fontSize: 11, color: C.accent700 }}>{tr('View →', '보기 →')}</T>}
      </PressScale>
      <Tone on={confirm} style={{ marginTop: 2, marginLeft: -5 }}>
        {(asking) => (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            {asking ? (
              <>
                <Btn kind="ghost" label={busy ? tr('Deleting…', '지우는 중…') : tr('Delete', '삭제')} disabled={busy}
                  onPress={() => { setBusy(true); onDelete().finally(() => { setBusy(false); setConfirm(false); }); }}
                  textStyle={{ fontSize: 11.5, color: C.accent2_700 }} />
                <Btn kind="ghost" label={tr('Cancel', '취소')} disabled={busy} onPress={() => setConfirm(false)} textStyle={{ fontSize: 11.5, color: ink(60) }} />
              </>
            ) : (
              <Btn kind="ghost" label={tr('Delete', '삭제')} onPress={() => setConfirm(true)} textStyle={{ fontSize: 11.5, color: ink(50) }} />
            )}
          </View>
        )}
      </Tone>
    </View>
  );
}

export default function ScansScreen() {
  const { st, set, openProduct } = useBU();
  // 닫기 막대는 화면 위에 떠 있고, 내용이 밑으로 들어가면 흐려진다
  const bar = useBarScroll();
  const signedIn = !!st.profile && !st.profile.ghost && canSync();
  const [items, setItems] = useState<ScanItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const seq = useRef(0), came = useRef(0); // came 은 목록이 도착한 때 — 그때 놓이는 줄만 차례로 떠오른다

  const load = useCallback((from: string | null) => {
    const mySeq = ++seq.current;
    setLoading(true); setError(null);
    listScans(from)
      .then((p) => {
        if (mySeq !== seq.current) return;
        came.current = Date.now();
        setItems((cur) => (from ? cur.concat(p.items.filter((x) => !cur.some((c) => c.id === x.id))) : p.items));
        setCursor(p.nextCursor); setLoaded(true);
      })
      .catch((e) => { if (mySeq === seq.current) setError(e); })
      .finally(() => { if (mySeq === seq.current) setLoading(false); });
  }, []);
  useEffect(() => { if (signedIn) load(null); }, [signedIn, load]);

  const remove = async (id: string) => {
    try { await deleteScan(id); smoothNext(); setItems((cur) => cur.filter((x) => x.id !== id)); } catch (e) { setError(e); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Cosmos />
      <ScrollView style={{ flex: 1 }} onScroll={bar.onScroll} scrollEventThrottle={bar.scrollEventThrottle} contentContainerStyle={{ paddingTop: CLOSE_BAR_H, paddingHorizontal: 22, paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
        <Overline>{tr('Bottle Universe · My account', 'Bottle Universe · 내 계정')}</Overline>
        <T sb style={{ fontSize: 24, letterSpacing: -0.4, marginTop: 4, marginBottom: 3 }}>{tr('Scan history', '스캔 기록')}</T>
        <T style={{ fontSize: 11, color: ink(55), lineHeight: 16 }}>{tr('Label scans made while signed in, newest first', '로그인한 상태로 찍은 라벨 스캔, 최신순')}</T>

        <View style={{ marginTop: 22 }}>
          <NewsRule left={tr('Scans', '스캔')} right={loaded ? String(items.length) + (cursor ? '+' : '') : undefined} />
        </View>

        {!signedIn ? (
          <T style={{ fontSize: 11.5, color: ink(55), marginTop: 10 }}>{tr('Sign in to keep a history of your scans.', '로그인하면 스캔 기록이 남아요.')}</T>
        ) : (
          <>
            {items.map((s, i) => (
              <RowIn key={s.id} index={i} since={came}><ScanRow s={s} onOpen={s.product ? () => openProduct(s.product!) : null} onDelete={() => remove(s.id)} /></RowIn>
            ))}
            {loaded && !items.length && !error && (
              <Reveal dy={6}><T style={{ fontSize: 11.5, color: ink(55), marginTop: 10 }}>{tr('No scans yet — scan a label while signed in and it will show up here.', '아직 스캔 기록이 없어요 — 로그인한 상태로 라벨을 스캔하면 여기에 보여요.')}</T></Reveal>
            )}
            {loading && <T style={{ fontSize: 11.5, color: ink(55), marginTop: 10 }}>{tr('Loading…', '불러오는 중…')}</T>}
            {!!error && (
              <View style={{ marginTop: 10 }}>
                <FormNotice tone="error">{collectionErrorMessage(error)}</FormNotice>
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
