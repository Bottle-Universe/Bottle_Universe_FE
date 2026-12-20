// 회원가입 화면 — 이메일 가입 + Google/Kakao 가입.
// 로그인 전용 화면(AuthScreen)이 st.authView==='signup' 일 때 렌더한다.
// 소셜 가입은 명세 §9-7 대로 provider 인증 "전에" 닉네임을 받는다 — 맨 위 Nickname 을 이메일/소셜이 공용으로 쓰고,
// "Sign up with ~" 는 그 닉네임을 OAuth 요청에 실어 보낸다(브라우저 왕복 1번). 이미 가입된 소셜 계정이면
// 백엔드가 기존 사용자로 로그인시킨다(문서 §4 "기존 소셜 계정 로그인에서는 생략 가능").
// 로그인 화면의 "Continue with ~" 는 닉네임 없이 보내고, 신규 계정이면 422 nickname_required → SocialNicknameScreen(문서 §8).
//
// 닉네임 규칙(2~20자, 한글·영문·숫자·밑줄)과 "이메일 인증 전 로그인 차단"은 백엔드 로드맵 §3.2 서술 기준.
// 비밀번호 10~128자 — 백엔드 v0.2 §5 가입 규칙. 최종 판정은 서버(422 validation_error).
import React from 'react';
import { Pressable, View } from 'react-native';
import { C, ink } from '../theme/tokens';
import { useBU } from '../state/store';
import { Btn, Field, FormNotice, OrDivider, T } from '../components/ui';
import { AppleSignInButton } from '../components/SocialButton';
import { isValidNickname } from '../auth/nickname';
import { isValidEmail } from '../auth/email';
import { openPrivacyPolicy, openSupportPage } from '../legal/privacy';
import { tr } from '../i18n';

const MIN_PASSWORD = 10;
const MAX_PASSWORD = 128;

export default function SignUpScreen() {
  const { st, set, emailSignup, socialLogin } = useBU();
  const busy = st.authBusy;
  const nickname = st.authName.trim();
  const nicknameValid = isValidNickname(nickname);
  const passwordsMatch = st.authPassword.length > 0 && st.authPassword === st.authPasswordConfirm;
  const emailValid = isValidEmail(st.authEmail);
  const canSubmit = nicknameValid && emailValid && st.authPassword.length >= MIN_PASSWORD && st.authPassword.length <= MAX_PASSWORD && passwordsMatch;

  return (
    <View>
      <T style={{ fontSize: 11, color: ink(55) }}>{tr('Create an account to keep your tastings, badges, and taste profile across devices', '계정을 만들면 시음 기록·배지·취향 프로필을 여러 기기에서 이어 볼 수 있어요')}</T>

      <View style={{ marginTop: 24, gap: 16 }}>
        <Field
          label={tr('Nickname', '닉네임')}
          value={st.authName}
          onChangeText={(v) => set({ authName: v, authError: null, authErrorCode: null, authErrorSupport: false })}
          placeholder={tr('2–20 chars · letters, numbers, _', '2~20자 · 한글, 영문, 숫자, _')}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={20}
        />
        <Field
          label={tr('Email', '이메일')}
          value={st.authEmail}
          onChangeText={(v) => set({ authEmail: v, authError: null, authErrorCode: null, authErrorSupport: false })}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
        {st.authEmail.trim().length > 0 && !emailValid ? (
          <T style={{ fontSize: 10.5, color: ink(55), marginTop: -10 }}>{tr('Enter a valid email address (e.g. you@example.com)', '올바른 이메일 주소를 입력해 주세요 (예: you@example.com)')}</T>
        ) : null}
        <Field
          label={tr('Password', '비밀번호')}
          value={st.authPassword}
          onChangeText={(v) => set({ authPassword: v, authError: null, authErrorCode: null, authErrorSupport: false })}
          placeholder={tr(`At least ${MIN_PASSWORD} characters`, `${MIN_PASSWORD}자 이상`)}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Field
          label={tr('Confirm password', '비밀번호 확인')}
          value={st.authPasswordConfirm}
          onChangeText={(v) => set({ authPasswordConfirm: v, authError: null, authErrorCode: null, authErrorSupport: false })}
          placeholder={tr('Re-enter password', '비밀번호를 다시 입력')}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
        />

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

        <Btn
          kind="primary"
          block
          label={busy === 'email' ? tr('Creating account…', '계정 만드는 중…') : tr('Sign up', '가입하기')}
          disabled={!canSubmit || !!busy}
          onPress={emailSignup}
        />
        <T style={{ fontSize: 10.5, lineHeight: 16.3, color: ink(55) }}>
          {tr('We\'ll email a verification link — opening it signs you in.', '인증 링크를 메일로 보내 드려요. 링크를 열면 바로 로그인됩니다.')}
        </T>

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
          <T style={{ fontSize: 11, color: ink(55) }}>{tr('Already have an account?', '이미 계정이 있나요?')}</T>
          <Btn
            kind="ghost"
            label={tr('Log in', '로그인')}
            onPress={() => set({ authView: 'login', authError: null, authErrorCode: null, authErrorSupport: false, authNotice: null })}
            textStyle={{ fontSize: 11 }}
          />
        </View>

        <OrDivider />

        <T style={{ fontSize: 10.5, lineHeight: 16.3, color: ink(55) }}>
          {tr('Or sign up with Apple, Google, or Kakao — only the nickname above is needed.', '또는 Apple·Google·카카오로 가입하세요. 위의 닉네임만 있으면 됩니다.')}
        </T>
        <AppleSignInButton
          busy={busy === 'apple'}
          disabled={!nicknameValid || !!busy}
          onPress={() => socialLogin('apple', nickname)}
        />
        <Btn
          kind="secondary"
          block
          label={busy === 'google' ? tr('Connecting…', '연결 중…') : tr('Sign up with Google', 'Google로 가입하기')}
          disabled={!nicknameValid || !!busy}
          onPress={() => socialLogin('google', nickname)}
        />
        <Btn
          kind="secondary"
          block
          label={busy === 'kakao' ? tr('Connecting…', '연결 중…') : tr('Sign up with Kakao', '카카오로 가입하기')}
          disabled={!nicknameValid || !!busy}
          onPress={() => socialLogin('kakao', nickname)}
        />
        <Pressable accessibilityRole="link" onPress={openPrivacyPolicy} hitSlop={8}
          style={({ pressed }) => [{ alignSelf: 'center', paddingVertical: 4, opacity: pressed ? 0.6 : 0.8 }]}>
          <T style={{ fontSize: 12, color: C.muted, textDecorationLine: 'underline' }}>
            {tr('Privacy policy', '개인정보처리방침')}
          </T>
        </Pressable>
      </View>
    </View>
  );
}
