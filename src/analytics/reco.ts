// reco.ts — U2 추천 엔진. 취향(시음 계열)에 가까운 미시음 시드 + 교차(안 마셔본 주종/계열) 탐험 추천.
// 콘텐츠 유사도 Top-N 근사 (시드 57종 기준 — 빠르고 항상 가용). 노출·탭·좋아요는 reco 이벤트로 계측.
// "Not for me" 로 숨긴 바틀(hidden)은 추천에서 뺀다 — RecoScreen 이 계정별로 기기에 저장한 값.
import { BU } from '../data/bottles';
import type { Bottle, TastedRecord } from '../data/bottles';

// taste = 시음 계열 기반, starter = 시음 0개일 때 대표 시드, explore = 안 마셔본 주종/계열
export type RecoKind = 'taste' | 'starter' | 'explore';
export interface RecoItem { id: string; ko: string; subKo: string; notes: string; cl: string; cat: string; sw: string; reason: string; cross: boolean; kind: RecoKind }

export const TODAY_MAX = 4;

function toItem(b: Bottle, reason: string, kind: RecoKind): RecoItem {
  return { id: b.id, ko: b.ko, subKo: b.subKo, notes: b.notes.join(' · '), cl: b.cl, cat: b.cat, sw: BU.cats[b.cat].color, reason, cross: kind === 'explore', kind };
}

const clLabel = (cl: string) => (BU.clusters[cl] && BU.clusters[cl].ko) || cl;

export function recommend(records: TastedRecord[], opts: { hidden?: ReadonlySet<string> } = {}): { today: RecoItem[]; explore: RecoItem[] } {
  const hidden = opts.hidden ?? new Set<string>();
  const tastedIds = new Set(records.map((r) => r.id));
  const clCnt: Record<string, number> = {}; const catSet = new Set<string>();
  records.forEach((r) => { clCnt[r.cl] = (clCnt[r.cl] || 0) + 1; catSet.add(r.cat); });
  // 많이 마신 계열 먼저. 같은 수면 최근에 마신 계열 먼저(동점에서 목록 순서에 따라 한쪽으로 쏠리지 않게)
  const lastAt: Record<string, number> = {};
  records.forEach((r) => { lastAt[r.cl] = Math.max(lastAt[r.cl] || 0, r.at || 0); });
  const topCls = Object.keys(clCnt).sort((a, b) => clCnt[b] - clCnt[a] || lastAt[b] - lastAt[a]);

  const untasted = BU.list.filter((b) => !tastedIds.has(b.id) && !BU.drunk.has(b.id) && !hidden.has(b.id));
  const has = (arr: RecoItem[], id: string) => arr.some((t) => t.id === id);

  const today: RecoItem[] = [];
  if (records.length === 0) {
    // 스타터 — 대표(lbl) 다양한 시드부터
    untasted.filter((b) => b.lbl).slice(0, TODAY_MAX).forEach((b) => today.push(toItem(b, 'Popular starter — begin here', 'starter')));
    untasted.filter((b) => !has(today, b.id)).slice(0, TODAY_MAX - today.length).forEach((b) => today.push(toItem(b, 'Suggested starter', 'starter')));
  } else {
    // 취향 계열 매칭 — 가중 라운드로빈: 한 바퀴에 계열마다 (그 계열 시음 수)개까지 뽑는다.
    // 셰리 3·피트 1 → 셰리 3 + 피트 1, 네 계열이 1병씩 동점 → 계열마다 1개씩.
    const pools = topCls.map((cl) => ({ cl, n: clCnt[cl], left: untasted.filter((b) => b.cl === cl) }));
    while (today.length < TODAY_MAX && pools.some((p) => p.left.length)) {
      for (const p of pools) {
        for (let k = 0; k < p.n && p.left.length && today.length < TODAY_MAX; k++) {
          const b = p.left.shift() as Bottle;
          today.push(toItem(b, `Close to your “${clLabel(p.cl)}” taste`, 'taste'));
        }
      }
    }
    if (today.length < 3) untasted.filter((b) => !has(today, b.id)).slice(0, 3 - today.length).forEach((b) => today.push(toItem(b, 'Worth a new try', 'taste')));
  }

  // 탐험 추천 — 안 마셔본 주종/계열 (교차 최소 1건)
  const explore: RecoItem[] = [];
  const newCat = untasted.find((b) => !catSet.has(b.cat) && !has(today, b.id));
  if (newCat) explore.push(toItem(newCat, `A category you haven’t tried — ${BU.cats[newCat.cat].ko}`, 'explore'));
  const newCl = untasted.find((b) => !(b.cl in clCnt) && !has(today, b.id) && (!newCat || b.id !== newCat.id));
  if (newCl && explore.length < 2) explore.push(toItem(newCl, `A new flavor family — ${clLabel(newCl.cl)}`, 'explore'));

  return { today: today.slice(0, TODAY_MAX), explore };
}
