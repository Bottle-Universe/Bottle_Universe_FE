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
import * as auth from '../auth';

export type Tab = 'scan' | 'universe' | 'quests' | 'acct';
export type UniMode = 'space' | 'globe';
export type CamErr = 'denied' | 'nocam' | 'busy' | 'unsupported' | null;

export interface FltState { cl: Record<string, true> | null; abvMin: number; abvMax: number }
// sub = 소셜 로그인 BU user UUID, provider = 로그인 수단 (db.ts 의 Profile 과 동일 스키마)
export interface Profile { name: string; email?: string; joined: number; ghost?: boolean; sub?: string; provider?: 'google' | 'kakao' }
export type SocialProvider = 'google' | 'kakao';
export type AuthView = 'login' | 'signup';
export type AuthBusy = SocialProvider | 'email' | null;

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
  authView: AuthView; // 계정 탭 비로그인 상태에서 Login/SignUp 중 어느 화면을 보여줄지
  authName: string; // 로그인=미사용, 회원가입/게스트=닉네임
  authEmail: string;
  authPassword: string;
  authPasswordConfirm: string; // 회원가입 전용
  authBusy: AuthBusy; // 진행 중인 로그인 수단(버튼 잠금)
  authError: string | null; // 마지막 로그인/세션 오류 메시지 (사용자 노출)
  authErrorCode: string | null; // authError 의 원인 코드 — 화면이 조건 분기(예: 인증메일 재발송 버튼)에 사용
  authNotice: string | null; // 오류 아님 — 가입 후 "인증 메일을 보냈습니다" 류 안내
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
  flt: { cl: null, abvMin: 0, abvMax: 70 }, // 70 = 도감 실데이터 최고 ABV(67.5%) 커버 (61로 잡으면 캐스크스트렝스 위스키 일부가 필터 켜자마자 사라짐)
  country: null, hintOn: false, profile: null,
  authView: 'login', authName: '', authEmail: '', authPassword: '', authPasswordConfirm: '',
  authBusy: null, authError: null, authErrorCode: null, authNotice: null,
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
  login: () => void; // 게스트(로컬 전용, 서버 미전송) 계정 — 오프라인/백엔드 미배포 상황의 데모 경로
  emailLogin: () => Promise<void>;
  emailSignup: () => Promise<void>;
  resendVerification: () => Promise<void>;
  socialLogin: (provider: SocialProvider) => Promise<void>; // Google/Kakao OAuth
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

  // 프로필 로드 — ① 저장된 소셜 세션 복구(+토큰 검증) ② 없으면 로컬 프로필 ③ 그것도 없으면 고스트 데모.
  useEffect(() => {
    let alive = true;
    // refresh 최종 실패로 세션이 끊기면 로컬 프로필도 비우고 안내 (문서 §8)
    auth.setForcedLogoutHandler(() => {
      db.clearProfile();
      set({ profile: null, authError: '세션이 만료되었습니다. 다시 로그인해 주세요.', authErrorCode: null });
    });
    (async () => {
      const stored = await db.getProfile().catch(() => null);
      try {
        const session = await auth.restoreSession();
        if (session) {
          let user = session.user;
          try { user = await auth.loadMe(); } catch { /* 오프라인 등 — 저장된 user 로 우선 진입 */ }
          if (!alive) return;
          const p = auth.toProfile(user, stored);
          p.provider = stored?.provider ?? p.provider;
          db.setProfile(p);
          set({ profile: p });
          return;
        }
      } catch { /* 세션 복구 실패 — 로컬 폴백 */ }
      if (!alive) return;
      set({ profile: stored && stored.name ? stored : GHOST });
    })();
    return () => { alive = false; auth.setForcedLogoutHandler(null); };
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

  // 게스트 — 서버로 전송되지 않는 로컬 전용 프로필. 닉네임을 안 적었으면 자동 생성해
  // 로그인 화면의 "Continue as guest" 를 원탭으로 동작시킨다(백엔드 미배포 상황의 폴백 경로).
  const login = useCallback(() => {
    const s = stRef.current;
    const name = s.authName.trim() || `Explorer ${Math.floor(1000 + Math.random() * 9000)}`;
    const p: Profile = { name, email: s.authEmail.trim() || undefined, joined: Date.now() };
    db.setProfile(p);
    set({
      profile: p, authName: '', authEmail: '', authPassword: '', authPasswordConfirm: '',
      authError: null, authErrorCode: null, authNotice: null,
    });
  }, [set]);

  // 이메일 로그인 (백엔드 로드맵 §3.2)
  const emailLogin = useCallback(async () => {
    const s = stRef.current;
    const email = s.authEmail.trim();
    const password = s.authPassword;
    if (!email || !password || s.authBusy) return;
    set({ authBusy: 'email', authError: null, authErrorCode: null });
    try {
      const session = await auth.emailLogin(email, password);
      const prev = await db.getProfile().catch(() => null);
      const p = auth.toProfile(session.user, prev);
      await db.setProfile(p);
      set({
        profile: p, authBusy: null, authError: null, authErrorCode: null, authNotice: null,
        authName: '', authEmail: '', authPassword: '', authPasswordConfirm: '',
      });
    } catch (e) {
      set({ authBusy: null, authError: auth.errorMessage(e), authErrorCode: auth.errorCode(e) });
    }
  }, [set]);

  // 이메일 가입 — 성공해도 로그인은 안 됨(이메일 인증 전, §3.2). 인증 메일 안내 후 로그인 화면으로 전환.
  const emailSignup = useCallback(async () => {
    const s = stRef.current;
    const nickname = s.authName.trim();
    const email = s.authEmail.trim();
    const password = s.authPassword;
    if (!nickname || !email || !password || s.authBusy) return;
    if (password !== s.authPasswordConfirm) {
      set({ authError: '비밀번호가 일치하지 않습니다.', authErrorCode: null });
      return;
    }
    set({ authBusy: 'email', authError: null, authErrorCode: null });
    try {
      await auth.emailSignup({ email, password, nickname });
      set({
        authBusy: null, authError: null, authErrorCode: null, authView: 'login',
        authNotice: `${email} 로 인증 메일을 보냈습니다. 메일함을 확인한 뒤 로그인해 주세요.`,
        authPassword: '', authPasswordConfirm: '',
      });
    } catch (e) {
      set({ authBusy: null, authError: auth.errorMessage(e), authErrorCode: auth.errorCode(e) });
    }
  }, [set]);

  // 인증 메일 재발송 — 로그인 시도가 email_not_verified 로 막혔을 때 사용
  const resendVerification = useCallback(async () => {
    const s = stRef.current;
    const email = s.authEmail.trim();
    if (!email || s.authBusy) return;
    set({ authBusy: 'email', authError: null });
    try {
      await auth.resendVerification(email);
      set({ authBusy: null, authError: null, authErrorCode: null, authNotice: `${email} 로 인증 메일을 다시 보냈습니다.` });
    } catch (e) {
      set({ authBusy: null, authError: auth.errorMessage(e), authErrorCode: auth.errorCode(e) });
    }
  }, [set]);

  // Google/Kakao OAuth — 브라우저에서 code 받기 → 백엔드 교환 → 세션 저장 → 프로필 반영 (문서 §2·§4·§5)
  // 회원가입 화면(authView='signup')에서 눌렀으면 입력해 둔 닉네임을 신규가입용으로 함께 보낸다(로드맵 §3.3).
  const socialLogin = useCallback(async (provider: SocialProvider) => {
    if (stRef.current.authBusy) return;
    set({ authBusy: provider, authError: null, authErrorCode: null });
    try {
      const s = stRef.current;
      const nickname = s.authView === 'signup' ? s.authName.trim() || undefined : undefined;
      const session = await auth.socialLogin(provider, nickname);
      const prev = await db.getProfile().catch(() => null);
      const p = auth.toProfile(session.user, prev);
      p.provider = provider;
      await db.setProfile(p);
      set({
        profile: p, authBusy: null, authError: null, authErrorCode: null, authNotice: null,
        authName: '', authEmail: '', authPassword: '', authPasswordConfirm: '',
      });
    } catch (e) {
      // 사용자가 취소한 경우엔 오류 문구를 띄우지 않는다
      const code = auth.errorCode(e);
      const cancelled = code === 'cancelled';
      set({ authBusy: null, authError: cancelled ? null : auth.errorMessage(e), authErrorCode: cancelled ? null : code });
    }
  }, [set]);

  const logout = useCallback(() => {
    // 서버 refresh 폐기(실패 무시) + 기기 토큰 제거 (문서 §7·§9.9)
    auth.logout().catch(() => { /* 로컬 정리는 auth.logout 내부에서 보장 */ });
    db.clearProfile();
    // 시음 기록은 계정 전환 effect가 새 계정(anon) 기준으로 재로드 — 별자리·지구본 초기화
    set({
      profile: null, authView: 'login', authName: '', authEmail: '', authPassword: '', authPasswordConfirm: '',
      authError: null, authErrorCode: null, authNotice: null,
    });
  }, [set]);

  const mode: UniMode = st.uniMode || 'space';
  const dark = mode === 'space';

  const value = useMemo<StoreValue>(
    () => ({
      st, set, startScan, pickCandidate, closeScanResult, scanManualSearch, scanWebSearch, registerManual,
      goBottle, markTasted, login, emailLogin, emailSignup, resendVerification, socialLogin, logout, mode, dark,
    }),
    [
      st, set, startScan, pickCandidate, closeScanResult, scanManualSearch, scanWebSearch, registerManual,
      goBottle, markTasted, login, emailLogin, emailSignup, resendVerification, socialLogin, logout, mode, dark,
    ],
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
