// 도감 탭의 추천 화면(U2) — "다음에 뭘 마실까"에 근거 있는 답. 취향 계열 매칭 + 교차 탐험.
// 노출·탭·좋아요/내 취향 아님은 reco 이벤트로 계측(관리자 콘솔 추천 성과로 이어짐). 시세·가치 문구 없음.
// 좋아요 / 내 취향 아님은 계정별로 기기에 저장 — 내 취향 아님 바틀은 다음에 이 탭을 열 때부터 추천에서 빠진다.
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { BU } from '../data/bottles';
import { recommend, RecoItem } from '../analytics/reco';
import { track } from '../analytics/events';
import { useBU } from '../state/store';
import { db, accountId } from '../data/db';
import type { RecoFeedback } from '../data/db';
import { C, ink, radius } from '../theme/tokens';
import { BottleName } from '../components/BottleName';
import { SectionHeader, T, Tag } from '../components/ui';
import { ChevronIcon } from '../components/Icons';
import { tr, useLang } from '../i18n';

function Vote({ label, on, onColor, onPress }: { label: string; on: boolean; onColor: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress} hitSlop={6}
      accessibilityRole="button" accessibilityState={{ selected: on }}
      style={({ pressed }) => [
        { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: on ? onColor : C.neutral300, backgroundColor: on ? onColor : 'transparent' },
        pressed && { transform: [{ scale: 0.95 }] },
      ]}
    >
      <T sb style={{ fontSize: 12.5, color: on ? C.bg : ink(70) }}>{label}</T>
    </Pressable>
  );
}

// 카드 전체를 누르면 상세로, 아래 두 버튼은 피드백
function RecoCard({ item, fb, onOpen, onVote }: { item: RecoItem; fb?: 'like' | 'dislike'; onOpen: () => void; onVote: (v: 'like' | 'dislike') => void }) {
  // starter = 시음 0개일 때의 대표 시드라 "내 취향" 근거가 없다
  const kind = item.kind === 'explore' ? 'accent2' : item.kind === 'starter' ? 'neutral' : 'accent';
  const kindLabel = item.kind === 'explore' ? tr('Explore', '탐험') : item.kind === 'starter' ? tr('Starter', '입문') : tr('Your taste', '내 취향');
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${item.ko}, ${kindLabel}`}
      style={({ pressed }) => ({ borderRadius: radius, padding: 18, marginTop: 10, backgroundColor: C.card, opacity: pressed ? 0.75 : 1 })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: item.sw, shadowColor: item.sw, shadowOpacity: 0.9, shadowRadius: 5, shadowOffset: { width: 0, height: 0 } }} />
        <T style={{ fontSize: 12.5, color: C.muted, flex: 1 }} numberOfLines={1}>{item.subKo}</T>
        <Tag kind={kind} style={{ paddingVertical: 3, paddingHorizontal: 9 }}>{kindLabel}</Tag>
      </View>
      <BottleName of={item.names} numberOfLines={2} style={{ fontSize: 18, lineHeight: 24, letterSpacing: -0.2, marginTop: 10 }} />
      <T numberOfLines={2} style={{ fontSize: 13, lineHeight: 19, color: ink(65), marginTop: 4 }}>{item.notes}</T>
      <T numberOfLines={2} style={{ fontSize: 13, lineHeight: 19, marginTop: 10, color: item.cross ? C.accent2_700 : C.accent700 }}>{item.reason}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 }}>
        <Vote label={tr('Like', '좋아요')} on={fb === 'like'} onColor={C.accent} onPress={() => onVote('like')} />
        <Vote label={tr('Not for me', '내 취향 아님')} on={fb === 'dislike'} onColor={C.accent2} onPress={() => onVote('dislike')} />
        <View style={{ flex: 1 }} />
        <ChevronIcon size={14} color={ink(45)} />
      </View>
    </Pressable>
  );
}

export function RecoView({ header, paddingTop, paddingBottom }: { header: React.ReactNode; paddingTop: number; paddingBottom: number }) {
  const { st, set } = useBU();
  const acct = accountId(st.profile);
  const [fb, setFb] = useState<RecoFeedback>({});
  // 탭을 열 때의 "내 취향 아님" 목록 — 탭 안에서 누른 건 카드에 표시만 하고 다음에 열 때부터 제외(카드가 갑자기 사라지지 않게)
  const [hidden, setHidden] = useState<ReadonlySet<string> | null>(null);
  useEffect(() => {
    let alive = true;
    db.getRecoFeedback(acct).then((saved) => {
      if (!alive) return;
      setFb(saved);
      setHidden(new Set(Object.keys(saved).filter((id) => saved[id] === 'dislike')));
    });
    return () => { alive = false; };
  }, [acct]);
  const lang = useLang(); // 추천 이유·노트가 언어에 따라 달라 다시 계산
  const { today, explore } = useMemo(
    () => (hidden ? recommend(BU.tastedList(), { hidden }) : { today: [], explore: [] }),
    [st.dataVersion, hidden, lang], // eslint-disable-line react-hooks/exhaustive-deps
  );

  // 노출 계측 — 저장된 피드백을 불러와 목록이 확정된 뒤 1회
  useEffect(() => {
    if (!hidden) return;
    [...today, ...explore].forEach((it) => track('reco', { kind: 'impression', id: it.id, cl: it.cl }));
  }, [hidden]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = (it: RecoItem) => {
    track('reco', { kind: 'tap', id: it.id, cl: it.cl });
    set({ detailId: it.id, detailBottle: null, page: 'detail', backTo: null });
  };
  // 같은 버튼을 다시 누르면 취소. 바뀔 때마다 계정별로 저장
  const vote = (it: RecoItem, v: 'like' | 'dislike') => {
    setFb((f) => {
      const next = { ...f };
      if (next[it.id] === v) delete next[it.id]; else next[it.id] = v;
      db.setRecoFeedback(acct, next);
      return next;
    });
    track('reco', { kind: v, id: it.id, cl: it.cl });
  };

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop, paddingHorizontal: 20, paddingBottom }} showsVerticalScrollIndicator={false}>
      {header}
      <SectionHeader title={tr('Today’s picks', '오늘의 추천')} style={{ marginTop: 26, marginBottom: 2 }} />
      {today.map((it) => (
        <RecoCard key={it.id} item={it} fb={fb[it.id]} onOpen={() => open(it)} onVote={(v) => vote(it, v)} />
      ))}
      {explore.length > 0 && (
        <>
          <SectionHeader title={tr('Explore', '탐험')} right={tr('New categories & flavors', '새로운 주종·향미')} style={{ marginBottom: 2 }} />
          {explore.map((it) => (
            <RecoCard key={it.id} item={it} fb={fb[it.id]} onOpen={() => open(it)} onVote={(v) => vote(it, v)} />
          ))}
        </>
      )}
      {hidden && (
        <T style={{ fontSize: 11, color: ink(45), lineHeight: 16, marginTop: 18, paddingHorizontal: 2 }}>
          {tr('Recommendations by flavor family · “Not for me” removes a bottle from your next picks · feedback stays on this device.', '향미 계열 기반 추천 · “내 취향 아님”을 누르면 다음 추천부터 빠져요 · 피드백은 이 기기에만 저장돼요.')}
        </T>
      )}
    </ScrollView>
  );
}
