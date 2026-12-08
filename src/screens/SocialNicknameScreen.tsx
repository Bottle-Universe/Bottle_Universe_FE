// 소셜 로그인 최초 연동 직후 닉네임 설정 — LoginScreen 의 "Continue with ~" 가 신규 계정으로
// 판정되면(nickname_required, 로드맵 §3.3) 뜬다. 확인을 누르면 같은 provider 로 다시 연동한다
// (authorization code 는 1회용이라 재연동이 필요 — 브라우저가 한 번 더 열림. auth/README.md 참고).
import React from 'react';
import { View } from 'react-native';
import { ink } from '../theme/tokens';
import { useBU } from '../state/store';
import { Btn, Field, FormNotice, T } from '../components/ui';
import { isValidNickname } from '../auth/nickname';
import { tr } from '../i18n';

const PROVIDER_LABEL: Record<string, () => string> = { google: () => 'Google', kakao: () => tr('Kakao', '카카오') };

export default function SocialNicknameScreen() {
  const { st, set, submitSocialNickname, cancelSocialNickname } = useBU();
  const provider = st.socialNicknamePrompt;
  if (!provider) return null;

  const busy = st.authBusy === provider;
  const nickname = st.authName.trim();
  const nicknameValid = isValidNickname(nickname);

  return (
    <View>
      <T sb style={{ fontSize: 17, marginTop: 20 }}>{tr(`First time with ${PROVIDER_LABEL[provider]?.() || provider}`, `${PROVIDER_LABEL[provider]?.() || provider} 계정이 처음이시네요`)}</T>
      <T style={{ fontSize: 11, color: ink(55), marginTop: 6, lineHeight: 16.5 }}>
        {tr('Set the nickname you’ll use in Bottle Universe to finish connecting.\nWhen you tap Continue, the sign-in window opens again briefly to confirm.', 'Bottle Universe 에서 사용할 닉네임을 설정하면 연동이 완료됩니다.\n계속하기를 누르면 확인을 위해 로그인 창이 잠깐 다시 열렸다 닫혀요.')}
      </T>

      <View style={{ marginTop: 24, gap: 16 }}>
        <Field
          label={tr('Nickname', '닉네임')}
          value={st.authName}
          onChangeText={(v) => set({ authName: v, authError: null, authErrorCode: null })}
          placeholder={tr('2–20 chars · letters, numbers, _', '2~20자 · 한글, 영문, 숫자, _')}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={20}
          autoFocus
        />
        {st.authError ? <FormNotice tone="error">{st.authError}</FormNotice> : null}

        <Btn
          kind="primary"
          block
          label={busy ? tr('Connecting…', '연결 중…') : tr('Continue', '계속하기')}
          disabled={!nicknameValid || busy}
          onPress={submitSocialNickname}
        />
        <Btn
          kind="ghost"
          label={tr('Cancel', '취소')}
          onPress={cancelSocialNickname}
          disabled={busy}
          style={{ alignSelf: 'center' }}
          textStyle={{ fontSize: 11 }}
        />
      </View>
    </View>
  );
}
