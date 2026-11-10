// 회원가입 화면 — 이메일 가입 + Google/Kakao 가입.
// AccountScreen 이 비로그인 상태(st.authView==='signup')일 때 렌더한다.
// 소셜 가입은 명세 §9-7 대로 provider 인증 "전에" 닉네임을 받는다 — 맨 위 Nickname 을 이메일/소셜이 공용으로 쓰고,
// "Sign up with ~" 는 그 닉네임을 OAuth 요청에 실어 보낸다(브라우저 왕복 1번). 이미 가입된 소셜 계정이면
// 백엔드가 기존 사용자로 로그인시킨다(문서 §4 "기존 소셜 계정 로그인에서는 생략 가능").
// 로그인 화면의 "Continue with ~" 는 닉네임 없이 보내고, 신규 계정이면 422 nickname_required → SocialNicknameScreen(문서 §8).
//
// 닉네임 규칙(2~20자, 한글·영문·숫자·밑줄)과 "이메일 인증 전 로그인 차단"은 백엔드 로드맵 §3.2 서술 기준.
// 비밀번호 10~128자 — 백엔드 v0.2 §5 가입 규칙. 최종 판정은 서버(422 validation_error).
import React from 'react';
import { View } from 'react-native';
import { ink } from '../theme/tokens';
import { useBU } from '../state/store';
import { Btn, Field, FormNotice, OrDivider, T } from '../components/ui';
import { isValidNickname } from '../auth/nickname';
import { isValidEmail } from '../auth/email';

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
      <T style={{ fontSize: 11, color: ink(55) }}>Create an account to keep your tastings, badges, and taste profile across devices</T>

      <View style={{ marginTop: 24, gap: 16 }}>
        <Field
          label="Nickname"
          value={st.authName}
          onChangeText={(v) => set({ authName: v, authError: null, authErrorCode: null })}
          placeholder="2–20 chars · letters, numbers, _"
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={20}
        />
        <Field
          label="Email"
          value={st.authEmail}
          onChangeText={(v) => set({ authEmail: v, authError: null, authErrorCode: null })}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
        {st.authEmail.trim().length > 0 && !emailValid ? (
          <T style={{ fontSize: 10.5, color: ink(55), marginTop: -10 }}>Enter a valid email address (e.g. you@example.com)</T>
        ) : null}
        <Field
          label="Password"
          value={st.authPassword}
          onChangeText={(v) => set({ authPassword: v, authError: null, authErrorCode: null })}
          placeholder={`At least ${MIN_PASSWORD} characters`}
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Field
          label="Confirm password"
          value={st.authPasswordConfirm}
          onChangeText={(v) => set({ authPasswordConfirm: v, authError: null, authErrorCode: null })}
          placeholder="Re-enter password"
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
        />

        {st.authError ? <FormNotice tone="error">{st.authError}</FormNotice> : null}

        <Btn
          kind="primary"
          block
          label={busy === 'email' ? 'Creating account…' : 'Sign up'}
          disabled={!canSubmit || !!busy}
          onPress={emailSignup}
        />
        <T style={{ fontSize: 10.5, lineHeight: 16.3, color: ink(55) }}>
          We'll email a verification link — opening it signs you in.
        </T>

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
          <T style={{ fontSize: 11, color: ink(55) }}>Already have an account?</T>
          <Btn
            kind="ghost"
            label="Log in"
            onPress={() => set({ authView: 'login', authError: null, authErrorCode: null, authNotice: null })}
            textStyle={{ fontSize: 11 }}
          />
        </View>

        <OrDivider />

        <T style={{ fontSize: 10.5, lineHeight: 16.3, color: ink(55) }}>
          Or sign up with Google or Kakao — only the nickname above is needed.
        </T>
        <Btn
          kind="secondary"
          block
          label={busy === 'google' ? 'Connecting…' : 'Sign up with Google'}
          disabled={!nicknameValid || !!busy}
          onPress={() => socialLogin('google', nickname)}
        />
        <Btn
          kind="secondary"
          block
          label={busy === 'kakao' ? 'Connecting…' : 'Sign up with Kakao'}
          disabled={!nicknameValid || !!busy}
          onPress={() => socialLogin('kakao', nickname)}
        />
      </View>
    </View>
  );
}
