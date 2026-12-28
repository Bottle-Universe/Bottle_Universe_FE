// GuideCard — 길잡이 별(속 빈 별)을 눌렀을 때의 카드. 왜 비슷한지 한 줄과 함께, 마셔 봤으면 바로 내 별로 만든다.
import React, { useRef, useState } from 'react';
import { View } from 'react-native';
import { BU } from '../data/bottles';
import type { TastedRecord } from '../data/bottles';
import { guideReason } from '../data/guides';
import type { Guide } from '../data/guides';
import { displayName, originalName } from '../data/names';
import { drinkOf, starterRecord } from '../data/starter';
import { getProduct } from '../catalog/api';
import { detailToRecord, serverToRecord } from '../collection/records';
import { useRemote } from '../lib/useRemote';
import { track } from '../analytics/events';
import { useBU, isMember } from '../state/store';
import { openAuthPatch, recordLabel } from '../state/authNav';
import { C, NEON } from '../theme/tokens';
import { BottleThumb } from './BottleDisplay';
import { Btn, KEEP_WORDS, T } from './ui';
import { keepUnits, tr } from '../i18n';

// 속 빈 별 — 추천을 뜻하는 표시. 하늘의 모양과 같은 고리
export function HollowDot({ color, size = 11 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 1.6, borderColor: color }} />;
}

// front = 우주 화면이 맨 앞에 있는지
export default function GuideCard({ guide: g, front, close }: { guide: Guide; front: boolean; close: React.ReactNode }) {
  const { st, set, markTasted, registerTasting, openProduct } = useBU();
  const member = isMember(st.profile);
  // 사진과 원산지는 상품 상세에만 있다. 미리 받아 두면 [마셔봤어요]를 눌렀을 때 기다리지 않는다
  const info = useRemote(`guide:${g.id}`, () => getProduct(g.id)).data;
  const [busy, setBusy] = useState(false);
  const live = useRef(true), tapped = useRef(false), here = useRef(front);
  here.current = front;
  React.useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);

  const taste = async () => {
    if (!member) { set(openAuthPatch); return; }
    if (tapped.current) return; // 두 번 눌러도 한 번만 — 두 번째 기록이 별이 되는 장면을 끊는다
    tapped.current = true;
    const at = Date.now(), known = drinkOf(g.id);
    let rec: TastedRecord | null;
    if (known) rec = { ...(info && detailToRecord(info, at)), ...starterRecord(known, at) };
    else if (info) rec = detailToRecord(info, at);
    else {
      setBusy(true);
      rec = await serverToRecord({ product: g.product, tastedAt: at });
      if (!live.current) return; // 기다리는 사이에 카드를 닫음
      setBusy(false);
    }
    if (!rec) { tapped.current = false; return; }
    track('reco', { kind: 'guide_tasted', id: g.id });
    if (here.current) registerTasting(rec, { guide: true });
    else markTasted(rec); // 기다리는 사이에 다른 화면으로 갔다 — 보던 화면을 닫지 않고 기록만 남긴다
  };
  const detail = () => {
    track('reco', { kind: 'guide_detail', id: g.id });
    openProduct(info
      ? { id: info.id, name: info.name, names: g.names, brand: info.brand, category: info.category, country: info.country, region: info.region, abv: info.abv, image_url: info.imageUrl, is_active: true }
      : g.product, { named: true });
  };

  const name = displayName(g.names), orig = originalName(g.names);
  return (
    <View accessibilityLiveRegion="polite">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <HollowDot color={NEON[g.cat]} />
        <T style={{ fontSize: 12, color: C.muted, flex: 1 }}>{tr('Suggested', '추천')} · {BU.cats[g.cat].ko}</T>
        {close}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 4 }}>
        <View style={{ flex: 1 }}>
          <T sb lineBreakStrategyIOS="hangul-word" style={[KEEP_WORDS, { fontSize: 20, lineHeight: 26 }]}>{keepUnits(name)}</T>
          {!!orig && <T numberOfLines={1} style={{ fontSize: 12.5, lineHeight: 17, color: C.neutral400 }}>{orig}</T>}
          <T style={{ fontSize: 14, lineHeight: 20, marginTop: 5, color: C.muted }}>{guideReason(g)}</T>
        </View>
        <View style={{ width: 60 }}>
          <BottleThumb key={g.id} cat={g.cat} uri={info?.imageUrl ?? g.product.image_url} name={name} height={78} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 }}>
        <Btn kind="primary" disabled={busy} label={busy ? tr('Adding…', '별로 만드는 중…') : recordLabel(member, tr('I’ve had this', '마셔봤어요'))} onPress={taste} />
        <Btn kind="secondary" disabled={busy} label={tr('Details', '자세히')} onPress={detail} />
      </View>
    </View>
  );
}
