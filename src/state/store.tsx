// 전역 상태 스토어 — 레퍼런스(dc.html)의 상태 스키마를 그대로 유지
// 파생 데이터(과제 진행·취향 프로필·국가 통계)는 화면에서 BU.list × BU.drunk로 계산 — 별도 저장 금지
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { BU, TastedRecord, Cat } from '../data/bottles';
import { DogamBottle } from '../data/dogam';
import { readTastes } from '../data/tastes';
import type { Taste } from '../data/tastes';
import { bus, CountryInfo } from '../lib/events';
import { forgetPages } from '../lib/usePaged';
import { db, accountId } from '../data/db';
import type { Likes, WelcomeAt } from '../data/db';
import { recognizeImage, recognizeText, searchWeb, Candidate, RecognitionResult } from '../scan/recognizer';
import { countryToIso } from '../scan/match';
import { clusterFor } from '../data/adapter';
import { wineFamily } from '../data/wineFamily';
import { track } from '../analytics/events';
import * as auth from '../auth';
import { EMAIL_AUTH_ENABLED } from '../auth/features';
import * as collection from '../collection/api';
import { bundledNames, serverToDogam, serverToRecord } from '../collection/records';
import { clearAtlasListCache, refreshAtlas } from '../data/atlas';
import { clearFavorites, loadFavorites, retryFavorites } from '../collection/favorites';
import { clearRatings, loadRatings, retryRatings } from '../reviews/mine';
import { setAiConsentScope } from '../legal/aiConsent';
import { NO_PHOTO, closeAuthPatch, openAuthPatch, resetScanPatch } from './authNav';
import type { CropBox, Size } from '../scan/crop';
import { Leaving, motionReduced } from '../components/Motion';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';
import { tr } from '../i18n';

export type Tab = 'universe' | 'atlas' | 'scan' | 'find' | 'acct';
// 상세에서 돌아갈 수 있는 서브 화면
export type BackPage = 'insights' | 'scans';
const BACK_PAGES: BackPage[] = ['insights', 'scans'];
export const isBackPage = (p: unknown): p is BackPage => BACK_PAGES.includes(p as BackPage);
// 탭의 첫 화면 위에 여는 전체 목록 — 기록 탭의 마신 술 모두, 프로필 탭의 좋아요한 술·마셔 보고 싶어 담은 관심·내가 쓴 리뷰·배지
export type Shelf = 'book' | 'taste' | 'likes' | 'wants' | 'reviews' | 'badges';
export type UniMode = 'space' | 'globe';
export type CamErr = 'denied' | 'nocam' | 'busy' | 'unsupported' | null;

export interface FltState { cl: Record<string, true> | null; abvMin: number; abvMax: number }
// sub = 소셜 로그인 BU user UUID, provider = 로그인 수단 (db.ts 의 Profile 과 동일 스키마)
export interface Profile { name: string; email?: string; joined: number; ghost?: boolean; sub?: string; provider?: 'google' | 'kakao' | 'apple' }
export type SocialProvider = 'google' | 'kakao' | 'apple';
export type AuthView = 'login' | 'signup';
export type AuthBusy = SocialProvider | 'email' | null;
// 이메일 인증 링크(딥링크)를 열었을 때의 진행 상태 — 결과를 전체화면 오버레이로 보여준다.
export interface EmailVerifyState { status: 'verifying' | 'success' | 'error'; message: string | null }

export interface BUState {
  tab: Tab;
  page: null | 'detail' | 'insights' | 'scans' | 'settings' | 'auth' | 'recap'; // auth=로그인·회원가입 전용 화면, scans=스캔 기록, settings=설정, insights=관리자 콘솔, recap=내 우주 영상 (풀스크린 push)
  scanning: boolean;
  scanStartedAt: number; // 마지막 스캔을 시작한 시각(ms) — 탭을 오가도 지연 안내가 이어지게 한다
  sel: string | null; // 우주에서 선택된 바틀
  focus: string | null; // 카메라 포커스 대상
  detailId: string;
  detailBottle: (DogamBottle & { iso: string }) | null; // 도감 시트에서 탭한 바틀 (미시음 상세 접속용)
  detailNamed: string | null; // 이름을 이미 보여 준 곳(추천, 비슷한 바틀, 스캔 기록)에서 연 바틀 — 마시기 전이라도 상세에서 가리지 않는다. 이름을 ??? 로 가리는 나라별 도감에서 열면 null
  backTo: BackPage | null; // 상세를 닫으면 돌아갈 서브 화면(목록에서 열었을 때). null 이면 탭 화면으로
  cats: Record<'sake' | 'wine' | 'beer' | 'whisky', boolean>;
  photo: string | null; // 사진첩에서 고른 사진의 작업용 복사본 uri (자르기 전 원본 크기)
  photoOwner: { accountId: string; epoch: number } | null; // 업로드 사진을 고른 계정·세션 epoch
  photoSize: Size | null; // photo 의 픽셀 크기
  photoCrop: CropBox | null; // 스캔할 영역(비율). null 이면 사진 전체
  scanIntent: null | 'pick' | 'retry' | 'camera'; // 결과창에서 요청한 다음 동작 — 스캐너가 처리한 뒤 비운다(다른 사진 고르기·같은 영역 재시도·카메라 켜기)
  camOn: boolean;
  camErr: CamErr;
  capture: string | null; // 스캔 크롭 uri
  hasScan: boolean;
  birth: { id: string; first: boolean; guide?: boolean } | null; // guide = 길잡이 별에서 기록함(추천 자리의 빛이 날아가 별이 된다)
  scanResultOn: boolean; // 스캔 결과 팝업 (후보 확인)
  scanResult: RecognitionResult | null; // 인식 결과
  scanReady: boolean; // 다른 화면에 있는 동안 스캔이 끝남 — 결과창 대신 알림(ScanReadyToast)을 띄운다
  uniMode: UniMode | null; // null = 기본 space
  finding: null | 'name' | 'flavor' | 'category'; // 탐색 탭에서 열어 둔 것 — 이름 검색(스캔 화면의 '이름 검색'도 이것으로 바로 연다), 길잡이가 이번 주에 권한 향미·주종의 바틀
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
  authErrorSupport: boolean; // 현재 앱에서 쓸 수 없는 기존 로그인 수단 등 고객지원 페이지 열기 버튼 표시 여부
  authNotice: string | null; // 오류 아님 — 가입 후 "인증 메일을 보냈습니다" 류 안내
  socialNicknamePrompt: SocialProvider | null; // "Continue with ~" 가 신규 계정으로 판정되면(nickname_required) 그 provider — 닉네임 입력 화면 표시용
  emailVerify: EmailVerifyState | null; // 이메일 인증 딥링크 처리 중/결과 — null 이면 오버레이 숨김
  dataVersion: number; // BU.drunk/list 변경 시 증가 — 파생 뷰 리렌더 트리거
  introOn: boolean; // 앱 첫 진입 랜딩(로고) 오버레이 — 시작 버튼으로 닫힘
  authReady: boolean; // 시작 시 프로필(세션) 복구가 끝났는지 — 인트로가 로그인 여부를 판단하기 전까지 버튼을 숨긴다
  authReturn: { page: BUState['page']; backTo: BackPage | null } | null; // 로그인 화면을 닫으면 돌아갈 곳
  unconfirmedDeletionUserId: string | null; // 204 미확인 보류 탈퇴 계정(인트로·로그인 배너 표시용)
  accountDeleting: boolean; // 탈퇴/정리 진행 중 — 전체 화면 진행 오버레이로 다른 조작 차단(원칙 B)
  // 상세 화면을 열 때 리뷰로 바로 이동 — 'add' = 리뷰 작성 창 열기, 'view' = My review 위치로 스크롤.
  // 스캔 후 우주 화면 선택 카드의 리뷰 버튼이 설정하고, DetailScreen 이 처리한 뒤 비운다.
  reviewIntent: null | 'add' | 'view';
  // 가입 직후 온보딩. 'sea' = 별의 바다에서 좋아하는 맛 셋을 고르는 장면.
  // 닉네임을 정하는 화면(socialNicknamePrompt)도 같은 바다라 이어서 보인다. 신규 소셜 가입에서만 켜지고, 끝내기 전에 앱을 끄면 다음에 이어 간다.
  // 'taste' = 탐색 탭에서 연 맛 고르기 — 같은 바다의 맛 고르기 장면만 보여 준다.
  // 'gather' = 고른 맛 셋이 길잡이에게 모여드는 중 — 온보딩이면 우주 화면의 하늘로, 탐색 탭에서 열었으면 그 머리로. 다 모이면 null 이 된다.
  welcome: null | 'sea' | 'taste' | 'gather';
  newcomer: boolean; // 온보딩에서 맛을 고르고 들어와, 아직 길잡이를 눌러 추천을 보지 않았다 — 길잡이가 골라 둔 바틀이 있다고 말을 건다
  likes: Likes; // 좋아요한 술(마신 술만). 계정별로 이 기기에 저장
  liking: boolean; // 탐색 탭에서 연 '좋아요 고르기' — 기록 탭의 마신 술에서 좋아요를 여러 개 고르는 중. 기록 탭을 벗어나면 끝난다(set)
  shelf: Shelf | null; // 첫 화면에서 열어 둔 전체 목록이나 내 취향. null 이면 탭의 첫 화면. 그것이 있는 탭을 벗어나면 닫는다(set)
  tastes: Taste[]; // 좋아하는 맛 셋(고른 순서). 고르기 전에는 빈 배열. 계정별로 이 기기에 저장
  homing: boolean; // 길잡이가 탐색 탭에서 하늘로 돌아오는 중 — 두 탭을 바로 오갈 때만 켜지고(set), 다 돌아오면 ListBuddy 가 끈다
}

