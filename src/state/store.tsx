// 전역 상태 스토어 — 레퍼런스(dc.html)의 상태 스키마를 그대로 유지
// 파생 데이터(과제 진행·취향 프로필·국가 통계)는 화면에서 BU.list × BU.drunk로 계산 — 별도 저장 금지
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { BU, TastedRecord, Cat } from '../data/bottles';
import { DogamBottle } from '../data/dogam';
import { bus, CountryInfo } from '../lib/events';
import { db, accountId } from '../data/db';
import { recognizeImage, recognizeText, recognizeExtract, Candidate, RecognitionResult } from '../scan/recognizer';
import { countryToIso } from '../scan/match';
import { clusterFor } from '../data/adapter';
import { track } from '../analytics/events';

export type Tab = 'scan' | 'universe' | 'quests' | 'acct';
export type UniMode = 'space' | 'globe';
export type CamErr = 'denied' | 'nocam' | 'busy' | 'unsupported' | null;

export interface FltState { cl: Record<string, true> | null; abvMin: number; abvMax: number }
export interface Profile { name: string; email?: string; joined: number; ghost?: boolean }

export interface BUState {
  tab: Tab;
  page: null | 'detail' | 'insights' | 'report' | 'reco'; // report=U1 취향 리포트, reco=U2 추천, insights=관리자 콘솔 (풀스크린 push)
  scanning: boolean;
  step: number; // 0-3 스캔 진행
  sel: string | null; // 우주에서 선택된 바틀
  focus: string | null; // 카메라 포커스 대상
  detailId: string;
  detailBottle: (DogamBottle & { iso: string }) | null; // 도감 시트에서 탭한 바틀 (미시음 상세 접속용)
  backTo: null;
  cats: Record<'sake' | 'wine' | 'beer' | 'whisky', boolean>;
  photo: string | null; // 업로드 사진 uri
  camOn: boolean;
  camErr: CamErr;
  capture: string | null; // 스캔 크롭 uri
  hasScan: boolean;
  registered: string[]; // 이번 세션 등록 바틀
  scanResultOn: boolean; // 스캔 결과 팝업 (후보 확인)
  scanResult: RecognitionResult | null; // 인식 결과
  uniMode: UniMode | null; // null = 기본 space
  searchOn: boolean;
  q: string;
  filterOn: boolean;
  flt: FltState;
  country: CountryInfo | null; // 지구본 선택 국가
  hintOn: boolean; // ??? 라벨 힌트
  profile: Profile | null;
  authName: string;
  authEmail: string;
  dataVersion: number; // BU.drunk/list 변경 시 증가 — 파생 뷰 리렌더 트리거
  introOn: boolean; // 앱 첫 진입 랜딩(로고) 오버레이 — 시작 버튼으로 닫힘
}

const initial: BUState = {
  tab: 'scan', page: null, scanning: false, step: 0, sel: null, focus: null,
  detailId: 'kv-vinho', detailBottle: null, backTo: null,
  cats: { sake: true, wine: true, beer: true, whisky: true },
  photo: null, camOn: false, camErr: null, capture: null,
  hasScan: false, registered: [], scanResultOn: false, scanResult: null, uniMode: null,
  searchOn: false, q: '', filterOn: false,
  flt: { cl: null, abvMin: 0, abvMax: 61 },
  country: null, hintOn: false, profile: null, authName: '', authEmail: '',
  dataVersion: 0, introOn: true,
};

const GHOST: Profile = { name: 'Ghost Explorer', email: 'ghost@bottleuniverse.demo', joined: new Date(2026, 2, 14).getTime(), ghost: true };

// VLM 카테고리(한글) → 주종 키 (직접 등록 시 사용)
const CAT_KEY: Record<string, Cat> = { 위스키: 'whisky', 증류주: 'whisky', 와인: 'wine', 맥주: 'beer', 사케: 'sake' };

type Setter = (patch: Partial<BUState> | ((s: BUState) => Partial<BUState>)) => void;

interface StoreValue {
  st: BUState;
  set: Setter;
  startScan: (imageBase64: string | null, captureUri: string | null) => void; // 촬영→인식→후보
  pickCandidate: (c: Candidate) => void; // 후보 확정 → 시음 등록
  closeScanResult: () => void;
  scanManualSearch: (text: string) => void; // 결과 팝업 내 이름 재검색
  scanWebSearch: () => void; // 읽은 라벨로 웹 검색 재조회(폴백)
  registerManual: () => void; // 데이터셋/웹에 없을 때 읽은 라벨로 직접 등록
  goBottle: (id: string) => void; // 우주 탭 이동 + 포커스 + 파동
  markTasted: (rec: TastedRecord) => void; // 도감에서 바틀 시음 기록
  login: () => void;
  logout: () => void;
  mode: UniMode; // uniMode ?? 'space'
  dark: boolean; // mode === 'space'
}

