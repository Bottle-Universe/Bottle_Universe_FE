// reco.ts — U2 추천 엔진. 취향(시음 계열)에 가까운 미시음 시드 + 교차(안 마셔본 주종/계열) 탐험 추천.
// 콘텐츠 유사도 Top-N 근사 (시드 57종 기준 — 빠르고 항상 가용). 노출·탭·좋아요는 reco 이벤트로 계측.
import { BU, Bottle, TastedRecord } from '../data/bottles';

export interface RecoItem { id: string; ko: string; subKo: string; notes: string; cl: string; cat: string; sw: string; reason: string; cross: boolean }

function toItem(b: Bottle, reason: string, cross: boolean): RecoItem {
  return { id: b.id, ko: b.ko, subKo: b.subKo, notes: b.notes.join(' · '), cl: b.cl, cat: b.cat, sw: BU.cats[b.cat].color, reason, cross };
}

export function recommend(records: TastedRecord[]): { today: RecoItem[]; explore: RecoItem[] } {
  const tastedIds = new Set(records.map((r) => r.id));
  const clCnt: Record<string, number> = {}; const catSet = new Set<string>();
  records.forEach((r) => { clCnt[r.cl] = (clCnt[r.cl] || 0) + 1; catSet.add(r.cat); });
  const topCls = Object.entries(clCnt).sort((a, b) => b[1] - a[1]).map((x) => x[0]);

  const untasted = BU.list.filter((b) => !tastedIds.has(b.id) && !BU.drunk.has(b.id));
  const has = (arr: RecoItem[], id: string) => arr.some((t) => t.id === id);

  let today: RecoItem[] = [];
  if (records.length === 0) {
    // 스타터 — 대표(lbl) 다양한 시드부터
    today = untasted.filter((b) => b.lbl).slice(0, 4).map((b) => toItem(b, 'Popular starter — begin here', false));
    if (today.length < 4) untasted.filter((b) => !has(today, b.id)).slice(0, 4 - today.length).forEach((b) => today.push(toItem(b, 'Suggested starter', false)));
  } else {
    // 취향 계열 매칭 우선
    for (const cl of topCls) {
      if (today.length >= 4) break;
      untasted.filter((b) => b.cl === cl && !has(today, b.id)).forEach((b) => { if (today.length < 4) today.push(toItem(b, `Close to your “${(BU.clusters[cl] && BU.clusters[cl].ko) || cl}” taste`, false)); });
    }
    if (today.length < 3) untasted.filter((b) => !has(today, b.id)).slice(0, 3 - today.length).forEach((b) => today.push(toItem(b, 'Worth a new try', false)));
  }

  // 탐험 추천 — 안 마셔본 주종/계열 (교차 최소 1건)
  const explore: RecoItem[] = [];
  const newCat = untasted.find((b) => !catSet.has(b.cat) && !has(today, b.id));
  if (newCat) explore.push(toItem(newCat, `A category you haven’t tried — ${BU.cats[newCat.cat].ko}`, true));
  const newCl = untasted.find((b) => !(b.cl in clCnt) && !has(today, b.id) && (!newCat || b.id !== newCat.id));
  if (newCl && explore.length < 2) explore.push(toItem(newCl, `A new flavor family — ${(BU.clusters[newCl.cl] && BU.clusters[newCl.cl].ko) || newCl.cl}`, true));

  return { today: today.slice(0, 4), explore };
}
