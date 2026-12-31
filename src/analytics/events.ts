// events.ts — 이벤트 계측 레이어 ("계측 우선"). 사용자 행동을 타입 이벤트로 기록.
// 지금은 storage 추상화(로컬)에 append. 백엔드 승격 시 flush 대상만 교체하면 됨(개인↔집계 분리는 백엔드에서).
// 관리자 인사이트 콘솔(InsightsScreen)이 이 로그를 읽어 집계(analytics/insights.ts)한다.
import { storage } from '../data/storage';

// 요구명세 이벤트 스키마의 축소판 — MVP에서 실제로 계측 가능한 것들.
export type EventType =
  | 'scan_start'    // 셔터/스캔 시작
  | 'scan_result'   // 인식 결과 { outcome, path, candidates, confidence } — 사용자가 취소하면 outcome=cancelled 만
  | 'register'      // 시음 등록 { id, cat, iso, cl }
  | 'unregister'    // 시음 취소 { id }
  | 'like'          // 마신 술의 좋아요 { id, on, from: card|detail|atlas } — on = 켰는지 껐는지, card = 우주의 별 카드, atlas = 기록 탭(도감의 사진과 달력의 목록)
  | 'detail_view'   // 바틀 상세 열람 { id, cat, dataset }
  | 'country_open'  // 지구본 국가 도감 열람 { iso }
  | 'reco'          // U2 추천 상호작용 { kind: impression|tap|like|dislike, id, cl, by? } (like = 추천한 술을 관심에 담음, dislike = 추천에서 뺌, by = 어느 추천인지: 드신 술과 비슷해서 drunk·고른 맛이 나서 taste·아직 아무것도 몰라서 first·길잡이가 이번 주에 권해서 week) · 길잡이 별 { kind: guide_open|guide_tap|guide_detail|guide_tasted, id }
                    // 탐색 탭 { kind: list_open|list_tab|list_more|list_tap, first?, view?, by?, id? } (list_open = 하늘의 길잡이를 눌러 엶, first = 온보딩 뒤 처음 엶, list_more = 묶음을 펼침, view = 추천 pick·입문 basic·이름 검색 name·길잡이가 권한 이번 주의 술 flavor|category)
  | 'onboarding'    // 가입 직후 온보딩 { step: ask|skip · 떠오르는 잔 pick|birth|near · 맛 고르기 taste, again? · 끝 done, from? } — 어디까지 갔는지. again = 나중에 맛을 다시 고름, done 의 from: 'taste' = 맛을 고르고 내 우주로 들어감
  | 'search'        // 검색 { qlen, found? } — found = 이름으로 찾기에서 나온 바틀 수
  | 'tab';          // 탭 전환 { tab }

export interface AnalyticsEvent { t: EventType; at: number; [k: string]: unknown }

const KEY = 'bu:events';
const CAP = 4000; // 로컬 링버퍼 상한(오래된 것부터 폐기)
let buf: AnalyticsEvent[] = [];
let loaded = false;
let saveTimer: ReturnType<typeof setTimeout> | null = null;

async function ensure(): Promise<void> {
  if (loaded) return;
  try { const raw = await storage.getItem(KEY); const a = raw ? JSON.parse(raw) : []; buf = Array.isArray(a) ? a : []; } catch { buf = []; }
  loaded = true;
}
function scheduleSave(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { storage.setItem(KEY, JSON.stringify(buf.slice(-CAP))).catch(() => { /* noop */ }); }, 400);
}

// 이벤트 1건 기록 — fire-and-forget (호출부에서 await 불필요).
export function track(t: EventType, props?: Record<string, unknown>): void {
  void (async () => {
    await ensure();
    buf.push({ t, at: Date.now(), ...(props || {}) });
    if (buf.length > CAP) buf = buf.slice(-CAP);
    scheduleSave();
  })();
}

export async function readEvents(): Promise<AnalyticsEvent[]> { await ensure(); return buf.slice(); }
export async function clearEvents(opts?: { strict?: boolean }): Promise<void> {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  buf = [];
  loaded = true;
  if (opts?.strict) {
    await storage.removeItem(KEY);
    return;
  }
  try { await storage.removeItem(KEY); } catch { /* noop */ }
}

// 데모용 샘플 이벤트 생성 — 콘솔에 보여줄 데이터가 없을 때 현실적인 퍼널/믹스를 시딩.
// (결정적 의사난수 — 스캔 성공/실패·주종·국가 분포가 자연스럽게 나오도록)
export async function seedSampleEvents(days = 14, scansPerDay = 18): Promise<void> {
  await ensure();
  const CATS = ['whisky', 'wine', 'beer', 'sake'];
  const CATW = [0.42, 0.34, 0.16, 0.08]; // 주종 비중
  const ISOS = ['840', '250', '380', '826', '392', '724', '036', '152', '620', '032'];
  const CLS: Record<string, string[]> = {
    whisky: ['sherry', 'peat', 'bourbon', 'light'], wine: ['red', 'white', 'spark'],
    beer: ['hoppy', 'stout', 'belgian', 'lager'], sake: ['ginjo', 'junmai'],
  };
  let seed = 20260725;
  const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
  const pick = <T,>(arr: T[], w?: number[]): T => {
    if (!w) return arr[Math.floor(rnd() * arr.length)];
    let r = rnd(), i = 0; while (i < w.length - 1 && (r -= w[i]) > 0) i++; return arr[i];
  };
  const now = Date.now();
  const evs: AnalyticsEvent[] = [];
  for (let d = days - 1; d >= 0; d--) {
    const base = now - d * 86400000;
    const nScans = Math.round(scansPerDay * (0.6 + rnd() * 0.8));
    for (let s = 0; s < nScans; s++) {
      const at = base + Math.floor(rnd() * 86400000);
      const cat = pick(CATS, CATW);
      const iso = pick(ISOS);
      const cl = pick(CLS[cat]);
      const usedVlm = rnd() < 0.82;
      evs.push({ t: 'scan_start', at });
      const conf = usedVlm ? +(0.6 + rnd() * 0.4).toFixed(2) : +(0.4 + rnd() * 0.4).toFixed(2);
      const recognized = rnd() < (usedVlm ? 0.86 : 0.55);
      evs.push({ t: 'scan_result', at: at + 1500, outcome: recognized ? 'recognized' : 'no_match', path: usedVlm ? 'vlm' : 'manual', candidates: recognized ? 1 + Math.floor(rnd() * 4) : 0, confidence: conf });
      if (recognized && rnd() < 0.78) {
        const id = `${cat}_${1000 + Math.floor(rnd() * 8000)}`;
        evs.push({ t: 'register', at: at + 3000, id, cat, iso, cl });
        if (rnd() < 0.5) evs.push({ t: 'detail_view', at: at + 4000, id, cat, dataset: true });
        if (rnd() < 0.35) evs.push({ t: 'country_open', at: at + 5000, iso });
      }
    }
  }
  buf = buf.concat(evs).sort((a, b) => a.at - b.at).slice(-CAP);
  try { await storage.setItem(KEY, JSON.stringify(buf)); } catch { /* noop */ }
}
