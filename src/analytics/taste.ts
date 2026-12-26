// taste.ts — U1 취향 리포트 집계. 시음 레코드에서 취향 프로필(6축 레이더·믹스·변화·근거) 산출.
// 6축은 계열(cluster) → 근사 매핑으로 유도. 실 per-bottle 레이더 데이터셋이 오면 record.radar를 우선 사용.
import { BU } from '../data/bottles';
import type { TastedRecord, Cat } from '../data/bottles';
import { getLang, tr } from '../i18n';

// 향미 계열 → 6축 [과일, 꽃, 오크, 스파이스, 스모크, 단맛] 0~5 (근사)
const CL_RADAR: Record<string, number[]> = {
  sherry: [3, 1, 4, 2, 1, 4], peat: [1, 0, 2, 2, 5, 1], light: [3, 3, 2, 1, 1, 2], bourbon: [2, 1, 4, 3, 1, 3],
  belgian: [3, 2, 1, 3, 0, 2], hoppy: [2, 3, 1, 3, 0, 1], stout: [1, 0, 3, 2, 3, 3], ginjo: [4, 4, 0, 0, 0, 2],
  junmai: [2, 1, 1, 1, 0, 2], white: [3, 4, 1, 1, 0, 1], red: [3, 1, 3, 2, 0, 1], spark: [3, 4, 1, 1, 0, 3],
  lager: [1, 2, 1, 1, 0, 1], rum: [3, 1, 3, 2, 1, 4], gin: [1, 4, 0, 3, 0, 1], agave: [2, 1, 1, 3, 2, 2],
  vodka: [0, 0, 0, 0, 0, 0], liqueur: [2, 2, 1, 2, 0, 5], brandy: [3, 1, 3, 2, 1, 3],
};
export const RADAR_AXES = ['Fruit', 'Floral', 'Oak', 'Spice', 'Smoke', 'Sweet'];
const RADAR_AXES_KO = ['과일', '꽃', '오크', '스파이스', '스모크', '단맛'];
// 현재 언어의 6축 이름
export const radarAxes = (): string[] => (getLang() === 'ko' ? RADAR_AXES_KO : RADAR_AXES);
const CAT_COLOR: Record<string, string> = { sake: '#0088b0', wine: '#d6006c', beer: '#cf9e00', whisky: '#8a4517' };

export interface MixItem { key: string; label: string; count: number; color: string }
export interface TasteProfile {
  count: number;
  radar: number[] | null;
  topCatKo: string; topClKo: string; avgAbv: string; countries: number;
  catMix: MixItem[]; clMix: MixItem[];
  change: string | null;
  evidence: TastedRecord[];
}

// 개수가 가장 많은 항목의 표시 문구. 동점이면 한쪽만 고르지 않고 동점임을 드러낸다.
//   1위 단독: "Sherry cask" · 동점 2개: "Sherry cask & Peat · Smoky" · 3개 이상: "Sherry cask +3 tied"
// withCount=true 면 " · N bottles" 를 붙인다(Top category 표기).
export function topLabel(cnt: Record<string, number>, label: (key: string) => string, withCount = false): string {
  const entries = Object.entries(cnt).filter(([, n]) => n > 0);
  if (!entries.length) return '—';
  const max = Math.max(...entries.map(([, n]) => n));
  const tied = entries.filter(([, n]) => n === max).map(([k]) => label(k));
  const head = tied.length === 1 ? tied[0] : tied.length === 2 ? `${tied[0]} & ${tied[1]}` : tr(`${tied[0]} +${tied.length - 1} tied`, `${tied[0]} 외 ${tied.length - 1}개 동률`);
  return withCount
    ? `${head} · ` + tr(`${max} ${max === 1 ? 'bottle' : 'bottles'}${tied.length > 1 ? ' each' : ''}`, `${tied.length > 1 ? '각 ' : ''}${max}병`)
    : head;
}

