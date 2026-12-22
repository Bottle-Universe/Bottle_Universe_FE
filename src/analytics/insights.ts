// insights.ts — 이벤트 로그 → 관리자 콘솔 집계 지표. (A1 커버리지 · A3 믹스 · A4 퍼널 · A5-lite 경로/비용)
// 개인 식별 없이 집계만 산출(콘솔은 이 결과만 소비). 백엔드 승격 시 이 계산을 일별 배치+k-익명으로 이관.
import type { AnalyticsEvent } from './events';
import { BU, type Cat } from '../data/bottles';
import { countryName } from '../data/dogam';
import { tr } from '../i18n';
import { atlasIndex } from '../data/atlas';

export interface FunnelStep { key: string; label: string; count: number; pct: number } // pct = 직전 단계 대비
export interface MixItem { key: string; label: string; count: number; color: string }
export interface DayBucket { key: string; label: string; count: number }
export interface Insights {
  totalEvents: number;
  kpis: { scans: number; recognizeRate: number; registers: number; countries: number };
  funnel: FunnelStep[];
  catMix: MixItem[];
  countryTop: MixItem[];
  clusterMix: MixItem[];
  path: { vlm: number; manual: number; recognized: number; noMatch: number; avgConf: number };
  activity: DayBucket[];
  coverage: { countries: number; countryTotal: number; cats: number; catTotal: number };
}

const CAT_COLOR: Record<string, string> = { sake: '#0088b0', wine: '#d6006c', beer: '#cf9e00', whisky: '#8a4517' };
const NEUTRAL = '#6f6b69';

function dayKey(ms: number): string { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }
function dayLabel(ms: number): string { const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()}`; }

export function computeInsights(events: AnalyticsEvent[]): Insights {
  const scanStart = events.filter((e) => e.t === 'scan_start');
  const results = events.filter((e) => e.t === 'scan_result' && e.outcome !== 'cancelled');
  const cancels = events.filter((e) => e.t === 'scan_result' && e.outcome === 'cancelled');
  const recognized = results.filter((e) => e.outcome === 'recognized');
  const registers = events.filter((e) => e.t === 'register');

  // 사용자가 취소한 스캔은 인식 실패가 아니므로 인식률·퍼널·일별 활동에서 뺀다
  const scans = Math.max(0, scanStart.length - cancels.length) || results.length;
  const recRate = scans ? recognized.length / scans : 0;

  // A4 퍼널 — 스캔 → 인식 → 등록 (각 단계 직전 대비 전환율)
  const fCounts = [scans, recognized.length, registers.length];
  const funnel: FunnelStep[] = [tr('Scan', '스캔'), tr('Recognize', '인식'), tr('Register', '등록')].map((label, i) => ({
    key: ['scan', 'recognize', 'register'][i], label,
    count: fCounts[i], pct: i === 0 ? 1 : (fCounts[i - 1] ? fCounts[i] / fCounts[i - 1] : 0),
  }));

  // A3 믹스 — 등록 이벤트 기준 주종/국가/향미계열 분포
  const byKey = (evs: AnalyticsEvent[], field: string) => {
    const m: Record<string, number> = {};
    evs.forEach((e) => { const k = String(e[field] ?? ''); if (k) m[k] = (m[k] || 0) + 1; });
    return m;
  };
  const catCnt = byKey(registers, 'cat');
  const catMix: MixItem[] = (['whisky', 'wine', 'beer', 'sake'] as Cat[])
    .map((c) => ({ key: c, label: BU.cats[c as Cat].ko, count: catCnt[c] || 0, color: CAT_COLOR[c] }))
    .filter((m) => m.count > 0);

  const isoCnt = byKey(registers, 'iso');
  const countryTop: MixItem[] = Object.entries(isoCnt)
    .sort((a, b) => b[1] - a[1]).slice(0, 6)
    .map(([iso, count]) => ({ key: iso, label: countryName(iso) || iso, count, color: '#0088b0' }));

  const clCnt = byKey(registers, 'cl');
  const clusterMix: MixItem[] = Object.entries(clCnt)
    .sort((a, b) => b[1] - a[1]).slice(0, 6)
    .map(([cl, count]) => ({ key: cl, label: (BU.clusters[cl] && BU.clusters[cl].ko) || cl, count, color: '#d6006c' }));

  // A5-lite — 인식 경로/신뢰도
  const vlm = results.filter((e) => e.path === 'vlm').length;
  const manual = results.filter((e) => e.path === 'manual').length;
  const confs = results.map((e) => (typeof e.confidence === 'number' ? (e.confidence as number) : NaN)).filter((x) => !isNaN(x));
  const avgConf = confs.length ? confs.reduce((s, x) => s + x, 0) / confs.length : 0;

  // 활동 — 최근 14일 일별 스캔 수
  const now = Date.now();
  const activity: DayBucket[] = [];
  const dayCount: Record<string, number> = {};
  scanStart.forEach((e) => { const k = dayKey(e.at); dayCount[k] = (dayCount[k] || 0) + 1; });
  cancels.forEach((e) => { const k = dayKey(e.at); dayCount[k] = Math.max(0, (dayCount[k] || 0) - 1); });
  for (let d = 13; d >= 0; d--) { const ms = now - d * 86400000; const k = dayKey(ms); activity.push({ key: k, label: dayLabel(ms), count: dayCount[k] || 0 }); }

  // A1 커버리지 — 탐험 국가/카테고리
  const isos = new Set(Object.keys(isoCnt));
  const cats = new Set(Object.keys(catCnt));

  return {
    totalEvents: events.length,
    kpis: { scans, recognizeRate: recRate, registers: registers.length, countries: isos.size },
    funnel, catMix, countryTop, clusterMix,
    path: { vlm, manual, recognized: recognized.length, noMatch: results.length - recognized.length, avgConf },
    activity,
    coverage: { countries: isos.size, countryTotal: atlasIndex().countryCount, cats: cats.size, catTotal: 4 },
  };
}
export { CAT_COLOR, NEUTRAL };
