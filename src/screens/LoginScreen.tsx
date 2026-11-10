// 로그인 화면 — 이메일/비밀번호 + Google/Kakao 소셜 로그인 + 게스트(오프라인 데모).
// AccountScreen 이 비로그인 상태(st.authView==='login')일 때 렌더한다.
import React from 'react';
import { View } from 'react-native';
import { ink } from '../theme/tokens';
import { useBU } from '../state/store';
import { Btn, Field, FormNotice, OrDivider, T } from '../components/ui';

// 인증 메일 재발송 버튼을 보여줄 오류 — 미인증 로그인, 발송 실패(503), 이미 가입된 이메일(409),
// 만료·사용된 인증 링크(400) (백엔드 v0.2 §5·§7, 이메일 §6 "링크 무효 안내 후 재발송")
const RESEND_CODES = ['email_not_verified', 'email_delivery_failed', 'email_already_registered', 'invalid_or_expired_verification_token'];

export default function LoginScreen() {
  const { st, set, emailLogin, socialLogin, resendVerification, login } = useBU();
  const busy = st.authBusy;
  const canSubmit = st.authEmail.trim().length > 0 && st.authPassword.length > 0;

  return (
    <View>
      <T style={{ fontSize: 11, color: ink(55) }}>Log in to personalize your tastings, badges, and taste profile</T>

      <View style={{ marginTop: 24, gap: 16 }}>
        <Field
          label="Email"
          value={st.authEmail}
          // 재발송으로 복구하는 오류면 이메일을 고치는 동안에도 재발송 버튼을 남긴다
          // (인증 링크 실패로 넘어오면 이메일 칸이 비어 있어 여기서 입력해야 한다)
          onChangeText={(v) => set((s) => ({
            authEmail: v, authError: null,
            authErrorCode: RESEND_CODES.includes(s.authErrorCode ?? '') ? s.authErrorCode : null,
          }))}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Field
          label="Password"
          value={st.authPassword}
          onChangeText={(v) => set({ authPassword: v, authError: null, authErrorCode: null })}
          placeholder="••••••••"
          secureTextEntry
          autoCapitalize="none"
          autoCorrect={false}
        />

        {st.authNotice ? <FormNotice tone="info">{st.authNotice}</FormNotice> : null}
        {st.authError ? <FormNotice tone="error">{st.authError}</FormNotice> : null}
        {RESEND_CODES.includes(st.authErrorCode ?? '') ? (
          <Btn
            kind="ghost"
            label={busy === 'email' ? 'Sending…' : 'Resend verification email'}
            disabled={!!busy}
            onPress={resendVerification}
            style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }}
          />
        ) : null}

        <Btn
          kind="primary"
          block
          label={busy === 'email' ? 'Logging in…' : 'Log in'}
          disabled={!canSubmit || !!busy}
          onPress={emailLogin}
        />

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 }}>
          <T style={{ fontSize: 11, color: ink(55) }}>New here?</T>
          <Btn
            kind="ghost"
            label="Create an account"
            onPress={() => set({ authView: 'signup', authError: null, authErrorCode: null, authNotice: null })}
            textStyle={{ fontSize: 11 }}
          />
        </View>

        <OrDivider />

        <Btn
          kind="secondary"
          block
          label={busy === 'google' ? 'Connecting…' : 'Continue with Google'}
          disabled={!!busy}
          onPress={() => socialLogin('google')}
        />
        <Btn
          kind="secondary"
          block
          label={busy === 'kakao' ? 'Connecting…' : 'Continue with Kakao'}
          disabled={!!busy}
          onPress={() => socialLogin('kakao')}
        />

        <Btn
          kind="ghost"
          label="Continue as guest (offline demo)"
          onPress={login}
          disabled={!!busy}
          style={{ alignSelf: 'center', marginTop: 4 }}
          textStyle={{ fontSize: 11 }}
        />
        <T style={{ fontSize: 10.5, lineHeight: 16.3, color: ink(45), textAlign: 'center' }}>
          Guest mode stays on this device only — nothing is sent to a server.
        </T>
      </View>
    </View>
  );
}
