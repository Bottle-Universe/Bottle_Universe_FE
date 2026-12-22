// 로그인 화면 — Google/카카오 소셜 로그인이 메인. 이메일 로그인은 EMAIL_AUTH_ENABLED 로 켜고 끈다(지금은 꺼 둠).
// 신규 소셜 계정은 서버가 nickname_required 로 답하면 닉네임 화면(SocialNicknameScreen)으로 이어진다.
// 로그인 전용 화면(AuthScreen)이 st.authView==='login' 일 때 렌더한다.
import React from 'react';
import { Platform, Pressable, View } from 'react-native';
import { C, brand, ink } from '../theme/tokens';
import { useBU } from '../state/store';
import { Btn, Field, FormNotice, OrDivider, T } from '../components/ui';
import { AppleSignInButton, SocialButton } from '../components/SocialButton';
import { EMAIL_AUTH_ENABLED } from '../auth/features';
import { Reveal } from '../components/Motion';
import { openPrivacyPolicy, openSupportPage } from '../legal/privacy';
import { tr } from '../i18n';

// 인증 메일 재발송 버튼을 보여줄 오류 — 미인증 로그인, 발송 실패(503), 이미 가입된 이메일(409),
// 만료·사용된 인증 링크(400) (백엔드 v0.2 §5·§7, 이메일 §6 "링크 무효 안내 후 재발송")
const RESEND_CODES = ['email_not_verified', 'email_delivery_failed', 'email_already_registered', 'invalid_or_expired_verification_token'];

export default function LoginScreen() {
  const { st, set, emailLogin, socialLogin, resendVerification, login } = useBU();
  const busy = st.authBusy;
  const canSubmit = st.authEmail.trim().length > 0 && st.authPassword.length > 0;

  // iOS: Apple 로그인을 최상단에 배치(HIG 4.8). 그 아래 카카오·Google
  const social = (
    <View style={{ gap: 12 }}>
      <AppleSignInButton busy={busy === 'apple'} disabled={!!busy} onPress={() => socialLogin('apple')} />
      <SocialButton kind="kakao" busy={busy === 'kakao'} disabled={!!busy}
        label={busy === 'kakao' ? tr('Connecting…', '연결 중…') : tr('Continue with Kakao', '카카오로 계속하기')}
        onPress={() => socialLogin('kakao')} />
      <SocialButton kind="google" busy={busy === 'google'} disabled={!!busy}
        label={busy === 'google' ? tr('Connecting…', '연결 중…') : tr('Continue with Google', 'Google로 계속하기')}
        onPress={() => socialLogin('google')} />
    </View>
  );

  // 인트로와 같은 리듬: 브랜드는 위쪽 가운데, 로그인 수단은 아래에 모은다.
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 0.16, minHeight: 12 }} />
      <Reveal index={0} dy={18} style={{ alignItems: 'center' }}>
        <T accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit
          style={{ fontFamily: Platform.OS === 'ios' ? 'Baskerville' : 'serif', fontSize: 44, letterSpacing: -1.4, textAlign: 'center' }}>Bottle Universe</T>
        {/* 부제는 첫 화면(IntroScreen)과 같은 문구·모양 */}
        <T style={{ marginTop: 14, fontFamily: brand.serif, fontSize: 15, lineHeight: 22, letterSpacing: 1.2, color: '#f7eee9', opacity: 0.86, textAlign: 'center' }}>
          {tr('Every tasting leaves a star.', '한 잔의 기억이 별이 되는 곳')}
        </T>
      </Reveal>
      <View style={{ flex: 1, minHeight: 40 }} />

      <Reveal index={1} style={{ gap: 14, paddingHorizontal: 10 }}>
        {social}

        {st.authNotice ? <FormNotice tone="info">{st.authNotice}</FormNotice> : null}
        {st.authError ? <FormNotice tone="error">{st.authError}</FormNotice> : null}
        {st.authError && st.authErrorSupport ? (
          <Btn
            kind="ghost"
            label={tr('Contact support', '고객지원 문의')}
            onPress={openSupportPage}
            style={{ alignSelf: 'flex-start', minHeight: 36, paddingHorizontal: 0, paddingVertical: 4, marginTop: -8 }}
            textStyle={{ fontSize: 13, color: C.accent700, textDecorationLine: 'underline' }}
          />
        ) : null}

        {EMAIL_AUTH_ENABLED && (
          <>
            <OrDivider />
            <Field
              label={tr('Email', '이메일')}
              value={st.authEmail}
              // 재발송으로 복구하는 오류면 이메일을 고치는 동안에도 재발송 버튼을 남긴다
              // (인증 링크 실패로 넘어오면 이메일 칸이 비어 있어 여기서 입력해야 한다)
              onChangeText={(v) => set((s) => ({
                authEmail: v, authError: null, authErrorSupport: false,
                authErrorCode: RESEND_CODES.includes(s.authErrorCode ?? '') ? s.authErrorCode : null,
              }))}
              placeholder="you@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Field
              label={tr('Password', '비밀번호')}
              value={st.authPassword}
              onChangeText={(v) => set({ authPassword: v, authError: null, authErrorCode: null, authErrorSupport: false })}
              placeholder="••••••••"
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
            />
            {RESEND_CODES.includes(st.authErrorCode ?? '') ? (
              <Btn
                kind="ghost"
                label={busy === 'email' ? tr('Sending…', '보내는 중…') : tr('Resend verification email', '인증 메일 다시 보내기')}
                disabled={!!busy}
                onPress={resendVerification}
                style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }}
              />
            ) : null}
            <Btn
              kind="secondary"
              block
              label={busy === 'email' ? tr('Logging in…', '로그인 중…') : tr('Log in with email', '이메일로 로그인')}
              disabled={!canSubmit || !!busy}
              onPress={emailLogin}
            />
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
              <T style={{ fontSize: 11, color: ink(55) }}>{tr('New here?', '처음이신가요?')}</T>
              <Btn
                kind="ghost"
                label={tr('Create an account', '계정 만들기')}
                onPress={() => set({ authView: 'signup', authError: null, authErrorCode: null, authErrorSupport: false, authNotice: null })}
                textStyle={{ fontSize: 11 }}
              />
            </View>
          </>
        )}

        <Pressable accessibilityRole="button" onPress={login} disabled={!!busy} hitSlop={6}
          style={({ pressed }) => [{ minHeight: 50, marginTop: -6, alignItems: 'center', justifyContent: 'center' },
            busy && { opacity: 0.45 }, pressed && { opacity: 0.6 }]}>
          <T sb style={{ fontSize: 15, color: C.muted, textAlign: 'center' }}>
            {tr('Continue as guest', '게스트로 둘러보기')}
          </T>
        </Pressable>
        <Pressable accessibilityRole="link" onPress={openPrivacyPolicy} hitSlop={8}
          style={({ pressed }) => [{ alignSelf: 'center', paddingVertical: 2, marginTop: -8, opacity: pressed ? 0.6 : 0.75 }]}>
          <T style={{ fontSize: 11.5, color: C.muted, textDecorationLine: 'underline' }}>
            {tr('Privacy policy', '개인정보처리방침')}
          </T>
        </Pressable>
      </Reveal>
    </View>
  );
}
