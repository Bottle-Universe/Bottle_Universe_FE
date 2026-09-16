// 회원가입 화면 — 닉네임/이메일/비밀번호 이메일 가입 + Google/Kakao 소셜 가입(닉네임 동봉).
// AccountScreen 이 비로그인 상태(st.authView==='signup')일 때 렌더한다.
//
// 닉네임 규칙(2~20자, 한글·영문·숫자·밑줄)과 "이메일 인증 전 로그인 차단"은 백엔드 로드맵 §3.2 서술 기준.
// 비밀번호 최소 길이(8자)는 백엔드 정책이 아직 없어 프론트가 임시로 거는 하한선 — 서버 규칙이 정해지면 맞출 것.
import React from 'react';
import { View } from 'react-native';
import { ink } from '../theme/tokens';
import { useBU } from '../state/store';
import { Btn, Field, FormNotice, OrDivider, T } from '../components/ui';

const NICKNAME_RE = /^[a-zA-Z0-9_ㄱ-ㅣ가-힣]{2,20}$/;
const MIN_PASSWORD = 8;

export default function SignUpScreen() {
  const { st, set, emailSignup, socialLogin } = useBU();
  const busy = st.authBusy;
  const nickname = st.authName.trim();
  const nicknameValid = NICKNAME_RE.test(nickname);
  const passwordsMatch = st.authPassword.length > 0 && st.authPassword === st.authPasswordConfirm;
  const canSubmit = nicknameValid && st.authEmail.trim().length > 0 && st.authPassword.length >= MIN_PASSWORD && passwordsMatch;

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
          We'll email a verification link — confirm it before logging in.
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

        <T style={{ fontSize: 10, color: ink(45) }}>
          Social sign-up uses the nickname above too — fill it in first.
        </T>
        <Btn
          kind="secondary"
          block
          label={busy === 'google' ? 'Connecting…' : 'Sign up with Google'}
          disabled={!!busy || !nicknameValid}
          onPress={() => socialLogin('google')}
        />
        <Btn
          kind="secondary"
          block
          label={busy === 'kakao' ? 'Connecting…' : 'Sign up with Kakao'}
          disabled={!!busy || !nicknameValid}
          onPress={() => socialLogin('kakao')}
        />
      </View>
    </View>
  );
}
