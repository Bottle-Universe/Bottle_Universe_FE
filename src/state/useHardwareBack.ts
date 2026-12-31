// useHardwareBack — Android 기기 뒤로가기. 이 앱은 Android 입장에서 화면이 하나(탭·서브 화면은 앱 상태로 그림)라,
// 처리하지 않으면 뒤로가기 한 번에 앱이 닫힌다. 위에 떠 있는 것부터 하나씩 닫고, 더 닫을 게 없으면
// "한 번 더 누르면 종료" 안내 후 2초 안에 다시 누를 때만 종료한다.
// 리뷰 작성 창처럼 화면 안쪽 상태는 그 컴포넌트가 직접 BackHandler 를 등록한다(나중에 등록한 것이 먼저 받음).
import { tr } from '../i18n';
import { useEffect, useRef } from 'react';
import { BackHandler, Platform, ToastAndroid } from 'react-native';
import { bus } from '../lib/events';
import type { BUState } from './store';
import { closeAuthPatch } from './authNav';
import { parentPage } from './pages';

type Setter = (patch: Partial<BUState> | ((s: BUState) => Partial<BUState>)) => void;

const EXIT_WINDOW_MS = 2000;

// 한 단계 뒤로 — 처리했으면 true. 순수 함수라 테스트하기 쉽게 상태와 동작만 받는다.
export function backStep(
  s: BUState,
  set: Setter,
  emitCountryClear: () => void,
  onCancelSocialNickname?: () => void,
): boolean {
  if (s.accountDeleting) return true;
  if (s.emailVerify) { set({ emailVerify: null }); return true; }
  // 닉네임 입력 — 첫 화면과 로그인 화면 어느 쪽에서든 그 위에 뜬다. 닫으면 그 화면으로
  if (s.socialNicknamePrompt) {
    if (s.authBusy) return true; // 이름을 보내고 답을 기다리는 중 — 화면의 취소 버튼처럼 잠근다
    if (onCancelSocialNickname) onCancelSocialNickname();
    else set({ socialNicknamePrompt: null, authName: '', authError: null, authErrorCode: null, authErrorSupport: false });
    return true;
  }
  if (s.welcome) return false; // 온보딩 — 안쪽 단계는 WelcomeScreen 이 처리한다. 뒤에 가려진 화면은 건드리지 않는다
  if (s.scanResultOn) { set({ scanResultOn: false }); return true; }
  if (s.page === 'auth') {
    // 로그인 화면 안쪽부터: 가입 화면 → 로그인 화면 닫기(열기 전 화면으로)
    if (s.authView === 'signup') { set({ authView: 'login', authError: null, authErrorCode: null, authErrorSupport: false }); return true; }
    set(closeAuthPatch(s)); return true;
  }
  if (s.page) { set({ page: s.page === 'detail' ? s.backTo ?? null : parentPage(s.page), backTo: null }); return true; }
  if (s.tab === 'universe') {
    if (s.searchOn) { set({ searchOn: false, q: '' }); return true; }
    if (s.filterOn) { set({ filterOn: false }); return true; }
    if (s.hintOn) { set({ hintOn: false }); return true; }
    if (s.sel) { set({ sel: null, focus: null }); return true; }
    if (s.country) { emitCountryClear(); return true; }
    if (s.uniMode === 'globe') { set({ uniMode: 'space' }); return true; }
  }
  if (s.liking) { set({ tab: 'find' }); return true; } // 좋아요 고르기를 연 탐색 탭으로
  if (s.shelf) { set({ shelf: null }); return true; } // 열어 둔 전체 목록을 닫고 그 탭의 첫 화면으로
  if (s.tab === 'find' && s.finding) { set({ finding: null }); return true; } // 이름 검색이나 길잡이가 권한 술을 닫고 추천으로
  if (s.tab !== 'universe') { set({ tab: 'universe' }); return true; }
  return false;
}

export function useHardwareBack(st: BUState, set: Setter, cancelSocialNickname?: () => void): void {
  const stRef = useRef(st);
  stRef.current = st;
  const cancelRef = useRef(cancelSocialNickname);
  cancelRef.current = cancelSocialNickname;
  const lastExitTry = useRef(0);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (backStep(stRef.current, set, () => bus.emit('bu-country-clear'), cancelRef.current)) return true;
      const now = Date.now();
      if (now - lastExitTry.current < EXIT_WINDOW_MS) return false; // 두 번째 — 기본 동작(종료)
      lastExitTry.current = now;
      ToastAndroid.show(tr('Press back again to exit', '한 번 더 누르면 종료돼요'), ToastAndroid.SHORT);
      return true;
    });
    return () => sub.remove();
  }, [set]);
}
