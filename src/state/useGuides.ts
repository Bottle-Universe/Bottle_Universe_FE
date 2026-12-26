// useGuides.ts — 별자리에서 고른 별의 길잡이 별(추천)을 불러오고, 눌러 본 추천을 기억한다.
// 무엇을 추천할지는 data/guides.ts, 어떻게 그릴지는 three/guideStars.ts 가 맡는다.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler } from 'react-native';
import { bus } from '../lib/events';
import { track } from '../analytics/events';
import { db } from '../data/db';
import { guidesFor, skipOf } from '../data/guides';
import type { Guide, GuideBase } from '../data/guides';
import { displayName } from '../data/names';
import { getLang } from '../i18n';
import type { GuideRequest } from '../three/guideStars';
import { NEON } from '../theme/tokens';

export interface Guides {
  list: Guide[] | null; // null = 찾는 중이거나 닫혀 있음
  picked: Guide | null; // 눌러 본 추천
  request: GuideRequest | null; // 3D 화면에 넘길 값
  pick: (id: string | null) => void;
}

// base = 고른 내 별. null 이면 닫는다.
// version 은 시음 기록이 바뀔 때마다 커지는 값(st.dataVersion) — 그사이 마신 술을 추천에서 뺀다.
// front = 우주 화면이 맨 앞에 있을 때만 true. 뒤로가기를 다른 화면과 다투지 않게 하고,
// 돌아올 때마다 다시 골라 그사이 도감에서 숨긴 술을 뺀다(서버의 답은 기억해 두어 다시 묻지 않는다).
export function useGuides(base: GuideBase | null, acct: string, version: number, front: boolean): Guides {
  const key = base?.id ?? null;
  const [found, setFound] = useState<{ key: string; list: Guide[] } | null>(null);
  const [pickedId, setPicked] = useState<string | null>(null);

  useEffect(() => {
    if (!base || !front) return;
    let live = true;
    (async () => {
      const fb = await db.getRecoFeedback(acct);
      const list = await guidesFor(base, skipOf(Object.keys(fb).filter((id) => fb[id] === 'dislike')));
      if (live) setFound({ key: base.id, list });
    })();
    return () => { live = false; };
  }, [key, acct, version, front]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = found && found.key === key ? found.list : null;
  const shown = list?.length ? key : null;
  useEffect(() => { if (shown) track('reco', { kind: 'guide_open', id: base!.id }); }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { setPicked(null); }, [key]);
  useEffect(() => {
    const offs = [
      bus.on('guide-select', ({ id }) => { setPicked(id); track('reco', { kind: 'guide_tap', id }); }),
      bus.on('bottle-select', () => setPicked(null)), // 내 별이나 빈 하늘을 누르면 추천 카드를 닫는다
    ];
    return () => offs.forEach((off) => off());
  }, []);
  const picked = (pickedId && list?.find((g) => g.id === pickedId)) || null;

  // Android 뒤로가기 — 추천 카드가 열려 있으면 카드만 닫는다
  const open = !!picked && front;
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setPicked(null); return true; });
    return () => sub.remove();
  }, [open]);

  const anchor = base?.id ?? null, selected = picked?.id ?? null;
  const request = useMemo<GuideRequest | null>(() => {
    if (!anchor || (list && !list.length)) return null;
    return { anchor, selected, items: (list ?? []).map((g) => ({ id: g.id, text: displayName(g.names), color: NEON[g.cat], near: g.near })) };
  }, [list, anchor, selected, getLang()]); // eslint-disable-line react-hooks/exhaustive-deps
  return { list, picked, request, pick: useCallback((id) => setPicked(id), []) };
}
