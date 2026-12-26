// reco.ts — U2 추천 엔진. 취향(시음 계열)에 가까운 미시음 시드 + 교차(안 마셔본 주종/계열) 탐험 추천.
// 콘텐츠 유사도 Top-N 근사 (시드 57종 기준 — 빠르고 항상 가용). 노출·탭·좋아요는 reco 이벤트로 계측.
// "Not for me" 로 숨긴 바틀(hidden)은 추천에서 뺀다 — RecoScreen 이 계정별로 기기에 저장한 값.
import { BU } from '../data/bottles';
import type { Bottle, TastedRecord } from '../data/bottles';
import type { Names } from '../data/names';
import { tr } from '../i18n';

// taste = 시음 계열 기반, starter = 시음 0개일 때 입문 위스키, explore = 안 마셔본 주종/계열
export type RecoKind = 'taste' | 'starter' | 'explore';
export interface RecoItem { id: string; ko: string; names: Names; subKo: string; notes: string; cl: string; cat: string; sw: string; reason: string; cross: boolean; kind: RecoKind }

export const TODAY_MAX = 4;

// 시음 0개일 때 보여 줄 입문 위스키 — 하이볼로 위스키를 알게 되어 첫 싱글몰트를 고르는 사람 기준.
// 앞의 네 병은 향의 방향이 서로 다르고, "내 취향 아님"으로 빠진 자리는 뒤에서 채운다.
// 도수가 센 병(캐스크 스트렝스 등)과 호불호가 갈리는 피트는 첫 병으로 권하지 않는다.
const STARTERS: [id: string, en: string, ko: string][] = [
  ['whisky_wp_0212', 'If you like fresh, fruity aromas', '산뜻한 과일 향이 좋다면'],
  ['whisky_wp_0049', 'If you like soft, honeyed aromas', '꿀처럼 부드러운 향이 좋다면'],
  ['whisky_wp_0329', 'If you like caramel and vanilla', '캐러멜과 바닐라 향이 좋다면'],
  ['whisky_wp_0197', 'If you like rich, dried-fruit aromas', '말린 과일처럼 진한 향이 좋다면'],
  ['whisky_wp_0223', 'If you like light, floral aromas', '가벼운 꽃 향이 좋다면'],
  ['whisky_wp_0274', 'If you are curious about gentle smoke', '은은한 훈연 향이 궁금하다면'],
  ['whisky_wp_0113', 'If you are curious about bourbon', '버번위스키가 궁금하다면'],
  ['jpwhisky_001', 'If you like honey and orange', '꿀과 오렌지 향이 좋다면'],
  ['whisky_wd_0695', 'If you are curious about sherry casks', '셰리통 위스키가 궁금하다면'],
];
const EASY_ABV = 46; // 물을 타 병에 담는 위스키의 흔한 상한. 이보다 세면 첫 병으로는 부담스럽다
const isEasy = (b: Bottle) => b.cl !== 'peat' && b.abv <= EASY_ABV;

function toItem(b: Bottle, reason: string, kind: RecoKind): RecoItem {
  return { id: b.id, ko: b.ko, names: b.names, subKo: b.subKo, notes: b.notes.join(' · '), cl: b.cl, cat: b.cat, sw: BU.cats[b.cat].color, reason, cross: kind === 'explore', kind };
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
    // 스타터 — 입문 위스키 목록 순서대로. 목록을 다 숨긴 사람에게는 마시기 편한 다른 바틀로 채운다
    for (const [id, en, ko] of STARTERS) {
      const b = today.length < TODAY_MAX && untasted.find((x) => x.id === id);
      if (b) today.push(toItem(b, tr(en, ko), 'starter'));
    }
    untasted.filter((b) => isEasy(b) && !has(today, b.id)).slice(0, TODAY_MAX - today.length).forEach((b) => today.push(toItem(b, tr('Suggested starter', '추천 입문 바틀'), 'starter')));
  } else {
    // 취향 계열 매칭 — 가중 라운드로빈: 한 바퀴에 계열마다 (그 계열 시음 수)개까지 뽑는다.
    // 셰리 3·피트 1 → 셰리 3 + 피트 1, 네 계열이 1병씩 동점 → 계열마다 1개씩.
    const pools = topCls.map((cl) => ({ cl, n: clCnt[cl], left: untasted.filter((b) => b.cl === cl) }));
    while (today.length < TODAY_MAX && pools.some((p) => p.left.length)) {
      for (const p of pools) {
        for (let k = 0; k < p.n && p.left.length && today.length < TODAY_MAX; k++) {
          const b = p.left.shift() as Bottle;
          today.push(toItem(b, tr(`Close to your “${clLabel(p.cl)}” taste`, `내 “${clLabel(p.cl)}” 취향과 가까워요`), 'taste'));
        }
      }
    }
    if (today.length < 3) untasted.filter((b) => !has(today, b.id)).slice(0, 3 - today.length).forEach((b) => today.push(toItem(b, tr('Worth a new try', '새로 시도해 볼 만해요'), 'taste')));
  }

  // 탐험 추천 — 안 마셔본 주종/계열 (교차 최소 1건)
  const explore: RecoItem[] = [];
  const newCatItem = (b: Bottle) => toItem(b, tr(`A category you haven’t tried — ${BU.cats[b.cat].ko}`, `아직 안 마셔 본 주종 — ${BU.cats[b.cat].ko}`), 'explore');
  if (records.length === 0) {
    // 계열을 비교할 기록이 아직 없다 — 위에서 보여 준 위스키 말고 다른 주종을 하나씩
    const seen = new Set<string>(today.map((t) => t.cat));
    for (const b of untasted) {
      if (explore.length === 2) break;
      if (!seen.has(b.cat)) { seen.add(b.cat); explore.push(newCatItem(b)); }
    }
  } else {
    const newCat = untasted.find((b) => !catSet.has(b.cat) && !has(today, b.id));
    if (newCat) explore.push(newCatItem(newCat));
    const newCl = untasted.find((b) => !(b.cl in clCnt) && !has(today, b.id) && (!newCat || b.id !== newCat.id));
    if (newCl && explore.length < 2) explore.push(toItem(newCl, tr(`A new flavor family — ${clLabel(newCl.cl)}`, `새로운 향미 계열 — ${clLabel(newCl.cl)}`), 'explore'));
  }

  return { today: today.slice(0, TODAY_MAX), explore };
}
