// 이메일 인증 링크 결과 오버레이 — 인증 링크로 앱/웹이 열렸을 때 전체화면으로 표시.
// store.tsx 의 verifyEmailToken() 이 진행 상태를 채우고, 이 화면은 그 상태를 보여주기만 한다.
// 백엔드 v0.2: 인증 성공 = 즉시 로그인(토큰 발급)이라 성공 화면은 계정 탭으로 바로 보낸다.
import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { C, ink } from '../theme/tokens';
import { useBU } from '../state/store';
import { Btn, T } from '../components/ui';
import { tr } from '../i18n';

export default function EmailVerifyScreen() {
  const { st, dismissEmailVerify, set } = useBU();
  const v = st.emailVerify;
  if (!v) return null;

  // 메일 링크로 앱/웹을 새로 열면 첫 진입 인트로(introOn)가 떠 있으므로 함께 닫는다.
  // 성공: 이미 로그인됨 → 계정 탭.
  const start = () => {
    dismissEmailVerify();
    set({ introOn: false, tab: 'acct', page: null });
  };
  // 실패: 로그인 화면에서 오류 안내 + 재발송(store 가 authError/authErrorCode 를 남김).
  // 새로 연 브라우저는 데모(고스트) 계정이라 계정 탭이 로그인 화면이 아니므로 고스트면 비워 로그인 화면을 띄운다.
  // (콜드스타트 때 프로필 로드가 인증 응답보다 늦게 끝날 수 있어, store 가 아니라 사용자가 누르는 이 시점에 처리한다.)
  const goToLogin = () => {
    dismissEmailVerify();
    set((s) => ({ introOn: false, tab: 'acct', page: null, authView: 'login', profile: s.profile?.ghost ? null : s.profile }));
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 }}>
      {v.status === 'verifying' && (
        <>
          <ActivityIndicator color={C.accent} />
          <T sb style={{ fontSize: 15, marginTop: 16, textAlign: 'center' }}>{tr('Verifying your email…', '이메일 인증 중…')}</T>
        </>
      )}
      {v.status === 'success' && (
        <>
          <T sb style={{ fontSize: 19, textAlign: 'center' }}>{tr('Email verified', '이메일 인증 완료')}</T>
          <T style={{ fontSize: 12, color: ink(60), marginTop: 8, textAlign: 'center', lineHeight: 18 }}>
            {tr('Your email is verified and you’re signed in.', '인증이 완료되어 로그인되었습니다.')}
          </T>
          <Btn kind="primary" label={tr('Get started', '시작하기')} onPress={start} style={{ marginTop: 28 }} />
        </>
      )}
      {v.status === 'error' && (
        <>
          <T sb style={{ fontSize: 19, textAlign: 'center' }}>{tr('Verification failed', '인증에 실패했습니다')}</T>
          <T style={{ fontSize: 12, color: ink(60), marginTop: 8, textAlign: 'center', lineHeight: 18 }}>
            {v.message || tr('The link may have expired or already been used. Request a new verification email from the login screen.', '링크가 만료되었거나 이미 사용되었을 수 있습니다. 로그인 화면에서 인증 메일을 다시 받아 보세요.')}
          </T>
          <Btn kind="primary" label={tr('Go to login', '로그인 화면으로')} onPress={goToLogin} style={{ marginTop: 28 }} />
        </>
      )}
    </View>
  );
}
