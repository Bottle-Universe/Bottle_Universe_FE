// 로그인·회원가입 전용 화면 (page 'auth') — 인트로의 "로그인하기", 계정 탭·설정의 로그인, 리뷰 쓰기 등에서 연다.
// 로그인에 성공하면(고스트가 아닌 프로필이 생기면) 스스로 닫히고 열기 전 화면으로 돌아간다.
import React, { useEffect, useRef } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { C } from '../theme/tokens';
import { useBU } from '../state/store';
import { useAtlasInsets } from '../theme/useAtlasInsets';
import { closeAuthPatch, isSignedIn } from '../state/authNav';
import { CloseBar, Overline, T } from '../components/ui';
import { Cosmos } from '../components/Cosmos';
import { LoginBackground } from '../components/LoginBackground';
import { Hideable, Reveal } from '../components/Motion';
import { UnconfirmedDeletionBanner } from '../components/UnconfirmedDeletionBanner';
import LoginScreen from './LoginScreen';
import SignUpScreen from './SignUpScreen';
import { tr } from '../i18n';
import { getSession } from '../auth';
import { EMAIL_AUTH_ENABLED } from '../auth/features';

export default function AuthScreen() {
  const { st, set } = useBU();
  const insets = useAtlasInsets();
  const close = () => set(closeAuthPatch);

  // 열 때 이미 로그인돼 있었다면 닫지 않는다 — 로그인 상태가 새로 생겼을 때만 닫는다.
  // 게스트는 프로필이 이미 있어서, 서버 세션이 새로 생겼는지도 본다.
  const before = useRef({ profile: isSignedIn(st.profile), session: !!getSession() }).current;
  useEffect(() => {
    if ((!before.profile && isSignedIn(st.profile)) || (!before.session && getSession())) set(closeAuthPatch);
  }, [st.profile, set, before]);

  // 이메일 가입이 꺼져 있으면 가입 화면 대신 로그인(소셜) 화면을 보여 준다 — 소셜은 첫 로그인 때 계정이 만들어진다.
  // 닉네임이 필요한 새 계정이면 글과 버튼만 거두고, 온보딩(WelcomeScreen)이 이 화면 위에서 이어받는다.
  const view = EMAIL_AUTH_ENABLED && st.authView === 'signup' ? 'signup' : 'login';

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {view === 'login' ? <LoginBackground /> : <Cosmos />}
      <Hideable hidden={!!st.socialNicknamePrompt} style={{ flex: 1 }}>
      <CloseBar onPress={close} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {view === 'login' ? (
          // 로그인 — 로고는 밤하늘 위에, 버튼은 모래 언덕 아래에 고정(스크롤 비활성).
          <View style={{ flex: 1, paddingHorizontal: 22, paddingBottom: insets.bottom + 10, gap: 10 }}>
            <UnconfirmedDeletionBanner />
            <LoginScreen />
          </View>
        ) : (
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingHorizontal: 22, paddingTop: 6, paddingBottom: 48 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Reveal index={0} key={view}>
              <Overline>Bottle Universe</Overline>
              <T sb accessibilityRole="header" style={{ fontSize: 28, letterSpacing: -0.6, marginTop: 4, marginBottom: 6 }}>{tr('Create account', '회원가입')}</T>
            </Reveal>
            <Reveal index={1} key={view + '-form'}>
              <SignUpScreen />
            </Reveal>
          </ScrollView>
        )}
      </KeyboardAvoidingView>
      </Hideable>
    </View>
  );
}
