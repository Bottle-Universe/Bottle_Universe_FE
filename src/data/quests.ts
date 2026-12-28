// quests.ts — 배지(나 탭)와, 하늘의 길잡이가 매주 바꿔 가며 권하는 술. 진행은 실제 시음 기록(BU.tastedList)에서 계산하고 따로 저장하지 않는다.
// 화면과 분리해 테스트한다.
import { BU } from './bottles';
import type { Cat, TastedRecord } from './bottles';
import { weekIndex, weekStart } from '../lib/week';
import { tr } from '../i18n';

export type QuestAction = 'scan' | 'globe' | null;
export interface QuestRow {
  name: string;
  d: string; // 설명
  ic: string; // QIC 아이콘 키
  cur: number;
  max: number;
  done: boolean;
  pct: number; // 진행률 0-100
  action: QuestAction; // 미달성 시 안내 액션 (스캐너/지구본)
}
// 이번 주에 권하는 술 — 향미 계열(flavor)이나 주종(category) 하나. name 은 짧게 부르는 이름("화이트 와인"), done 은 이번 주에 마셨는지
export type WeekFind = 'flavor' | 'category';
export interface WeekPick { key: WeekFind; name: string; done: boolean; cl?: string; cat?: Cat }

export interface QuestData {
  drunkArr: TastedRecord[]; // 시음 레코드 (시드+데이터셋)
  drunkCtry: string[]; // 시음한 국가 iso
  catCnt: Partial<Record<Cat, number>>;
  clCnt: Record<string, number>;
  quests: QuestRow[];
  questDone: number;
}

export function computeQuestData(): QuestData {
  const drunkArr = BU.tastedList(); // 실제 시음 레코드
  const drunkByCtry = BU.drunkByCountry(); // {iso: 시음 수}
  const drunkCtry = Object.keys(drunkByCtry);
  const catCnt: Partial<Record<Cat, number>> = {};
  const clCnt: Record<string, number> = {};
  drunkArr.forEach((r) => {
    catCnt[r.cat] = (catCnt[r.cat] || 0) + 1;
    clCnt[r.cl] = (clCnt[r.cl] || 0) + 1;
  });
  const abv55 = drunkArr.filter((r) => (r.abv ?? 0) >= 55).length;
  const maxPerCountry = drunkCtry.reduce((m, k) => Math.max(m, drunkByCtry[k]), 0);

  interface Def { name: string; ic: string; d: string; cur: number; max: number; action: QuestAction }
  const QDEF: Def[] = [
    { name: tr('First Light', '첫 번째 별'), ic: 'news', d: tr('Record your first bottle — scan a label or look it up in Discover', '첫 바틀을 기록하세요 — 라벨을 스캔하거나 탐색 탭에서'), cur: Math.min(drunkArr.length, 1), max: 1, action: 'scan' },
    { name: tr('World Explorer', '세계 탐험가'), ic: 'globe', d: tr('Taste bottles from 6 countries — nations turn green on the globe', '6개국의 바틀을 시음하세요 — 지구본에서 나라가 초록색으로 바뀌어요'), cur: Math.min(drunkCtry.length, 6), max: 6, action: 'globe' },
    { name: tr('Flavor Spectrum', '향미 스펙트럼'), ic: 'plates', d: tr('Explore all four categories: sake, wine, beer, whisky', '사케, 와인, 맥주, 위스키 네 주종을 모두 시음하세요'), cur: Object.keys(catCnt).length, max: 4, action: 'globe' },
    { name: tr('Sherry Pilgrim', '셰리 순례자'), ic: 'barrel', d: tr('Taste 5 sherry-cask bottles', '셰리 캐스크 바틀 5개를 시음하세요'), cur: Math.min(clCnt.sherry || 0, 5), max: 5, action: 'globe' },
    { name: tr('Peat Hunter', '피트 헌터'), ic: 'flame', d: tr('Taste 3 peated · smoky bottles', '피트 · 스모키 바틀 3개를 시음하세요'), cur: Math.min(clCnt.peat || 0, 3), max: 3, action: 'globe' },
    { name: tr('High Proof', '하이 프루프'), ic: 'gauge', d: tr('Taste 3 high-proof bottles at 55%+', '도수 55% 이상 바틀 3개를 시음하세요'), cur: Math.min(abv55, 3), max: 3, action: 'globe' },
    { name: tr('Regional Explorer', '지역 탐험가'), ic: 'flag', d: tr('Taste 10 bottles from one country', '한 나라의 바틀 10개를 시음하세요'), cur: Math.min(maxPerCountry, 10), max: 10, action: 'globe' },
  ];
  const quests = QDEF.map((q): QuestRow => {
    const done = q.cur >= q.max;
    return { ...q, done, pct: Math.round((q.cur / q.max) * 100), action: done ? null : q.action };
  });
  return { drunkArr, drunkCtry, catCnt, clCnt, quests, questDone: quests.filter((q) => q.done).length };
}