const Ctx = createContext<StoreValue | null>(null);

export const SCAN_SPEED = 1; // 레퍼런스 scanSpeed 배속

export function BUProvider({ children }: { children: React.ReactNode }) {
  const [st, setSt] = useState<BUState>(initial);
  const stRef = useRef(st);
  stRef.current = st;
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const set: Setter = useCallback((patch) => {
    setSt((s) => ({ ...s, ...(typeof patch === 'function' ? patch(s) : patch) }));
  }, []);

  // 3D → UI 이벤트 브리지
  useEffect(() => {
    const off1 = bus.on('bottle-select', ({ id }) => {
      const s = stRef.current;
      if (s.tab === 'universe' && !s.page) set({ sel: id, focus: null, searchOn: false, filterOn: false, hintOn: false });
    });
    const off2 = bus.on('bu-country', (c) => {
      const s = stRef.current;
      const mode = s.uniMode || 'space';
      if (!c && mode === 'globe') set({ country: null, sel: null, focus: null, hintOn: false });
      else { if (c) track('country_open', { iso: c.id }); set({ country: c }); }
    });
    return () => { off1(); off2(); };
  }, [set]);

  // 프로필 로드 — 저장된 프로필이 없으면 고스트 데모 계정 자동 로그인
  useEffect(() => {
    db.getProfile()
      .then((p) => set({ profile: p && p.name ? p : GHOST }))
      .catch(() => set({ profile: GHOST }));
  }, [set]);

  // 계정별 시음 기록 로드 — 계정이 바뀌면 그 계정의 기록으로 교체(첫 접속=빈 기록→별자리·지구본 텅 빔)
  const acct = accountId(st.profile);
  useEffect(() => {
    let alive = true;
    db.getTasted(acct).then((recs) => {
      if (!alive) return;
      BU.resetTasted(recs);
      bus.emit('bu-data-updated');
      set((s) => ({ dataVersion: s.dataVersion + 1 }));
    });
    return () => { alive = false; };
  }, [acct, set]);

  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);

  // 상세 열람 계측 — page='detail' 진입 시 1회(같은 바틀 반복 제외)
  const lastDetail = useRef('');
  useEffect(() => {
    if (st.page === 'detail' && st.detailId && st.detailId !== lastDetail.current) {
      lastDetail.current = st.detailId;
      const b = BU.resolve(st.detailId);
      track('detail_view', { id: st.detailId, cat: b?.cat, dataset: b?.src === 'dataset' });
    }
    if (st.page !== 'detail') lastDetail.current = '';
  }, [st.page, st.detailId]);

  // 도감/스캔에서 바틀 시음 기록 — 지구본 진행률·별자리·과제에 반영, 계정별 영구 저장
  const markTasted = useCallback((rec: TastedRecord) => {
    if (BU.drunk.has(rec.id)) return;
    const withTime: TastedRecord = { ...rec, at: rec.at ?? Date.now() };
    BU.addTastedRec(withTime);
    db.addTasted(accountId(stRef.current.profile), withTime);
    track('register', { id: rec.id, cat: rec.cat, iso: rec.iso, cl: rec.cl });
    bus.emit('bu-data-updated');
    setTimeout(() => bus.emit('bu-pulse', { id: withTime.id }), 200);
    set((s) => ({ dataVersion: s.dataVersion + 1 }));
  }, [set]);

  // 촬영 → 인식(VLM) → 후보 확인 팝업. 3단계 진행 애니메이션과 인식을 병렬로 돌려 최소 시간 뒤 결과.
  const startScan = useCallback((imageBase64: string | null, captureUri: string | null) => {
    if (stRef.current.scanning) return;
    track('scan_start', { hasImage: !!imageBase64 });
    const u = 950 / SCAN_SPEED;
    set({ scanning: true, step: 0, capture: captureUri, scanResult: null, scanResultOn: false });
    timers.current = [
      setTimeout(() => set({ step: 1 }), u * 0.9),
      setTimeout(() => set({ step: 2 }), u * 1.9),
    ];
    const minDelay = new Promise<void>((r) => setTimeout(r, u * 2.6));
    Promise.all([recognizeImage(imageBase64), minDelay]).then(([result]) => {
      timers.current.forEach(clearTimeout);
      const outcome = result.candidates.length ? 'recognized' : result.error === 'NO_IMAGE' ? 'no_image' : result.error ? 'error' : 'no_match';
      track('scan_result', { outcome, path: result.source, candidates: result.candidates.length, confidence: result.extract?.confidence ?? null });
      set({ scanning: false, step: 0, scanResult: result, scanResultOn: true });
    });
  }, [set]);

  // 후보 확정 → 시음 등록 + 별자리로 이동
  const pickCandidate = useCallback((c: Candidate) => {
    // CSV 실데이터(주종_원문·지역·설명·출처)를 레코드에 저장 → 상세를 샤드 재로드 없이 바로 표시
    markTasted({
      id: c.id, iso: c.iso, cat: c.cat, cl: c.cl, abv: c.abv, n: c.n, at: Date.now(),
      sub: c.sub, rg: c.rg, desc: c.desc, src: c.src, fpos: c.fpos, radar: c.radar,
    });
    set((s) => ({
      // 이미 시음한 바틀이면 재등록 대신 그 별로 카메라를 포커스해 '보기'로 동작
      scanResultOn: false, tab: 'universe', uniMode: 'space', sel: c.id, focus: c.id, hasScan: true,
      registered: s.registered.indexOf(c.id) < 0 ? s.registered.concat(c.id) : s.registered,
    }));
  }, [set, markTasted]);

  const closeScanResult = useCallback(() => set({ scanResultOn: false }), [set]);

  // 결과 팝업 내 이름 재검색 (국가 무관 — 백엔드 /lookup 전역 조회)
  const scanManualSearch = useCallback((text: string) => {
    const iso = stRef.current.scanResult?.iso ?? null;
    recognizeText(text, iso).then((r) => {
      set((s) => ({ scanResult: s.scanResult ? { ...s.scanResult, candidates: r.candidates, source: 'manual' } : r }));
    });
  }, [set]);

  // "웹에서 찾기" — 읽은 라벨 전체를 재조회. 로컬 미스면 백엔드가 웹 폴백을 자동 실행해
  // 데이터셋에 없는 술도 찾아 후보로 채운다(enricher 켜져 있을 때).
  const scanWebSearch = useCallback(() => {
    const ex = stRef.current.scanResult?.extract;
    recognizeExtract(ex).then((res) => {
      set((s) => ({ scanResult: s.scanResult
        ? { ...s.scanResult, candidates: res.candidates, iso: res.iso ?? s.scanResult.iso, source: 'manual' }
        : res }));
    });
  }, [set]);

  // "직접 추가" — 데이터셋/웹에 없을 때 읽은 라벨 그대로 등록. 향미 좌표는 없으니 계열 중심 폴백.
  const registerManual = useCallback(() => {
    const ex = stRef.current.scanResult?.extract;
    if (!ex) return;
    const name = [ex.brand, ex.name].filter(Boolean).join(' ').trim() || ex.category || 'Manually added bottle';
    const cat: Cat = (ex.category && CAT_KEY[ex.category.trim()]) || 'whisky';
    const cl = clusterFor(cat, [ex.name, ex.brand, ex.category].filter(Boolean).join(' '));
    const iso = countryToIso(ex.country);
    const slug = name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9가-힣-]/g, '').slice(0, 48) || String(Date.now());
    const id = 'user:' + slug;
    markTasted({ id, iso, cat, cl, abv: ex.abv ?? null, n: name, at: Date.now() });
    set((s) => ({
      scanResultOn: false, tab: 'universe', uniMode: 'space', sel: id, focus: id, hasScan: true,
      registered: s.registered.indexOf(id) < 0 ? s.registered.concat(id) : s.registered,
    }));
  }, [set, markTasted]);

  const goBottle = useCallback((id: string) => {
    set({ tab: 'universe', sel: id, focus: id, page: null, searchOn: false, q: '' });
    setTimeout(() => bus.emit('bu-pulse', { id }), 350);
  }, [set]);

  const login = useCallback(() => {
    const s = stRef.current;
    const name = s.authName.trim();
    if (!name) return;
    const p: Profile = { name, email: s.authEmail.trim(), joined: Date.now() };
    db.setProfile(p);
    set({ profile: p, authName: '', authEmail: '' });
  }, [set]);

  const logout = useCallback(() => {
    db.clearProfile();
    // 시음 기록은 계정 전환 effect가 새 계정(anon) 기준으로 재로드 — 별자리·지구본 초기화
    set({ profile: null, authName: '', authEmail: '' });
  }, [set]);

  const mode: UniMode = st.uniMode || 'space';
  const dark = mode === 'space';

  const value = useMemo<StoreValue>(
    () => ({ st, set, startScan, pickCandidate, closeScanResult, scanManualSearch, scanWebSearch, registerManual, goBottle, markTasted, login, logout, mode, dark }),
    [st, set, startScan, pickCandidate, closeScanResult, scanManualSearch, scanWebSearch, registerManual, goBottle, markTasted, login, logout, mode, dark],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useBU(): StoreValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useBU must be used within BUProvider');
  return v;
}

// 공용 파생 헬퍼 — 여러 화면에서 반복되는 계산
export const isDrunk = (id: string) => BU.drunk.has(id);
export const deltaF = (v: number) => (v >= 0 ? '▲ ' : '▼ ') + Math.abs(v).toFixed(1) + '%';
