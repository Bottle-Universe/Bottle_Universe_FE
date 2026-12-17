import { Cosmos } from '../components/Cosmos';
// RecoScreen (U2) — 추천. "다음에 뭘 마실까"에 근거 있는 답. 취향 계열 매칭 + 교차 탐험.
// 노출·탭·좋아요/별로는 reco 이벤트로 계측(관리자 콘솔 추천 성과로 이어짐). 시세·가치 문구 없음.
// Like / Not for me 는 계정별로 기기에 저장 — Not for me 바틀은 다음에 이 화면을 열 때부터 추천에서 빠진다.
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { BU } from '../data/bottles';
import { recommend, RecoItem } from '../analytics/reco';
import { track } from '../analytics/events';
import { useBU } from '../state/store';
import { db, accountId } from '../data/db';
import type { RecoFeedback } from '../data/db';
import { C, ink, radius } from '../theme/tokens';
import { Btn, CloseBar, NewsRule, Overline, T, Tag } from '../components/ui';
import { tr, useLang } from '../i18n';

function Vote({ label, on, onColor, onPress }: { label: string; on: boolean; onColor: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        { paddingVertical: 5, paddingHorizontal: 11, borderRadius: radius, borderWidth: 1, borderColor: on ? onColor : C.neutral300, backgroundColor: on ? onColor : 'transparent' },
        pressed && { transform: [{ scale: 0.95 }] },
      ]}
    >
      <T sb style={{ fontSize: 11.5, color: on ? C.bg : ink(65) }}>{label}</T>
    </Pressable>
  );
}

function RecoCard({ item, fb, onOpen, onVote }: { item: RecoItem; fb?: 'like' | 'dislike'; onOpen: () => void; onVote: (v: 'like' | 'dislike') => void }) {
  return (
    <View style={{ borderRadius: radius, padding: 14, marginTop: 10, backgroundColor: C.card }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: item.sw }} />
        <T style={{ fontSize: 10.5, color: ink(55), flex: 1 }} numberOfLines={1}>{item.subKo}</T>
        {/* starter = 시음 0개일 때의 대표 시드라 "내 취향" 근거가 없다 */}
        <Tag kind={item.kind === 'explore' ? 'accent2' : item.kind === 'starter' ? 'neutral' : 'accent'}>
          {item.kind === 'explore' ? tr('Explore', '탐험') : item.kind === 'starter' ? tr('Starter', '입문') : tr('Your taste', '내 취향')}
        </Tag>
      </View>
      <T sb style={{ fontSize: 16, marginTop: 6 }}>{item.ko}</T>
      <T style={{ fontSize: 11, color: ink(70), marginTop: 3 }}>{item.notes}</T>
      <T style={{ fontSize: 11, color: item.cross ? C.accent2_700 : C.accent700, marginTop: 8 }}>{item.reason}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 }}>
        <Btn kind="primary" label={tr('Details', '자세히')} onPress={onOpen} textStyle={{ fontSize: 12 }} style={{ paddingVertical: 6, paddingHorizontal: 14 }} />
        <View style={{ flex: 1 }} />
        <Vote label={tr('Like', '좋아요')} on={fb === 'like'} onColor={C.accent} onPress={() => onVote('like')} />
        <Vote label={tr('Not for me', '내 취향 아님')} on={fb === 'dislike'} onColor={C.accent2} onPress={() => onVote('dislike')} />
      </View>
    </View>
  );
}

export default function RecoScreen() {
  const { st, set } = useBU();
  const acct = accountId(st.profile);
  const [fb, setFb] = useState<RecoFeedback>({});
  // 이 화면을 열 때의 "Not for me" 목록 — 화면 안에서 누른 건 카드에 표시만 하고 다음에 열 때부터 제외(카드가 갑자기 사라지지 않게)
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

  const open = (it: RecoItem) => { track('reco', { kind: 'tap', id: it.id, cl: it.cl }); set({ detailId: it.id, page: 'detail', backTo: 'reco' }); };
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

  const tasted = BU.tastedList().length;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Cosmos />
      <CloseBar onPress={() => set({ page: null })} />
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 0, paddingHorizontal: 22, paddingBottom: 48 }} showsVerticalScrollIndicator={false}>
        <Overline>{tr('Bottle Universe · My taste', 'Bottle Universe · 내 취향')}</Overline>
        <T sb style={{ fontSize: 24, letterSpacing: -0.4, marginTop: 4, marginBottom: 3 }}>{tr('Recommendations', '추천')}</T>
        <T style={{ fontSize: 11, color: ink(55), lineHeight: 16 }}>
          {tasted ? tr('Picked from the flavor taste of what you’ve tasted', '내가 시음한 바틀의 향미 취향으로 골랐어요') : tr('No tastings yet — here are popular starters', '아직 시음 기록이 없어요 — 인기 입문 바틀을 보여 드려요')}
        </T>

        <View style={{ marginTop: 22 }}><NewsRule left={tr('Today’s picks', '오늘의 추천')} /></View>
        {today.map((it) => (
          <RecoCard key={it.id} item={it} fb={fb[it.id]} onOpen={() => open(it)} onVote={(v) => vote(it, v)} />
        ))}

        {explore.length > 0 && (
          <>
            <View style={{ marginTop: 28 }}><NewsRule left={tr('Explore — new territory', '탐험 — 새로운 영역')} /></View>
            {explore.map((it) => (
              <RecoCard key={it.id} item={it} fb={fb[it.id]} onOpen={() => open(it)} onVote={(v) => vote(it, v)} />
            ))}
          </>
        )}

        <T style={{ fontSize: 9.5, color: ink(40), marginTop: 22, lineHeight: 15 }}>
          {tr('Recommendations by flavor family · “Not for me” removes a bottle from your future picks · feedback is saved on this device only.', '향미 계열 기반 추천 · “내 취향 아님”을 누르면 다음 추천부터 빠져요 · 피드백은 이 기기에만 저장돼요.')}
        </T>
      </ScrollView>
    </View>
  );
}
