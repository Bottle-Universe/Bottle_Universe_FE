// 이메일 인증 링크 결과 오버레이 — 인증 링크로 앱/웹이 열렸을 때 전체화면으로 표시.
// store.tsx 의 verifyEmailToken() 이 진행 상태를 채우고, 이 화면은 그 상태를 보여주기만 한다.
// 백엔드 v0.2: 인증 성공 = 즉시 로그인(토큰 발급)이라 성공 화면은 계정 탭으로 바로 보낸다.
import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { C, ink } from '../theme/tokens';
import { useBU } from '../state/store';
import { Btn, T } from '../components/ui';

export default function EmailVerifyScreen() {
  const { st, dismissEmailVerify, set } = useBU();
  const v = st.emailVerify;
  if (!v) return null;

  const goToLogin = () => {
    dismissEmailVerify();
    set({ tab: 'acct', page: null, authView: 'login' });
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32 }}>
      {v.status === 'verifying' && (
        <>
          <ActivityIndicator color={C.accent} />
          <T sb style={{ fontSize: 15, marginTop: 16, textAlign: 'center' }}>이메일 인증 중…</T>
        </>
      )}
      {v.status === 'success' && (
        <>
          <T sb style={{ fontSize: 19, textAlign: 'center' }}>이메일 인증 완료</T>
          <T style={{ fontSize: 12, color: ink(60), marginTop: 8, textAlign: 'center', lineHeight: 18 }}>
            인증이 완료되어 로그인되었습니다.
          </T>
          <Btn kind="primary" label="시작하기" onPress={goToLogin} style={{ marginTop: 28 }} />
        </>
      )}
      {v.status === 'error' && (
        <>
          <T sb style={{ fontSize: 19, textAlign: 'center' }}>인증에 실패했습니다</T>
          <T style={{ fontSize: 12, color: ink(60), marginTop: 8, textAlign: 'center', lineHeight: 18 }}>
            {v.message || '링크가 만료되었거나 이미 사용되었을 수 있습니다. 로그인 화면에서 인증 메일을 다시 받아 보세요.'}
          </T>
          <Btn kind="primary" label="로그인 화면으로" onPress={goToLogin} style={{ marginTop: 28 }} />
        </>
      )}
    </View>
  );
}
