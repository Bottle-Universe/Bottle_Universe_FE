import React, { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useAtlasInsets } from '../theme/useAtlasInsets';
import { useBU } from '../state/store';
import { isSignedIn, openAuthPatch } from '../state/authNav';
import { C, brand } from '../theme/tokens';
import { Btn, FormNotice, T } from '../components/ui';
import { AppleSignInButton, SocialButton } from '../components/SocialButton';
import { UnconfirmedDeletionBanner } from '../components/UnconfirmedDeletionBanner';
import { LoginBackground } from '../components/LoginBackground';
import { Reveal } from '../components/Motion';
import { openPrivacyPolicy, openSupportPage } from '../legal/privacy';
import { tr } from '../i18n';

// 첫 진입 랜딩 — 로그인돼 있으면 App 이 곧바로 닫아 앱으로 들어간다(이 화면은 세션 확인 동안만 비친다).
// 로그인 안 됨(고스트·프로필 없음)이면 여기서 바로 카카오·Google 로그인 또는 게스트 둘러보기를 고른다.
// 소셜 로그인에 성공하면 App 이 인트로를 닫는다. 신규 계정이라 닉네임이 필요하면 로그인 화면의 닉네임 단계로 넘긴다.
export default function IntroScreen() {
  const insets = useAtlasInsets();
  const { width, height } = useWindowDimensions();
  const { st, set, socialLogin } = useBU();
  const busy = st.authBusy;
  // 세션 확인이 끝나기 전에는 버튼을 숨긴다(로그인된 사용자에게 선택지가 잠깐 비치지 않게).
  const guest = st.authReady && !isSignedIn(st.profile);
  const explore = () => set({ introOn: false, tab: 'universe', uniMode: 'space', authError: null, authErrorCode: null, authErrorSupport: false });

  useEffect(() => {
    if (!st.socialNicknamePrompt) return;
    // openAuthPatch 는 닉네임 단계를 지우므로, 진행 중인 provider 를 다시 얹어 닉네임 화면으로 연다.
    set((s) => ({ introOn: false, tab: 'universe', uniMode: 'space', ...openAuthPatch(s), socialNicknamePrompt: s.socialNicknamePrompt }));
  }, [st.socialNicknamePrompt, set]);

  return (
    <View style={{ flex: 1, backgroundColor: C.night }}>
      <LoginBackground play={guest} />
      <View style={{ flex: 1, paddingHorizontal: 26, paddingTop: Math.max(insets.headerTop + 24, height * 0.205), paddingBottom: insets.bottom + 14 }}>
        <Reveal index={0} delay={120} dy={18} style={{ alignItems: 'center' }}>
          <T accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit style={{
            fontFamily: Platform.OS === 'ios' ? 'Baskerville' : 'serif', fontSize: Math.min(52, width * 0.135), letterSpacing: -1.7, textAlign: 'center' }}>Bottle Universe</T>
          <T style={{ marginTop: 14, fontFamily: brand.serif, fontSize: 15, lineHeight: 22, letterSpacing: 1.2, color: '#f7eee9', opacity: 0.86, textAlign: 'center' }}>
            {tr('Every tasting leaves a star.', '한 잔의 기억이 별이 되는 곳')}
          </T>
        </Reveal>
        <View style={{ flex: 1 }} />
        {guest ? (
          <Reveal index={0} delay={420} style={{ paddingHorizontal: 6, gap: 12 }}>
            <UnconfirmedDeletionBanner />
            {/* iOS: Apple 로그인을 최상단에 배치(HIG 4.8). 그 아래 카카오·Google */}
            <AppleSignInButton busy={busy === 'apple'} disabled={!!busy} onPress={() => socialLogin('apple')} />
            <SocialButton kind="kakao" busy={busy === 'kakao'} disabled={!!busy}
              label={busy === 'kakao' ? tr('Connecting…', '연결 중…') : tr('Continue with Kakao', '카카오로 계속하기')}
              onPress={() => socialLogin('kakao')} />
            <SocialButton kind="google" busy={busy === 'google'} disabled={!!busy}
              label={busy === 'google' ? tr('Connecting…', '연결 중…') : tr('Continue with Google', 'Google로 계속하기')}
              onPress={() => socialLogin('google')} />
            {st.authNotice ? <View style={{ alignItems: 'center' }}><FormNotice tone="info">{st.authNotice}</FormNotice></View> : null}
            {st.authError ? (
              <View style={{ alignItems: 'center', gap: 4 }}>
                <FormNotice tone="error">{st.authError}</FormNotice>
                {st.authErrorSupport ? (
                  <Btn
                    kind="ghost"
                    label={tr('Contact support', '고객지원 문의')}
                    onPress={openSupportPage}
                    style={{ minHeight: 36, paddingVertical: 4 }}
                    textStyle={{ fontSize: 13, color: C.accent700, textDecorationLine: 'underline' }}
                  />
                ) : null}
              </View>
            ) : null}
            <Pressable accessibilityRole="button" onPress={explore} disabled={!!busy} hitSlop={6}
              style={({ pressed }) => [styles.text, busy && { opacity: 0.45 }, pressed && { opacity: 0.6 }]}>
              <T sb style={styles.label}>{tr('Continue as guest', '게스트로 둘러보기')}</T>
            </Pressable>
            <Pressable accessibilityRole="link" onPress={openPrivacyPolicy} hitSlop={8}
              style={({ pressed }) => [{ alignSelf: 'center', paddingVertical: 2, marginTop: -8, opacity: pressed ? 0.6 : 0.75 }]}>
              <T style={{ fontSize: 11.5, color: C.muted, textDecorationLine: 'underline' }}>
                {tr('Privacy policy', '개인정보처리방침')}
              </T>
            </Pressable>
          </Reveal>
        ) : <View style={{ height: 180 }} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // 게스트 — 배경 없는 텍스트 버튼
  text: { minHeight: 48, marginTop: -2, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 15, textAlign: 'center', color: C.muted },
});