const initial: BUState = {
  tab: 'universe', page: null, scanning: false, scanStartedAt: 0, scanReady: false, sel: null, focus: null,
  detailId: 'whisky_wp_0281', detailBottle: null, detailNamed: null, backTo: null,
  cats: { sake: true, wine: true, beer: true, whisky: true },
  photo: null, photoOwner: null, photoSize: null, photoCrop: null, scanIntent: null, camOn: false, camErr: null, capture: null,
  hasScan: false, birth: null, scanResultOn: false, scanResult: null, uniMode: null, finding: null,
  searchOn: false, q: '', filterOn: false,
  flt: { cl: null, abvMin: 0, abvMax: 70 }, // 70 = 도감 실데이터 최고 ABV(67.5%) 커버 (61로 잡으면 캐스크스트렝스 위스키 일부가 필터 켜자마자 사라짐)
  country: null, hintOn: false, profile: null,
  authView: 'login', authName: '', authEmail: '', authPassword: '', authPasswordConfirm: '',
  authBusy: null, authError: null, authErrorCode: null, authErrorSupport: false, authNotice: null,
  socialNicknamePrompt: null, emailVerify: null,
  dataVersion: 0, introOn: true, authReady: false, authReturn: null, unconfirmedDeletionUserId: null, accountDeleting: false, reviewIntent: null, welcome: null, newcomer: false, likes: {}, liking: false, shelf: null, tastes: [], homing: false,
};

const GHOST: Profile = { name: 'Ghost Explorer', email: 'ghost@bottleuniverse.demo', joined: new Date(2026, 2, 14).getTime(), ghost: true };

// VLM 카테고리(한글) → 주종 키 (직접 등록 시 사용)
const CAT_KEY: Record<string, Cat> = { 위스키: 'whisky', 증류주: 'whisky', 와인: 'wine', 맥주: 'beer', 사케: 'sake' };

// 서버 보관함 동기화 대상 계정 — 지금의 세션이 바로 그 계정의 것. 로그인하는 도중에는 앞 계정의 프로필과 새 계정의 세션이 잠깐 함께 있다
const syncsFor = (acctId: string): boolean => auth.getSession()?.user.id === acctId;
// 지금 로그인한 회원인지. 게스트와, 새 폰으로 옮겨 세션이 사라진 계정은 아니다
export const isMember = (p: Profile | null): boolean => syncsFor(accountId(p));

type Setter = (patch: Partial<BUState> | ((s: BUState) => Partial<BUState>)) => void;

interface StoreValue {
  st: BUState;
  set: Setter;
  startScan: (imageBase64: string | null, captureUri: string | null) => void; // 촬영→인식→후보
  pickCandidate: (c: Candidate) => void; // 후보 확정 → 시음 등록
  closeScanResult: () => void;
  discardScanPhoto: () => void; // 고른 사진·캡처와 임시 파일을 비운다(카메라로 돌아가기, 등록 완료)
  cancelScan: () => void; // 진행 중인 스캔 취소
  scanManualSearch: (text: string) => void; // 결과 팝업 내 이름 재검색(도감에서만)
  scanWebSearch: (name: string) => Promise<RecognitionResult | null>; // "웹에서 찾기" — 적은 이름, 없으면 읽은 라벨로
  registerTasting: (rec: TastedRecord, opts?: { guide?: boolean }) => boolean; // 시음 등록 + 별로 이동. 로그인하지 않았으면 등록하지 않고 로그인 화면을 연다(false)
  registerManual: () => void; // 데이터셋/웹에 없을 때 읽은 라벨로 직접 등록
  goBottle: (id: string) => void; // 우주 탭 이동 + 포커스 + 파동
  setTastes: (tastes: Taste[]) => void; // 좋아하는 맛을 저장
  setLike: (id: string, on: boolean, from: 'detail' | 'atlas') => void; // 마신 술에 좋아요를 켜고 끈다. from = 누른 곳
  endWelcome: () => void; // 온보딩을 마치거나 건너뛰고 내 우주로
  markTasted: (rec: TastedRecord) => void; // 시음 기록만 남긴다(로그인한 회원만)
  unmarkTasted: (id: string) => void; // 시음 취소(로컬 + 로그인 시 서버)
  openProduct: (p: collection.ServerProduct) => void; // 이름을 보여 준 서버 상품(보관함·스캔 기록·추천·비슷한 바틀)의 상세 열기
  login: () => void; // 게스트(로컬 전용, 서버 미전송) 계정 — 오프라인/백엔드 미배포 상황의 데모 경로
  emailLogin: () => Promise<void>;
  emailSignup: () => Promise<void>;
  resendVerification: () => Promise<void>;
  verifyEmailToken: (token: string) => Promise<void>; // 인증 딥링크의 token 제출
  dismissEmailVerify: () => void; // 인증 결과 오버레이 닫기
  socialLogin: (provider: SocialProvider, nickname?: string, opts?: { reauth?: boolean }) => Promise<void>; // Google/Kakao OAuth — 로그인 화면은 닉네임 없이, 가입 화면은 닉네임을 먼저 받아 호출(문서 §9-7)
  submitSocialNickname: () => Promise<void>; // 신규 소셜 계정 판정(nickname_required) 후 닉네임 입력받아 가입 완료 또는 재연동
  cancelSocialNickname: () => void;
  logout: () => void;
  deleteAccount: (target?: auth.DeleteAccountTarget) => Promise<void>;
  discardLocalAccountData: (target?: auth.DeleteAccountTarget) => Promise<void>;
  mode: UniMode; // uniMode ?? 'space'
  dark: boolean; // mode === 'space'
}

// 우주 탭의 처음 모습 — 온보딩을 시작하고 끝낼 때 다른 화면이 남아 있지 않게
const HOME: Partial<BUState> = {
  page: null, backTo: null, authReturn: null, newcomer: false, tab: 'universe', uniMode: 'space', sel: null, focus: null, country: null,
  searchOn: false, q: '', filterOn: false, cats: initial.cats, flt: initial.flt, // 필터가 첫 별을 가리지 않게
};
const WELCOME: Partial<BUState> = { ...HOME, welcome: 'sea', tastes: [] }; // 새 계정의 온보딩. 앞 계정이 고른 맛은 이어받지 않는다

// 앱을 끄기 전에 하던 온보딩의 장면. 끝냈거나 한 적이 없는 계정이면 null
async function unfinished(p: Profile): Promise<Partial<BUState> | null> {
  const id = accountId(p), at = await db.getWelcome(id);
  if (!at) return null;
  const tastes = at === 'guide' ? readTastes(await db.getTastes(id)) : [];
  if (tastes.length) return { ...HOME, newcomer: true, tastes };
  return WELCOME;
}
// 닉네임을 보내 그 이름의 계정이 되었으면 새로 만든 계정이다(기존 계정이면 서버가 원래 닉네임을 돌려준다).
// 서버는 NFKC 로 정규화해 저장하므로(전각 문자 등) 같은 방식으로 견준다.
const isNewUser = (u: auth.AuthUser, nickname?: string) => !!nickname && auth.toProfile(u).name === nickname.trim().normalize('NFKC');
// 새 계정의 온보딩을 적어 둔다. 세션보다 먼저 적어야, 가입하자마자 앱이 꺼져도 다음에 이어 간다(unfinished)
const planWelcome = (u: auth.AuthUser) => db.setWelcome(accountId(auth.toProfile(u)), 'sea');