// 술 하나의 6축 — 실제 데이터가 있으면 그것을, 없으면 계열의 근사값을 쓴다
export function radarOf(r: TastedRecord): number[] | null {
  if (r.radar && r.radar.length === 6) return r.radar;
  return CL_RADAR[r.cl] || null;
}

// 취향 변화 — 시간순 앞/뒤 절반의 대표 계열. 기록이 적어 견줄 수 없으면 null
export function tasteShift(records: TastedRecord[]): { early: string; recent: string } | null {
  const timed = records.filter((r) => r.at).sort((a, b) => (a.at as number) - (b.at as number));
  if (timed.length < 6) return null;
  const mid = Math.floor(timed.length / 2);
  const domCl = (arr: TastedRecord[]) => { const m: Record<string, number> = {}; arr.forEach((r) => { m[r.cl] = (m[r.cl] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1])[0]?.[0]; };
  return { early: domCl(timed.slice(0, mid)), recent: domCl(timed.slice(mid)) };
}

export function tasteProfile(records: TastedRecord[]): TasteProfile {
  const count = records.length;
  const catCnt: Record<string, number> = {}, clCnt: Record<string, number> = {}, isoSet = new Set<string>();
  records.forEach((r) => { catCnt[r.cat] = (catCnt[r.cat] || 0) + 1; clCnt[r.cl] = (clCnt[r.cl] || 0) + 1; if (r.iso) isoSet.add(r.iso); });

  // 6축 레이더 — 계열별 평균 (레코드에 radar 있으면 우선)
  let radar: number[] | null = null;
  if (count >= 3) {
    const sum = [0, 0, 0, 0, 0, 0]; let n = 0;
    records.forEach((r) => { const v = radarOf(r); if (v) { for (let i = 0; i < 6; i++) sum[i] += v[i]; n++; } });
    if (n) radar = sum.map((s) => +(s / n).toFixed(2));
  }

  const catMix: MixItem[] = (['whisky', 'wine', 'beer', 'sake'] as Cat[])
    .map((c) => ({ key: c, label: BU.cats[c].ko, count: catCnt[c] || 0, color: CAT_COLOR[c] })).filter((m) => m.count > 0);
  const clMix: MixItem[] = Object.entries(clCnt).sort((a, b) => b[1] - a[1]).slice(0, 6)
    .map(([cl, count]) => ({ key: cl, label: (BU.clusters[cl] && BU.clusters[cl].ko) || cl, count, color: '#d6006c' }));

  const withAbv = records.filter((r) => r.abv != null);
  const avgAbv = withAbv.length ? (withAbv.reduce((s, r) => s + (r.abv as number), 0) / withAbv.length).toFixed(1) + '%' : '—';

  let change: string | null = null;
  const shift = tasteShift(records);
  if (shift) {
    const { early, recent } = shift;
    const ko = (cl?: string) => (cl && BU.clusters[cl] ? BU.clusters[cl].ko : cl || '');
    change = early && recent && early !== recent
      ? tr(`Recently shifting toward “${ko(recent)}” (previously “${ko(early)}”)`, `최근 “${ko(recent)}” 쪽으로 옮겨 가는 중 (이전엔 “${ko(early)}”)`)
      : recent ? tr(`Your taste for “${ko(recent)}” is getting stronger`, `“${ko(recent)}” 취향이 더 뚜렷해지고 있어요`) : null;
  }

  const evidence = records.filter((r) => r.at).sort((a, b) => (b.at as number) - (a.at as number)).slice(0, 5);
  const topCatKo = topLabel(catCnt, (c) => BU.cats[c as Cat]?.ko || c, true);
  const topClKo = topLabel(clCnt, (cl) => (BU.clusters[cl] && BU.clusters[cl].ko) || cl);

  return { count, radar, topCatKo, topClKo, avgAbv, countries: isoSet.size, catMix, clMix, change, evidence };
}
