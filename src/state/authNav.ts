// 로그인 화면(page 'auth') 열기·닫기와 로그인 여부 판단 — 순수 함수라 테스트에서 그대로 쓴다.
// 저장된 계정이 없으면 앱은 고스트(데모) 프로필로 시작하므로, "로그인됨" = 고스트가 아닌 프로필이 있는 상태다.
import type { BUState, Profile } from './store';
import { tr } from '../i18n';

export const isSignedIn = (p: Profile | null | undefined): boolean => !!p && !p.ghost;

// 시음 기록 버튼의 글자 — 회원(store 의 isMember)이 아니면 눌렀을 때 로그인 화면이 열린다
export const recordLabel = (member: boolean, label: string): string => (member ? label : tr('Log in to add', '로그인하고 기록하기'));

// 지금 보던 서브 화면(상세 등)을 기억해 두고 로그인 화면을 연다. 오류·안내 문구는 그대로 둔다
// (이메일 인증 링크 실패처럼 안내를 들고 들어오는 경우가 있다).
export function openAuthPatch(s: BUState): Partial<BUState> {
  if (s.page === 'auth') return {};
  return { page: 'auth', authReturn: { page: s.page, backTo: s.backTo }, authView: 'login', socialNicknamePrompt: null };
}

// 로그인 화면을 닫고 열기 전 화면으로 돌아간다. 입력 중이던 비밀번호와 문구는 비운다.
export function closeAuthPatch(s: BUState): Partial<BUState> {
  return {
    page: s.authReturn?.page ?? null, backTo: s.authReturn?.backTo ?? null, authReturn: null,
    authView: 'login', socialNicknamePrompt: null, authPassword: '', authPasswordConfirm: '',
    authError: null, authErrorCode: null, authErrorSupport: false, authNotice: null,
  };
}

// 사진첩에서 고른 사진과 자르기 상태를 비우는 패치 — 카메라로 돌아가기, 등록 완료, 계정 전환에서 같이 쓴다.
export const NO_PHOTO = { photo: null, photoOwner: null, photoSize: null, photoCrop: null, scanIntent: null } as const;

// 계정·세션이 바뀔 때 진행 중 스캔 잠금과 이전 계정의 사진·캡처·결과를 모두 비우는 상태 패치.
export function resetScanPatch(
  s: Pick<BUState, 'scanning' | 'scanReady' | 'scanResultOn' | 'photo' | 'photoOwner' | 'capture' | 'scanResult'>,
): Partial<BUState> {
  if (!s.scanning && !s.scanReady && !s.scanResultOn && !s.photo && !s.photoOwner && !s.capture && !s.scanResult) {
    return {};
  }
  return { ...NO_PHOTO, scanning: false, scanReady: false, scanResultOn: false, capture: null, scanResult: null };
}