const Ctx = createContext<StoreValue | null>(null);

const SCAN_MIN_MS = 600; // 응답이 바로 와도 진행 표시가 번쩍이고 사라지지 않을 최소 시간

export function BUProvider({ children }: { children: React.ReactNode }) {
  const [st, setSt] = useState<BUState>(initial);
  const stRef = useRef(st);
  stRef.current = st;
  const set: Setter = useCallback((patch) => {
    setSt((s) => {
      const next = { ...s, ...(typeof patch === 'function' ? patch(s) : patch) };
      // 탐색 탭에서 우주로 바로 돌아오면 길잡이도 하늘로 따라 나온다. 탭과 같은 순간에 정해야 그림이 비거나 겹치지 않는다
      if (next.tab !== s.tab) next.homing = s.tab === 'find' && next.tab === 'universe' && !motionReduced();
      if (next.tab !== 'atlas') next.liking = false;
      if (next.shelf && next.tab !== (next.shelf === 'book' ? 'atlas' : 'acct')) next.shelf = null;
      return next;
    });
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

  // Apple 최초 로그인에서만 반환되는 fullName(동일 Apple user/sub + 현재 가입 재시도에만 한정)과 단기 signup_token 보존
  const pendingAppleName = useRef<auth.AppleFullNameCache | undefined>(undefined);
  const pendingSignupToken = useRef<string | null>(null);
  const dropSignup = useCallback(() => {
    pendingAppleName.current = undefined;
    pendingSignupToken.current = null;
    void auth.clearPendingSignup();
  }, []);

  // 계정 세대(epoch) — 계정 전환·로그아웃·탈퇴 때마다 증가해 늦게 도착한 스캔·동기화 콜백을 폐기한다.
  const accountGenRef = useRef(0);
  // 결과 팝업 내 수동·웹 검색 공통 요청 번호 — 늦게 끝난 이전 검색이 최신 결과를 덮지 않게 막는다.
  const lookupSeqRef = useRef(0);
  // 진행 중인 스캔 — 취소·계정 전환 때 끊는다. 끊긴 스캔의 늦은 응답은 이 값이 달라진 것으로 걸러 낸다.
  const scanCtrlRef = useRef<AbortController | null>(null);
  const abortScan = useCallback(() => {
    scanCtrlRef.current?.abort();
    scanCtrlRef.current = null;
  }, []);
  const prevAcctRef = useRef<string>(accountId(initial.profile));
  const undoneRef = useRef(new Set<string>()); // 기록을 읽고 서버와 합치는 사이에 취소한 술 — 먼저 읽어 둔 목록이 되살리지 않게 뺀다

  // 진행 중 스캔 잠금 해제 및 이전 계정 사진·캡처·결과 초기화 — 원래 계정 기준으로 임시 파일도 정리한다.
  const resetScanInFlight = useCallback((ownerAcct?: string) => {
    lookupSeqRef.current += 1;
    abortScan();
    const cur = stRef.current;
    const acctForCleanup = cur.photoOwner?.accountId ?? ownerAcct ?? prevAcctRef.current;
    const staleUris = [...new Set([cur.photo, cur.capture].filter((u): u is string => typeof u === 'string' && u.length > 0))];
    set(resetScanPatch);
    if (acctForCleanup && staleUris.length) {
      for (const uri of staleUris) {
        void auth.cleanupTempFileUri(acctForCleanup, uri);
      }
    }
  }, [abortScan, set]);

  // 탈퇴 완료 시 메모리·화면·스캔 상태를 초기 상태로 되돌린다.
  const resetSignedOutAfterDelete = useCallback(() => {
    accountGenRef.current += 1;
    lookupSeqRef.current += 1;
    abortScan();
    clearFavorites();
    clearRatings();
    clearAtlasListCache();
    BU.resetTasted([]);
    bus.emit('bu-data-updated');
    void setAiConsentScope(null);
    set((s) => ({
      profile: null,
      page: null,
      backTo: null,
      tab: 'universe',
      uniMode: 'space',
      sel: null,
      focus: null,
      country: null,
      scanning: false,
      scanReady: false,
      ...NO_PHOTO,
      capture: null,
      scanResult: null,
      scanResultOn: false,
      unconfirmedDeletionUserId: null,
      accountDeleting: false,
      introOn: true,
      authReady: true,
      authView: 'login',
      authName: '',
      authEmail: '',
      authPassword: '',
      authPasswordConfirm: '',
      authError: null,
      authErrorCode: null,
      authErrorSupport: false,
      authNotice: null,
      socialNicknamePrompt: null,
      welcome: null,
      newcomer: false,
      dataVersion: s.dataVersion + 1,
    }));
  }, [abortScan, set]);

  // 프로필 로드 — ① 미완료 탈퇴 복구 ② 저장된 소셜 세션 복구(+토큰 검증) ③ 없으면 로컬 프로필 ④ 그것도 없으면 고스트 데모.
  useEffect(() => {
    let alive = true;
    // 서버가 세션을 끊으면(refresh 폐기 / 사용 불가 계정) 로컬 프로필만 비우고 사유별로 안내 (문서 §8).
    // 인증 오류는 절대 탈퇴 완료로 추정하지 않으므로 로컬 시음 기록은 건드리지 않는다.
    auth.setForcedLogoutHandler((reason) => {
      accountGenRef.current += 1;
      resetScanInFlight(accountId(stRef.current.profile));
      void setAiConsentScope(null);
      db.clearProfile();
      // 영상은 그 계정의 기록으로 만든 것이라 함께 닫는다(닫히면서 파일도 지운다)
      set((s) => ({ profile: null, welcome: null, newcomer: false, sel: null, focus: null, authError: auth.errorMessage(reason), authErrorCode: null, authErrorSupport: false, ...(s.page === 'recap' ? { page: null } : null) }));
    });
    (async () => {
      const recovery = await auth.recoverPendingDeletion().catch(() => ({ status: 'none' as const }));
      if (!alive) return;
      if (recovery.status === 'cleaned') {
        resetSignedOutAfterDelete();
        return;
      }
      if (recovery.status === 'unconfirmed') {
        set({ unconfirmedDeletionUserId: recovery.userId });
      }
      const stored = await db.getProfile().catch(() => null);
      try {
        const session = await auth.restoreSession();
        if (session) {
          // 저장된 세션이 있으면 서버 확인을 기다리지 않고 바로 로그인 상태로 진입한다(인트로를 건너뛴다).
          // 서버가 세션을 끊었으면 아래 loadMe 에서 강제 로그아웃 핸들러가 프로필을 비운다.
          void setAiConsentScope(session.user.id);
          const quick = auth.toProfile(session.user, stored);
          quick.provider = stored?.provider ?? quick.provider;
          const scene = await unfinished(quick);
          if (!alive) return;
          set({ profile: quick, authReady: true, introOn: false, ...scene });
          let user = session.user;
          try {
            user = await auth.loadMe();
            const cleared = await auth.clearUnconfirmedDeletionForUser(user.id);
            if (cleared && alive) set({ unconfirmedDeletionUserId: null });
          } catch {
            // 서버가 세션을 끊었다면(invalid_refresh_token·user_unavailable) 강제 로그아웃 핸들러가 이미 토큰·프로필을
            // 정리하고 안내를 띄웠다 — 저장된 user 로 로그인 상태를 되살리지 않는다.
            if (!auth.getSession()) return;
            /* 그 외(오프라인·5xx 등) — 저장된 user 로 우선 진입 */
          }
          if (!alive) return;
          const p = auth.toProfile(user, stored);
          p.provider = stored?.provider ?? p.provider;
          db.setProfile(p);
          set({ profile: p });
          return;
        }
      } catch { /* 세션 복구 실패 — 로컬 폴백 */ }
      const signup = await auth.loadPendingSignup(); // 이름을 정하다 앱을 껐다 — 로그인은 건너뛰고 그 화면부터
      if (!alive) return;
      void setAiConsentScope(null);
      const fallback = stored && stored.name ? stored : GHOST;
      if (signup) pendingSignupToken.current = signup.token;
      set({ profile: fallback, authReady: true, ...(!fallback.ghost ? { introOn: false } : null), ...(signup ? { socialNicknamePrompt: signup.provider } : null) });
    })().catch(() => { /* 위에서 모두 처리 — 예외가 나도 인트로가 멈추지 않게 */ }).finally(() => { if (alive) set({ authReady: true }); });
    return () => { alive = false; auth.setForcedLogoutHandler(null); };
  }, [resetScanInFlight, resetSignedOutAfterDelete, set]);

  // 사용자별 AI 동의 스코프 동기화 — 로그인 사용자(userId)와 비로그인(guest)을 분리하고 계정 전환 즉시 재확인한다.
  const consentUserId = st.profile?.sub ?? null;
  useEffect(() => {
    void setAiConsentScope(consentUserId);
  }, [consentUserId]);

  // 계정별 시음 기록 로드 — 계정이 바뀌면 그 계정의 기록으로 교체(첫 접속=빈 기록→별자리·지구본 텅 빔)
  // live = 이 계정으로 로그인해 있는지. 새 폰으로 옮겨 프로필만 남은 계정이 다시 로그인하면 계정은 그대로이고 이것만 켜진다 — 그때도 서버와 합치고 관심과 리뷰를 받는다
  const acct = accountId(st.profile), live = syncsFor(acct), wasLive = useRef(live);
  useEffect(() => {
    let alive = true;
    const prevAcct = prevAcctRef.current, ended = wasLive.current && !live;
    prevAcctRef.current = acct; wasLive.current = live;
    if (prevAcct !== acct) forgetPages(prevAcct);
    if (ended && prevAcct === acct) return; // 계정은 그대로인데 로그인만 풀렸다(탈퇴 처리 중 등) — 새로 읽을 것이 없다
    accountGenRef.current += 1;
    resetScanInFlight(prevAcct);
    const startGen = accountGenRef.current;
    const startAuthEpoch = auth.getSessionEpoch();
    // 기기 기록은 계정만 그대로면 보여 준다 — 로그아웃은 세션을 조금 늦게 지워, 읽는 사이에 세션 번호가 바뀐다.
    // 서버와 합칠 때는 세션까지 그대로인지 본다.
    const sameAccount = () => alive && accountGenRef.current === startGen && accountId(stRef.current.profile) === acct;
    const isCurrent = () => sameAccount() && auth.getSessionEpoch() === startAuthEpoch;
    const refresh = () => { bus.emit('bu-data-updated'); set((s) => ({ dataVersion: s.dataVersion + 1 })); };
    // 앞 계정의 기록은 바로 비운다 — 새 계정의 기록을 읽는 사이에 기록하는 술을 이미 마신 술로 보고 지나치지 않게
    if (prevAcct !== acct && BU.drunk.size) { BU.resetTasted([]); refresh(); }
    if (prevAcct !== acct) set({ likes: {} });
    undoneRef.current.clear();
    (async () => {
      const [recs, likes, tastes] = await Promise.all([db.getTasted(acct), db.getLikes(acct), db.getTastes(acct).then(readTastes)]);
      if (!sameAccount()) return;
      const early = BU.tastedList(); // 읽는 사이에 기록한 것
      BU.resetTasted(recs.filter((r) => !undoneRef.current.has(r.id)));
      early.forEach((r) => { if (!BU.drunk.has(r.id)) BU.addTastedRec(r); });
      // 온보딩에서 방금 고른 맛을 저장소의 옛 값(없음)으로 덮지 않는다
      set((s) => ({ likes: { ...likes, ...s.likes }, tastes: tastes.length || !s.welcome ? tastes : s.tastes }));
      refresh();
      // 로그인 계정이면 서버 보관함과 합친다 — 서버에만 있는 기록은 받고, 로컬에만 있는 기록은 올린다.
      // 실패해도 로컬 기록·화면은 그대로(다음 로그인·계정 로드 때 다시 시도).
      if (live) {
        try {
          const [localOnly, removed] = await Promise.all([db.getLocalOnly(acct), db.getRemoved(acct)]);
          if (!isCurrent()) return;
          const out = await collection.syncTasted(BU.tastedList(), localOnly, serverToRecord, removed, { on: isCurrent, has: (id) => BU.drunk.has(id) });
          if (!isCurrent()) return;
          await db.addLocalOnly(acct, out.unavailable);
          await db.dropRemoved(acct, out.removed);
          if (!isCurrent()) return;
          const renamed = BU.renameTasted(out.renamed);
          out.pulled.forEach((r) => { if (!BU.drunk.has(r.id) && !undoneRef.current.has(r.id)) BU.addTastedRec(r); });
          if (out.pulled.length || renamed) refresh();
          await db.setTasted(acct, BU.tastedList()); // 옛 id 이전분·받은 기록까지 로컬에 저장
        } catch { /* 서버 목록 조회 실패 — 로컬만 사용 */ }
      }
      // 이름 칸이 생기기 전에 저장했고 서버에서도 이름을 받지 못한 기록(게스트·오프라인)은 앱에 든 이름으로 채운다.
      // 기록을 먼저 보여 준 뒤에 한다 — 처음 한 번은 나라별 파일을 읽느라 오래 걸릴 수 있다.
      try {
        if (!isCurrent()) return;
        const names = await bundledNames(BU.tastedList());
        if (!isCurrent()) return;
        if (BU.renameTasted(names.filter((x) => BU.getTasted(x.id)?.nk === undefined))) {
          refresh();
          await db.setTasted(acct, BU.tastedList());
        }
      } catch { /* 앱 데이터를 못 읽음 — 원래 이름으로 보이고, 다음에 앱을 켤 때 다시 찾는다 */ }
    })();
    return () => { alive = false; };
  }, [acct, live, resetScanInFlight, set]);

  // 온보딩을 어디까지 했는지 적어 둔다 — 끝내기 전에 앱을 끄면 다음에 이어 간다(unfinished). 별이 생기면 길잡이가 구석으로 물러나 그 말을 하지 않으니 거기까지다
  const welcomeAt: WelcomeAt | null = st.welcome === 'sea' ? 'sea' : st.newcomer && !BU.drunk.size ? 'guide' : null;
  useEffect(() => {
    if (st.authReady && st.profile && !st.profile.ghost) db.setWelcome(acct, welcomeAt);
  }, [acct, welcomeAt, st.authReady]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => abortScan, [abortScan]);

  // 도감 국가 요약 — 서버 기준(앱 시작·계정 전환 때 다시 받음). 받으면 지구본 색·과제·통계를 다시 그린다.
  useEffect(() => bus.on('bu-atlas-updated', () => set((s) => ({ dataVersion: s.dataVersion + 1 }))), [set]);
  useEffect(() => { refreshAtlas(); }, [acct]);

  // 관심(★) 집합 — 로그인 계정이면 서버 관심 목록을 받고, 아니면 비운다. 바뀌면 목록들을 다시 그린다.
  useEffect(() => bus.on('bu-favorites-updated', () => set((s) => ({ dataVersion: s.dataVersion + 1 }))), [set]);
  useEffect(() => { clearFavorites(); if (live) loadFavorites(); }, [acct, live]);

  // 내가 쓴 리뷰 — 매긴 점수는 추천이 점수표보다 먼저 보고, 개수는 프로필 탭에 보인다. 관심과 같은 때에 받고 비운다.
  useEffect(() => bus.on('bu-ratings-updated', () => set((s) => ({ dataVersion: s.dataVersion + 1 }))), [set]);
  useEffect(() => { clearRatings(); if (live) loadRatings(); }, [acct, live]);
  // 오프라인으로 켜서 받지 못했으면 탭을 옮길 때 다시 받는다
  useEffect(() => { retryFavorites(); retryRatings(); }, [st.tab]);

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

  const setTastes = useCallback((tastes: Taste[]) => {
    set({ tastes });
    db.setTastes(accountId(stRef.current.profile), tastes);
  }, [set]);

  const setLike = useCallback((id: string, on: boolean, from: 'detail' | 'atlas') => {
    set((s) => { const { [id]: _, ...rest } = s.likes; return { likes: on ? { ...rest, [id]: 'like' } : rest }; });
    db.setLike(accountId(stRef.current.profile), id, on);
    track('like', { id, on, from });
  }, [set]);

  // 도감/스캔에서 바틀 시음 기록 — 지구본 진행률·별자리·과제에 반영, 계정별 영구 저장
  const markTasted = useCallback((rec: TastedRecord) => {
    if (BU.drunk.has(rec.id) || !isMember(stRef.current.profile)) return;
    const withTime: TastedRecord = { ...rec, at: rec.at ?? Date.now() };
    BU.addTastedRec(withTime);
    const acctId = accountId(stRef.current.profile);
    db.addTasted(acctId, withTime);
    db.dropRemoved(acctId, [withTime.id]); // 취소했다가 다시 등록한 경우 — 삭제 대기 해제
    // 서버 보관함에도 기록. 서버 상품이 아니면 로컬 전용으로 기억, 실패는 다음 동기화 때 재시도.
    collection.pushTasted(withTime).then((r) => { if (r === 'unavailable') db.addLocalOnly(acctId, [withTime.id]); });
    track('register', { id: rec.id, cat: rec.cat, iso: rec.iso, cl: rec.cl });
    bus.emit('bu-data-updated');
    set((s) => ({ dataVersion: s.dataVersion + 1 }));
  }, [set]);

  // 시음 취소 — 로컬에서 빼고, 로그인 계정이면 서버에서도 지운다. 서버 삭제가 실패했거나 로그인이 풀려 있으면 삭제 대기로 남겨
  // 다음 동기화 때 재시도(그 사이 서버 목록에서 다시 받아오지 않음).
  const unmarkTasted = useCallback((id: string) => {
    if (!BU.drunk.has(id)) return;
    BU.removeTastedRec(id);
    undoneRef.current.add(id);
    const acctId = accountId(stRef.current.profile);
    db.removeTasted(acctId, id);
    db.setLike(acctId, id, false);
    if (stRef.current.profile?.sub && collection.isSyncableId(id)) {
      db.addRemoved(acctId, [id]).then(() => (syncsFor(acctId) ? collection.removeTasted(id) : null)).then((r) => {
        if (r === 'ok') db.dropRemoved(acctId, [id]);
      });
    }
    track('unregister', { id });
    bus.emit('bu-data-updated');
    set((s) => ({
      dataVersion: s.dataVersion + 1,
      likes: Object.fromEntries(Object.entries(s.likes).filter(([x]) => x !== id)),
      sel: s.sel === id ? null : s.sel,
      focus: s.focus === id ? null : s.focus,
    }));
  }, [set]);

  // 서버 상품(보관함·스캔 기록)을 상세로 — 시드/시음 기록에 있으면 그대로, 없으면 도감 바틀 형태로 넘긴다
  const openProduct = useCallback((p: collection.ServerProduct) => {
    // 스캔 기록에서 열면 그 화면으로 돌아가고, 상세에서 다른 바틀로 넘어가면 원래 돌아갈 곳을 유지
    set((s) => {
      const backTo = s.page === 'detail' ? s.backTo : isBackPage(s.page) ? s.page : null;
      return { detailId: p.id, detailBottle: BU.resolve(p.id) ? null : serverToDogam(p), detailNamed: p.id, page: 'detail', backTo };
    });
  }, [set]);

  // 촬영 → 인식(VLM) → 후보 확인 팝업. 스캔 화면을 보고 있으면 결과창을, 다른 화면이면 알림을 띄운다.
  // 취소·탈퇴·계정 전환 뒤에 늦게 도착한 응답은 scanCtrlRef 와 계정 세대(accountGenRef + auth epoch)로 판별해 폐기한다.
  const startScan = useCallback((imageBase64: string | null, captureUri: string | null) => {
    if (stRef.current.scanning) return;
    lookupSeqRef.current += 1;
    const ctrl = new AbortController();
    scanCtrlRef.current = ctrl;
    const startGen = accountGenRef.current;
    const startAcct = accountId(stRef.current.profile);
    const startAuthEpoch = auth.getSessionEpoch();
    track('scan_start', { hasImage: !!imageBase64 });
    set({ scanning: true, scanStartedAt: Date.now(), scanReady: false, capture: captureUri, scanResult: null, scanResultOn: false });
    const finish = (result: RecognitionResult) => {
      if (scanCtrlRef.current !== ctrl) return;
      if (accountGenRef.current !== startGen || auth.getSessionEpoch() !== startAuthEpoch || accountId(stRef.current.profile) !== startAcct) return;
      scanCtrlRef.current = null;
      const outcome = result.candidates.length ? 'recognized' : result.error === 'NO_IMAGE' ? 'no_image' : result.error ? 'error' : 'no_match';
      track('scan_result', { outcome, path: result.source, candidates: result.candidates.length, confidence: result.extract?.confidence ?? null });
      set((s) => {
        const watching = s.tab === 'scan' && !s.page;
        return { scanning: false, scanResult: result, scanResultOn: watching, scanReady: !watching };
      });
    };
    const minDelay = new Promise<void>((r) => setTimeout(r, SCAN_MIN_MS));
    Promise.all([recognizeImage(imageBase64, ctrl.signal), minDelay]).then(
      ([result]) => finish(result),
      () => finish({ candidates: [], source: 'vlm', error: 'NET_FAIL' }),
    );
  }, [set]);

  // 스캔 취소 — 요청을 끊고 보낸 사진 조각을 지운다. 사진첩에서 고른 사진과 영역은 남겨 바로 다시 맞출 수 있다.
  const cancelScan = useCallback(() => {
    const cur = stRef.current;
    if (!cur.scanning) return;
    abortScan();
    track('scan_result', { outcome: 'cancelled' });
    set({ scanning: false, capture: null });
    if (cur.capture) void auth.cleanupTempFileUri(accountId(cur.profile), cur.capture);
  }, [abortScan, set]);

  // 알림을 누르거나 직접 스캔 화면으로 돌아오면 기다리던 결과창을 연다.
  useEffect(() => {
    if (st.scanReady && st.tab === 'scan' && !st.page) set({ scanReady: false, scanResultOn: true });
  }, [st.scanReady, st.tab, st.page, set]);

  // Interactive registration only. Batch imports and server sync never trigger a reveal.
  const registerTasting = useCallback((rec: TastedRecord, opts: { guide?: boolean } = {}) => {
    lookupSeqRef.current += 1;
    const fresh = !BU.drunk.has(rec.id);
    if (fresh && !isMember(stRef.current.profile)) {
      set((s) => ({ scanResultOn: false, ...openAuthPatch(s) }));
      return false;
    }
    const first = BU.drunk.size === 0;
    if (fresh) markTasted(rec);
    set(s => ({
      page: null, backTo: null, scanResultOn: false, tab: 'universe', uniMode: 'space',
      sel: rec.id, focus: rec.id, searchOn: false, q: '', hintOn: false, filterOn: false,
      cats: { ...s.cats, [rec.cat]: true }, flt: initial.flt,
      birth: fresh ? { id: rec.id, first, guide: opts.guide } : null,
    }));
    return true;
  }, [markTasted, set]);

  const discardScanPhoto = useCallback(() => {
    const cur = stRef.current;
    const owner = cur.photoOwner?.accountId ?? accountId(cur.profile);
    const uris = [...new Set([cur.photo, cur.capture].filter((u): u is string => !!u))];
    set({ ...NO_PHOTO, capture: null });
    for (const uri of uris) void auth.cleanupTempFileUri(owner, uri);
  }, [set]);

  // 후보 확정 → 시음 등록 + 별자리로 이동
  const pickCandidate = useCallback((c: Candidate) => {
    // CSV 실데이터(주종_원문·지역·설명·출처)를 레코드에 저장 → 상세를 샤드 재로드 없이 바로 표시
    if (!registerTasting({
      id: c.id, iso: c.iso, cat: c.cat, cl: c.cl, abv: c.abv, n: c.n, nk: c.nk, ne: c.ne, at: Date.now(),
      sub: c.sub, rg: c.rg, desc: c.desc, src: c.src, fpos: c.fpos, radar: c.radar,
    })) return;
    set({ hasScan: true });
    discardScanPhoto();
  }, [discardScanPhoto, registerTasting, set]);

  const closeScanResult = useCallback(() => {
    lookupSeqRef.current += 1;
    set({ scanResultOn: false });
  }, [set]);

  // 결과 팝업 내 이름 재검색 (국가 무관 — 백엔드 /lookup 으로 도감 전체 조회)
  const scanManualSearch = useCallback((text: string) => {
    if (!stRef.current.scanResultOn) return; // 결과창은 닫혀 물러나는 동안에도 남아 있어, 방금 친 글자로 뒤늦게 찾으려 할 수 있다
    const reqSeq = ++lookupSeqRef.current;
    const iso = stRef.current.scanResult?.iso ?? null;
    const startGen = accountGenRef.current;
    const startAuthEpoch = auth.getSessionEpoch();
    recognizeText(text, iso).then((r) => {
      if (lookupSeqRef.current !== reqSeq || accountGenRef.current !== startGen || auth.getSessionEpoch() !== startAuthEpoch) return;
      set((s) => ({ scanResult: s.scanResult ? { ...s.scanResult, candidates: r.candidates, source: 'manual', error: r.error, webLeft: r.webLeft ?? s.scanResult.webLeft, asked: text } : r }));
    });
  }, [set]);

  // "웹에서 찾기" — 찾으면 후보를 바꾸고, 못 찾으면 보던 후보를 그대로 둔다. 답은 버튼 옆에서 알리도록 돌려준다.
  // 기다리는 사이에 결과창을 닫았거나 계정이 바뀌었으면 null
  const scanWebSearch = useCallback(async (name: string) => {
    const reqSeq = ++lookupSeqRef.current;
    const startGen = accountGenRef.current;
    const startAuthEpoch = auth.getSessionEpoch();
    const res = await searchWeb(name, stRef.current.scanResult?.extract);
    if (lookupSeqRef.current !== reqSeq || accountGenRef.current !== startGen || auth.getSessionEpoch() !== startAuthEpoch) return null;
    set((s) => (s.scanResult ? { scanResult: {
      ...s.scanResult, webLeft: res.webLeft ?? s.scanResult.webLeft,
      ...(res.candidates.length ? { candidates: res.candidates, iso: res.iso ?? s.scanResult.iso, source: 'manual', error: undefined } : null),
    } } : {}));
    return res;
  }, [set]);

  // "직접 추가" — 데이터셋/웹에 없을 때 읽은 라벨 그대로 등록. 향미 좌표는 없으니 계열 중심 폴백.
  const registerManual = useCallback(() => {
    const ex = stRef.current.scanResult?.extract;
    const name = ex ? [ex.brand, ex.name].filter(Boolean).join(' ').trim() : '';
    if (!ex || !name) return; // 이름을 못 읽었으면 등록하지 않는다(빈 바틀 방지)
    const cat: Cat = (ex.category && CAT_KEY[ex.category.trim()]) || 'whisky';
    const iso = countryToIso(ex.country);
    const slug = name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9가-힣-]/g, '').slice(0, 48) || String(Date.now());
    const id = 'user:' + slug;
    const cl = (cat === 'wine' && wineFamily({ id, n: name })) || clusterFor(cat, [ex.name, ex.brand, ex.category].filter(Boolean).join(' '));
    if (!registerTasting({ id, iso, cat, cl, abv: ex.abv ?? null, n: name, at: Date.now() })) return;
    set({ hasScan: true });
    discardScanPhoto();
  }, [discardScanPhoto, registerTasting, set]);

  const goBottle = useCallback((id: string) => {
    set({ tab: 'universe', sel: id, focus: id, page: null, searchOn: false, q: '' });
    setTimeout(() => bus.emit('bu-pulse', { id }), 350);
  }, [set]);

  const endWelcome = useCallback(() => set({ ...HOME, welcome: null }), [set]);

  // 게스트 — 서버로 전송되지 않는 로컬 전용 프로필. 닉네임을 안 적었으면 자동 생성해
  // 로그인 화면의 "Continue as guest" 를 원탭으로 동작시킨다(백엔드 미배포 상황의 폴백 경로).
  const login = useCallback(() => {
    const s = stRef.current;
    // 이미 게스트로 둘러보던 사람은 로그인 화면만 닫는다 — 새 이름을 만들면 다른 계정이 되어 지금까지의 시음 기록이 보이지 않는다.
    if (s.profile && !s.profile.sub) { set(closeAuthPatch); return; }
    resetScanInFlight(accountId(s.profile));
    const name = s.authName.trim() || `Explorer ${Math.floor(1000 + Math.random() * 9000)}`;
    const p: Profile = { name, email: s.authEmail.trim() || undefined, joined: Date.now() };
    db.setProfile(p);
    set({
      profile: p, authName: '', authEmail: '', authPassword: '', authPasswordConfirm: '',
      authError: null, authErrorCode: null, authErrorSupport: false, authNotice: null,
    });
  }, [resetScanInFlight, set]);

  // 이메일 로그인 (백엔드 로드맵 §3.2)
  const emailLogin = useCallback(async () => {
    const s = stRef.current;
    const email = s.authEmail.trim();
    const password = s.authPassword;
    if (!email || !password || s.authBusy || s.accountDeleting) return;
    set({ authBusy: 'email', authError: null, authErrorCode: null, authErrorSupport: false });
    try {
      const session = await auth.emailLogin(email, password);
      const clearedUnconfirmed = await auth.clearUnconfirmedDeletionForUser(session.user.id);
      void setAiConsentScope(session.user.id);
      const prev = await db.getProfile().catch(() => null);
      const p = auth.toProfile(session.user, prev);
      await db.setProfile(p);
      resetScanInFlight(accountId(stRef.current.profile));
      set({
        profile: p, authBusy: null, authError: null, authErrorCode: null, authErrorSupport: false, authNotice: null,
        authName: '', authEmail: '', authPassword: '', authPasswordConfirm: '',
        ...(clearedUnconfirmed ? { unconfirmedDeletionUserId: null } : null),
      });
    } catch (e) {
      set({ authBusy: null, authError: auth.errorMessage(e, { flow: 'login' }), authErrorCode: auth.errorCode(e), authErrorSupport: auth.errorNeedsSupport(e) });
    }
  }, [resetScanInFlight, set]);

  // 이메일 가입 — 성공해도 로그인은 안 됨(이메일 인증 전, §3.2). 인증 메일 안내 후 로그인 화면으로 전환.
  const emailSignup = useCallback(async () => {
    const s = stRef.current;
    const nickname = s.authName.trim();
    const email = s.authEmail.trim();
    const password = s.authPassword;
    if (!nickname || !email || !password || s.authBusy) return;
    if (password !== s.authPasswordConfirm) {
      set({ authError: tr('Passwords don’t match.', '비밀번호가 일치하지 않습니다.'), authErrorCode: null, authErrorSupport: false });
      return;
    }
    set({ authBusy: 'email', authError: null, authErrorCode: null, authErrorSupport: false });
    try {
      await auth.emailSignup({ email, password, nickname });
      set({
        authBusy: null, authError: null, authErrorCode: null, authErrorSupport: false, authView: 'login',
        authNotice: tr(`We sent a verification email to ${email}. Open the link in it to sign in.`, `${email} 로 인증 메일을 보냈습니다. 메일의 링크를 열면 바로 로그인됩니다.`),
        authPassword: '', authPasswordConfirm: '',
      });
    } catch (e) {
      const code = auth.errorCode(e);
      // v0.2 §5 — 메일 발송 실패(503)는 계정이 이미 생겼을 수 있고, 이미 가입된 이메일(409)은 로그인/재발송 대상이다.
      // 둘 다 가입을 반복하지 않도록 로그인 화면(입력한 이메일 유지, 재발송 버튼 노출)으로 보낸다.
      const toLogin = code === 'email_delivery_failed' || code === 'email_already_registered';
      set({
        authBusy: null, authError: auth.errorMessage(e, { flow: 'login' }), authErrorCode: code, authErrorSupport: auth.errorNeedsSupport(e),
        ...(toLogin ? { authView: 'login' as const, authPassword: '', authPasswordConfirm: '' } : {}),
      });
    }
  }, [set]);

  // 인증 메일 재발송 — 로그인 시도가 email_not_verified 로 막혔을 때 사용
  const resendVerification = useCallback(async () => {
    const s = stRef.current;
    const email = s.authEmail.trim();
    if (s.authBusy) return;
    // 인증 링크에서 넘어온 경우 등 이메일 칸이 비어 있으면 조용히 무시하지 않고 입력을 요청한다(재발송 버튼은 유지)
    if (!email) {
      set({ authError: tr('Enter the email address to send the verification email to, then tap Resend.', '인증 메일을 받을 이메일 주소를 입력한 뒤 재발송을 눌러 주세요.'), authErrorSupport: false });
      return;
    }
    set({ authBusy: 'email', authError: null, authErrorSupport: false });
    try {
      await auth.resendVerification(email);
      // v0.2 §5 — 재발송은 대상 여부와 무관하게 같은 202 를 준다(계정 존재 여부 비노출). 새 링크가 나가면 이전 링크는 무효.
      set({
        authBusy: null, authError: null, authErrorCode: null, authErrorSupport: false,
        authNotice: tr(`If this account needs verification, we sent a new email to ${email}. Earlier links no longer work.`, `인증이 필요한 계정이면 ${email} 로 새 인증 메일을 보냈습니다. 이전 링크는 더 이상 쓸 수 없어요.`),
      });
    } catch (e) {
      set({ authBusy: null, authError: auth.errorMessage(e, { flow: 'login' }), authErrorCode: auth.errorCode(e), authErrorSupport: auth.errorNeedsSupport(e) });
    }
  }, [set]);

  // 이메일 인증 링크로 열렸을 때 token 제출 — 백엔드 v0.2 §5: 성공 시 토큰이 발급돼 바로 로그인된다.
  const verifyEmailToken = useCallback(async (token: string) => {
    set({ emailVerify: { status: 'verifying', message: null } });
    try {
      const session = await auth.verifyEmail(token);
      const clearedUnconfirmed = await auth.clearUnconfirmedDeletionForUser(session.user.id);
      void setAiConsentScope(session.user.id);
      const prev = await db.getProfile().catch(() => null);
      const p = auth.toProfile(session.user, prev);
      await db.setProfile(p);
      resetScanInFlight(accountId(stRef.current.profile));
      set({
        profile: p, emailVerify: { status: 'success', message: null },
        authError: null, authErrorCode: null, authErrorSupport: false, authNotice: null,
        authName: '', authEmail: '', authPassword: '', authPasswordConfirm: '',
        ...(clearedUnconfirmed ? { unconfirmedDeletionUserId: null } : null),
      });
    } catch (e) {
      // 로그인 화면으로 넘어가도 같은 안내와 (만료·사용된 링크면) 재발송 버튼이 보이도록 오류 코드를 남긴다(이메일 v0.2 §6)
      const message = auth.errorMessage(e, { flow: 'login' });
      set({
        emailVerify: { status: 'error', message },
        authView: 'login', authError: message, authErrorCode: auth.errorCode(e), authErrorSupport: auth.errorNeedsSupport(e), authNotice: null,
      });
    }
  }, [resetScanInFlight, set]);

  const dismissEmailVerify = useCallback(() => set({ emailVerify: null }), [set]);

  // Google/Kakao OAuth — 브라우저에서 code 받기 → 백엔드 교환 → 세션 저장 → 프로필 반영 (문서 §2·§4·§5)
  // 가입 화면 "Sign up with ~" 는 닉네임을 먼저 받아 함께 보낸다(문서 §9-7, 브라우저 왕복 1번).
  // 로그인 화면 "Continue with ~" 는 닉네임 없이 보내고, 백엔드가 nickname_required 로 거절하면(=신규 계정)
  // socialNicknamePrompt 를 띄워 닉네임을 받은 뒤 새 code 로 재요청한다(문서 §8).
  // nickname_already_taken / invalid_nickname 은 authError 로 표시돼, 가입 화면이든 닉네임 화면이든 그 자리에서 고쳐 재시도.
  const socialLogin = useCallback(async (provider: SocialProvider, nickname?: string, opts: { reauth?: boolean } = {}) => {
    if (stRef.current.authBusy || stRef.current.accountDeleting) return;
    // 새 로그인 시도가 시작되면 이전 시도의 Apple fullName/signup_token 캐시를 비운다(reauth 재시도만 유지).
    if (!opts.reauth) dropSignup();
    set({ authBusy: provider, authError: null, authErrorCode: null, authErrorSupport: false });
    try {
      const session = await auth.socialLogin(provider, nickname, {
        ...opts,
        appleFullName: provider === 'apple' && opts.reauth ? pendingAppleName.current : undefined,
        onAppleFullName: provider === 'apple' ? (cache) => { pendingAppleName.current = cache; } : undefined,
        beforeSave: async (user) => { if (isNewUser(user, nickname)) await planWelcome(user); },
      });
      dropSignup();
      const clearedUnconfirmed = await auth.clearUnconfirmedDeletionForUser(session.user.id);
      void setAiConsentScope(session.user.id);
      const prev = await db.getProfile().catch(() => null);
      const p = auth.toProfile(session.user, prev);
      p.provider = provider;
      await db.setProfile(p);
      const scene = isNewUser(session.user, nickname) ? WELCOME : await unfinished(p);
      resetScanInFlight(accountId(stRef.current.profile));
      set({
        profile: p, authBusy: null, authError: null, authErrorCode: null, authErrorSupport: false, authNotice: null,
        socialNicknamePrompt: null, authName: '', authEmail: '', authPassword: '', authPasswordConfirm: '',
        ...(clearedUnconfirmed ? { unconfirmedDeletionUserId: null } : null),
        ...scene,
      });
    } catch (e) {
      const code = auth.errorCode(e);
      // 닉네임 없이 보낸 "첫" 시도에서만 조용히 닉네임 화면을 띄운다.
      // 백엔드가 signup_token 을 내려줬으면 보관해 닉네임 제출 시 재로그인 없이 POST /v1/auth/oauth/complete 로 마무리한다.
      if (code === 'nickname_required' && !nickname) {
        const token = pendingSignupToken.current = auth.signupTokenOf(e);
        if (token) void auth.savePendingSignup({ provider, token });
        set({ authBusy: null, authError: null, authErrorCode: null, authErrorSupport: false, socialNicknamePrompt: provider });
        return;
      }
      // 닉네임 입력 화면의 재시도 가능 오류 외에는 Apple fullName 캐시를 즉시 폐기한다.
      const keepRetryCache = opts.reauth && (code === 'nickname_already_taken' || code === 'invalid_nickname');
      if (!keepRetryCache) pendingAppleName.current = undefined;
      if (code === 'account_exists_with_different_method') {
        dropSignup();
        set({
          authBusy: null, socialNicknamePrompt: null, authName: '',
          authError: auth.errorMessage(e, { flow: 'login' }), authErrorCode: code, authErrorSupport: auth.errorNeedsSupport(e),
        });
        return;
      }
      // 사용자가 취소한 경우엔 오류 문구를 띄우지 않는다. socialNicknamePrompt 는 건드리지 않아 —
      // 닉네임 화면에서 재시도하다 실패해도 그 화면에 남아 에러만 보이고 다시 시도할 수 있다.
      const cancelled = code === 'cancelled';
      set({
        authBusy: null,
        authError: cancelled ? null : auth.errorMessage(e, { flow: 'login' }),
        authErrorCode: cancelled ? null : code,
        authErrorSupport: cancelled ? false : auth.errorNeedsSupport(e),
      });
    }
  }, [dropSignup, resetScanInFlight, set]);

  // socialNicknamePrompt 화면에서 "Continue" —
  // 1차 로그인에서 signup_token 을 받았으면 재로그인 없이 POST /v1/auth/oauth/complete 로 즉시 가입을 마친다.
  // (구버전 서버 호환: signup_token 이 없을 때만 기존 reauth 폴백)
  const submitSocialNickname = useCallback(async () => {
    const provider = stRef.current.socialNicknamePrompt;
    const nickname = stRef.current.authName.trim();
    if (!provider || !nickname) return;
    const token = pendingSignupToken.current;
    if (!token) {
      return socialLogin(provider, nickname, { reauth: true });
    }
    if (stRef.current.authBusy || stRef.current.accountDeleting) return;
    set({ authBusy: provider, authError: null, authErrorCode: null, authErrorSupport: false });
    try {
      const session = await auth.completeSocialSignup(token, nickname, planWelcome);
      dropSignup();
      const clearedUnconfirmed = await auth.clearUnconfirmedDeletionForUser(session.user.id);
      void setAiConsentScope(session.user.id);
      const prev = await db.getProfile().catch(() => null);
      const p = auth.toProfile(session.user, prev);
      p.provider = provider;
      await db.setProfile(p);
      resetScanInFlight(accountId(stRef.current.profile));
      set({
        profile: p, authBusy: null, authError: null, authErrorCode: null, authErrorSupport: false, authNotice: null,
        socialNicknamePrompt: null, authName: '', authEmail: '', authPassword: '', authPasswordConfirm: '',
        ...(clearedUnconfirmed ? { unconfirmedDeletionUserId: null } : null),
        ...WELCOME,
      });
    } catch (e) {
      const code = auth.errorCode(e);
      if (code === 'invalid_or_expired_signup_token' || code === 'account_exists_with_different_method') {
        dropSignup();
        set({
          authBusy: null, socialNicknamePrompt: null, authName: '',
          authError: auth.errorMessage(e, { flow: 'login' }), authErrorCode: code, authErrorSupport: auth.errorNeedsSupport(e),
        });
        return;
      }
      set({ authBusy: null, authError: auth.errorMessage(e, { flow: 'login' }), authErrorCode: code, authErrorSupport: auth.errorNeedsSupport(e) });
    }
  }, [dropSignup, resetScanInFlight, set, socialLogin]);

  const cancelSocialNickname = useCallback(() => {
    dropSignup();
    set({ socialNicknamePrompt: null, authName: '', authError: null, authErrorCode: null, authErrorSupport: false });
  }, [dropSignup, set]);

  const logout = useCallback(() => {
    if (stRef.current.accountDeleting) return;
    accountGenRef.current += 1;
    resetScanInFlight(accountId(stRef.current.profile));
    dropSignup();
    void setAiConsentScope(null);
    // 서버 refresh 폐기(실패 무시) + 기기 토큰 제거 (문서 §7·§9.9)
    auth.logout().catch(() => { /* 로컬 정리는 auth.logout 내부에서 보장 */ });
    db.clearProfile();
    // 시음 기록은 계정 전환 effect가 새 계정(anon) 기준으로 재로드 — 별자리·지구본 초기화. 고른 별의 카드도 함께 닫는다
    set({
      profile: null, sel: null, focus: null, authView: 'login', authName: '', authEmail: '', authPassword: '', authPasswordConfirm: '',
      authError: null, authErrorCode: null, authErrorSupport: false, authNotice: null, socialNicknamePrompt: null, welcome: null, newcomer: false,
    });
  }, [dropSignup, resetScanInFlight, set]);

  // 회원 탈퇴 (App Store 5.1.1(v)) — DELETE 요청부터 결과가 확정될 때까지 전체 화면 진행 표시로 다른 조작을 막는다(원칙 B).
  const deleteAccount = useCallback(async (target?: auth.DeleteAccountTarget) => {
    if (stRef.current.accountDeleting) return;
    const cur = stRef.current;
    const snap = auth.getSessionSnapshot();
    const expectedUserId = target?.userId ?? snap?.userId ?? cur.profile?.sub;
    const expectedEpoch = target?.epoch ?? snap?.epoch;
    if (!expectedUserId || !snap || snap.userId !== expectedUserId || (cur.profile?.sub && cur.profile.sub !== expectedUserId)) {
      throw new auth.AuthError('session_changed', 'profile and session mismatch before account deletion');
    }
    const startGen = accountGenRef.current;
    const extraFileUris = [cur.photo, cur.capture].filter((u): u is string => typeof u === 'string' && u.length > 0);
    set({ accountDeleting: true });
    let res: auth.RunAccountDeletionResult;
    try {
      res = await auth.runAccountDeletion(
        { userId: expectedUserId, epoch: expectedEpoch },
        { accountId: expectedUserId, extraFileUris },
      );
    } catch (e) {
      if (auth.errorCode(e) === 'deletion_unconfirmed') {
        set({ unconfirmedDeletionUserId: expectedUserId, accountDeleting: false });
      } else {
        set({ accountDeleting: false });
      }
      throw e;
    }
    const stillSameAccount =
      res.clearedActiveSession &&
      accountGenRef.current === startGen &&
      !auth.getSession() &&
      (!stRef.current.profile?.sub || stRef.current.profile.sub === expectedUserId);
    if (stillSameAccount) {
      dropSignup();
      resetSignedOutAfterDelete();
    } else {
      set({ accountDeleting: false });
    }
  }, [dropSignup, resetSignedOutAfterDelete, set]);

  // 응답 미확인 상태에서 사용자가 직접 "기기 데이터 삭제"를 선택한 경우 보류된 그 계정의 데이터만 정리한다.
  const discardLocalAccountData = useCallback(async (target?: auth.DeleteAccountTarget) => {
    if (stRef.current.accountDeleting) return;
    const cur = stRef.current;
    const snap = auth.getSessionSnapshot();
    const userId = target?.userId ?? cur.unconfirmedDeletionUserId ?? snap?.userId ?? cur.profile?.sub;
    if (!userId) return;
    const startGen = accountGenRef.current;
    const extraFileUris = cur.profile?.sub === userId
      ? [cur.photo, cur.capture].filter((u): u is string => typeof u === 'string' && u.length > 0)
      : [];
    set({ accountDeleting: true });
    let clean: auth.AccountCleanupResult;
    try {
      clean = await auth.discardUnconfirmedLocalData(userId, { targetEpoch: target?.epoch, extraFileUris });
    } catch (e) {
      set({ accountDeleting: false });
      throw e;
    }
    if (clean.complete) {
      set((s) => (s.unconfirmedDeletionUserId === userId ? { unconfirmedDeletionUserId: null } : {}));
    }
    const stillSameAccount =
      clean.clearedActiveSession &&
      accountGenRef.current === startGen &&
      !auth.getSession() &&
      (!stRef.current.profile?.sub || stRef.current.profile.sub === userId);
    if (stillSameAccount) {
      dropSignup();
      resetSignedOutAfterDelete();
    } else {
      set({ accountDeleting: false });
    }
  }, [dropSignup, resetSignedOutAfterDelete, set]);

  // 이메일 인증 링크 수신 — 콜드스타트(메일 앱에서 탭해 앱이 새로 뜸)와 포그라운드(이미 실행 중) 둘 다 처리.
  // 백엔드 v0.2 §5.1 링크 형태:
  //   Android 개발  bottleuniverse://verify?token=...
  //   Expo Web      http://localhost:8081/auth/verify-email?token=...   (백엔드 EMAIL_VERIFICATION_URL 로 전달한 경로)
  //   Android 운영  https://auth.<도메인>/auth/verify-email?token=...  (App Link — app.config.js 가 intent filter 주입)
  useEffect(() => {
    if (!EMAIL_AUTH_ENABLED) return;
    const handle = (url: string | null) => {
      if (!url) return;
      const parsed = Linking.parse(url);
      // 웹의 Linking.parse 는 URLSearchParams 가 이미 decode 한 값을 한 번 더 decodeURIComponent 한다 —
      // 백엔드 v0.2 §5.1 "이미 decode 한 token 은 다시 decode 하지 않는다"에 맞춰 웹은 URLSearchParams 값을 그대로 쓴다.
      const token = Platform.OS === 'web' ? new URL(url).searchParams.get('token') : parsed.queryParams?.token;
      const path = (parsed.path || '').replace(/^\/+|\/+$/g, '');
      const isVerify = path === 'verify' || parsed.hostname === 'verify' || path === 'auth/verify-email';
      if (!isVerify || typeof token !== 'string' || !token) return;
      // 웹: 주소창·히스토리에 token 이 남지 않게 지운다(1회용이라도 화면 공유·새로고침 시 재제출 방지).
      if (Platform.OS === 'web' && typeof window !== 'undefined') window.history.replaceState(null, '', '/');
      verifyEmailToken(token);
    };
    Linking.getInitialURL().then(handle);
    const sub = Linking.addEventListener('url', ({ url }) => handle(url));
    return () => sub.remove();
  }, [verifyEmailToken]);

  const mode: UniMode = st.uniMode || 'space';
  const dark = mode === 'space';

  const value = useMemo<StoreValue>(
    () => ({
      st, set, startScan, cancelScan, pickCandidate, closeScanResult, discardScanPhoto, scanManualSearch, scanWebSearch, registerManual, registerTasting,
      goBottle, setTastes, setLike, endWelcome, markTasted, unmarkTasted, openProduct, login, emailLogin, emailSignup, resendVerification, verifyEmailToken, dismissEmailVerify,
      socialLogin, submitSocialNickname, cancelSocialNickname, logout, deleteAccount, discardLocalAccountData, mode, dark,
    }),
    [
      st, set, startScan, cancelScan, pickCandidate, closeScanResult, discardScanPhoto, scanManualSearch, scanWebSearch, registerManual, registerTasting,
      goBottle, setTastes, setLike, endWelcome, markTasted, unmarkTasted, openProduct, login, emailLogin, emailSignup, resendVerification, verifyEmailToken, dismissEmailVerify,
      socialLogin, submitSocialNickname, cancelSocialNickname, logout, deleteAccount, discardLocalAccountData, mode, dark,
    ],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useBU(): StoreValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useBU must be used within BUProvider');
  return v;
}

// 물러나거나 다른 화면에 가려진 화면 — 마지막 상태를 붙잡아 둔다. 사라지는 동안 계정이 바뀌거나 술이 기록돼도 내용이 바뀌어 번쩍이지 않게.
// 물러나는 중인지는 바깥의 Swap 이 알려 준다(Leaving). 다른 까닭으로 붙잡을 때는 on
export function Still({ on = false, children }: { on?: boolean; children: React.ReactNode }) {
  const live = useContext(Ctx), kept = useRef(live), leaving = useContext(Leaving);
  if (!on && !leaving) kept.current = live;
  return <Ctx.Provider value={kept.current}>{children}</Ctx.Provider>;
}

// 공용 파생 헬퍼 — 여러 화면에서 반복되는 계산
export const isDrunk = (id: string) => BU.drunk.has(id);
export const deltaF = (v: number) => (v >= 0 ? '▲ ' : '▼ ') + Math.abs(v).toFixed(1) + '%';