// ── 이번 주에 권하는 술 ──
// 향미 계열이 속한 주종 — 여기 없는 계열(셰리·피트·럼 등)은 위스키·증류주
const CL_CAT: Record<string, Cat> = {
  belgian: 'beer', hoppy: 'beer', stout: 'beer', lager: 'beer', ginjo: 'sake', junmai: 'sake', white: 'wine', red: 'wine', spark: 'wine',
};
// 권하는 향미 계열과, 술 이름처럼 짧게 부르는 이름 — 계열 이름("화이트 · 미네랄")만으로는 무엇을 마시면 되는지 알기 어렵다.
// 럼·진 같은 증류주는 앱이 이름을 아는 술이 거의 없어 권하지 않는다(무엇을 마시면 되는지 보여 줄 수 없다)
const FAMILY: Record<string, [string, string]> = {
  sherry: ['Sherried whisky', '셰리 위스키'], peat: ['Smoky whisky', '피트 위스키'], light: ['Light whisky', '가벼운 위스키'], bourbon: ['Bourbon', '버번'],
  belgian: ['Belgian beer', '벨기에 맥주'], hoppy: ['IPA', 'IPA 맥주'], stout: ['Stout', '흑맥주'], lager: ['Lager', '라거 맥주'],
  ginjo: ['Ginjo sake', '긴조 사케'], junmai: ['Junmai sake', '준마이 사케'], white: ['White wine', '화이트 와인'], red: ['Red wine', '레드 와인'], spark: ['Sparkling wine', '스파클링 와인'],
};
export const WEEK_FAMILIES = Object.keys(BU.clusters).filter((cl) => cl in FAMILY);

// 주 번호로 돌아가며 고르고, 이번 주(월~일)에 시음한 레코드(at 타임스탬프)만 센다
export function weekPicks(now = new Date()): WeekPick[] {
  const from = weekStart(now).getTime(), next = weekStart(now, 1).getTime(), week = weekIndex(now);
  const had = BU.tastedList().filter((r) => !!r.at && r.at >= from && r.at < next);
  const cl = WEEK_FAMILIES[week % WEEK_FAMILIES.length];
  // 향미 계열과 다른 주종을 골라 한 주에 두 가지를 권할 수 있게 한다
  const cats = (['sake', 'wine', 'beer', 'whisky'] as const).filter((c) => c !== (CL_CAT[cl] ?? 'whisky')), cat = cats[week % cats.length];
  return [
    { key: 'flavor', name: tr(...FAMILY[cl]), done: had.some((r) => r.cl === cl), cl },
    { key: 'category', name: BU.cats[cat].ko, done: had.some((r) => r.cat === cat), cat },
  ];
}
// 이번 주에 아직 마시지 않은 것 하나 — 하늘의 길잡이가 가끔 권한다
export const weekHint = (now?: Date): WeekPick | null => weekPicks(now).find((q) => !q.done) ?? null;
