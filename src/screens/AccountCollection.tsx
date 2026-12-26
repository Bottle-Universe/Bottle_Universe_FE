// 계정 탭의 서버 보관함 부분 — 요약 한 줄(서버에 저장된 시음·관심 수)과 관심 바틀 목록.
// 로그인 계정에서만 보인다. 상세에서 돌아오거나 시음 기록이 바뀌면(잠시 뒤 한 번) 다시 불러온다.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { abvText } from '../data/abv';
import { BU } from '../data/bottles';
import { useBU } from '../state/store';
import { C, ink } from '../theme/tokens';
import { BottleName } from '../components/BottleName';
import { Btn, Card, Divider, FormNotice, SectionHeader, T } from '../components/ui';
import { ChevronIcon } from '../components/Icons';
import { CollectionItem, CollectionSummary, canSync, collectionErrorMessage, getSummary, listProducts } from '../collection/api';
import { serverToDogam } from '../collection/records';
import { bus } from '../lib/events';
import { getLang, tr } from '../i18n';

const RELOAD_DELAY_MS = 800; // 데모 일괄 등록처럼 연속 변경은 한 번만 다시 불러온다

// 다시 불러올 때 — 계정 탭이 보이고 서브 화면이 닫혀 있을 때, 시음 기록 변경 후 잠시 뒤
function useReloadKey(): { signedIn: boolean; key: string } {
  const { st } = useBU();
  const signedIn = !!st.profile && !st.profile.ghost && canSync();
  const active = signedIn && st.tab === 'acct' && !st.page;
  return { signedIn, key: active ? `${st.profile?.sub || st.profile?.email || ''}:${st.dataVersion}` : '' };
}

export function ServerSummaryLine() {
  const { signedIn, key } = useReloadKey();
  const [sum, setSum] = useState<CollectionSummary | null>(null);
  const [failed, setFailed] = useState(false);
  // 서버 쓰기가 모두 끝나면 한 번 더 — 데모 일괄 등록처럼 올리는 도중에 불러온 값이 남지 않게
  const [saved, setSaved] = useState(0);
  useEffect(() => bus.on('bu-collection-saved', () => setSaved((n) => n + 1)), []);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    const t = setTimeout(() => {
      getSummary().then((s) => { if (alive) { setSum(s); setFailed(false); } }).catch(() => { if (alive) setFailed(true); });
    }, RELOAD_DELAY_MS);
    return () => { alive = false; clearTimeout(t); };
  }, [key, saved]);
  if (!signedIn) return null;
  const text = sum
    ? tr(`Saved to your account · ${sum.tastedCount} tasted · ${sum.favoriteCount} saved`, `내 계정에 저장됨 · 시음 ${sum.tastedCount} · 관심 ${sum.favoriteCount}`)
    : failed ? tr('Couldn’t reach your account — tastings are kept on this device and will sync later', '계정에 연결하지 못했어요 — 시음 기록은 이 기기에 두었다가 나중에 동기화해요') : tr('Checking your account…', '계정 확인 중…');
  return <T style={{ fontSize: 10.5, color: failed ? C.accent2_700 : ink(50), marginTop: 8, textAlign: 'center' }}>{text}</T>;
}

function SavedRow({ it, onPress }: { it: CollectionItem; onPress: () => void }) {
  const local = BU.resolve(it.product.id);
  const cat = local?.cat || serverToDogam(it.product).cat;
  const country = it.product.country && (getLang() === 'ko' || !/[가-힣]/.test(it.product.country)) ? it.product.country : '';
  const meta = [BU.cats[cat].ko, country, abvText({ id: it.product.id, cat, abv: it.product.abv })].filter(Boolean).join(' · ');
  return (
    <Pressable onPress={onPress} accessibilityRole="button">
      {({ pressed }) => (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: 13, paddingHorizontal: 16, backgroundColor: pressed ? ink(6) : 'transparent' }}>
          <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: C.accent100 }}>
            <T style={{ fontSize: 13, color: C.accent700 }}>★</T>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <BottleName of={local?.names ?? it.product.names} style={{ fontSize: 15 }} numberOfLines={1} />
            <T style={{ fontSize: 12, color: C.muted, marginTop: 2 }} numberOfLines={1}>{meta}</T>
          </View>
          <ChevronIcon size={13} color={ink(45)} />
        </View>
      )}
    </Pressable>
  );
}

export function SavedBottles() {
  const { openProduct } = useBU();
  const { signedIn, key } = useReloadKey();
  const [items, setItems] = useState<CollectionItem[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const seq = useRef(0);

  const load = useCallback((from: string | null) => {
    const mySeq = ++seq.current;
    setLoading(true); setError(null);
    listProducts('favorite', from, 20)
      .then((p) => {
        if (mySeq !== seq.current) return;
        setItems((cur) => (from ? cur.concat(p.items.filter((x) => !cur.some((c) => c.product.id === x.product.id))) : p.items));
        setCursor(p.nextCursor); setLoaded(true);
      })
      .catch((e) => { if (mySeq === seq.current) setError(e); })
      .finally(() => { if (mySeq === seq.current) setLoading(false); });
  }, []);
  useEffect(() => {
    if (!key) return;
    const t = setTimeout(() => load(null), RELOAD_DELAY_MS);
    return () => clearTimeout(t);
  }, [key, load]);

  if (!signedIn) return null;
  return (
    <>
      <SectionHeader title={tr('Saved bottles', '관심 바틀')} right={loaded && items.length ? String(items.length) + (cursor ? '+' : '') : undefined} />
      {items.length > 0 && (
        <Card>
          {items.map((it, i) => (
            <View key={it.product.id}>
              {i > 0 && <Divider inset={61} />}
              <SavedRow it={it} onPress={() => openProduct(it.product)} />
            </View>
          ))}
        </Card>
      )}
      {loaded && !items.length && !error && (
        <T style={{ fontSize: 11.5, color: ink(55), marginTop: 8 }}>{tr('Nothing saved yet — tap ☆ Save on a bottle to keep it here', '아직 저장한 바틀이 없어요 — 바틀에서 ☆ 저장을 누르면 여기에 모여요')}</T>
      )}
      {!loaded && loading && <T style={{ fontSize: 11.5, color: ink(55), marginTop: 8 }}>{tr('Loading…', '불러오는 중…')}</T>}
      {!!error && (
        <View style={{ marginTop: 8 }}>
          <FormNotice tone="error">{collectionErrorMessage(error)}</FormNotice>
          <Btn kind="ghost" label={tr('Try again', '다시 시도')} onPress={() => load(loaded ? cursor : null)} style={{ alignSelf: 'flex-start', marginLeft: -5, marginTop: 4 }} textStyle={{ fontSize: 12 }} />
        </View>
      )}
      {!!cursor && !loading && !error && (
        <Btn kind="ghost" label={tr('Load more', '더 보기')} onPress={() => load(cursor)} style={{ alignSelf: 'flex-start', marginLeft: -5, marginTop: 8 }} textStyle={{ fontSize: 12 }} />
      )}
    </>
  );
}
