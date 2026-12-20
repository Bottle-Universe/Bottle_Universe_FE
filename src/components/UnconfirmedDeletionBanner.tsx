// UnconfirmedDeletionBanner — 204 응답을 확인하지 못한 보류 탈퇴 기록이 있을 때 인트로·로그인 화면에 띄우는 안내 배너.
// 로그인 여부와 관계없이 [기기 데이터 삭제] 와 [같은 계정으로 로그인해 확인] 선택지를 제공한다.
import React, { useState } from 'react';
import { Alert, Platform, View } from 'react-native';
import { C, ink, radius } from '../theme/tokens';
import { Btn, T } from './ui';
import { useBU } from '../state/store';
import { tr } from '../i18n';

export function UnconfirmedDeletionBanner({ onSignInToCheck }: { onSignInToCheck?: () => void }) {
  const { st, set, discardLocalAccountData } = useBU();
  const [busy, setBusy] = useState(false);
  const pendingUserId = st.unconfirmedDeletionUserId;
  if (!pendingUserId) return null;
  const locked = busy || st.accountDeleting || !st.authReady;

  const runDiscard = async () => {
    if (locked) return;
    setBusy(true);
    try {
      await discardLocalAccountData({ userId: pendingUserId });
    } finally {
      setBusy(false);
    }
  };

  const confirmDiscard = () => {
    if (locked) return;
    const title = tr('Clear device data?', '기기 데이터를 삭제할까요?');
    const body = tr(
      'This removes local tasting logs, AI consent, and temporary files saved on this device for the previous account.',
      '이 기기에 남아 있는 이전 계정의 시음 기록, AI 동의, 임시 파일만 삭제해요.',
    );
    if (Platform.OS === 'web') {
      if (window.confirm(`${title}\n\n${body}`)) void runDiscard();
      return;
    }
    Alert.alert(title, body, [
      { text: tr('Cancel', '취소'), style: 'cancel' },
      { text: tr('Clear device data', '기기 데이터 삭제'), style: 'destructive', onPress: () => { void runDiscard(); } },
    ]);
  };

  const handleSignIn = () => {
    if (locked) return;
    set({ authView: 'login', authError: null, authErrorCode: null, authErrorSupport: false, authNotice: tr('Sign in with the same account to check whether deletion completed.', '같은 계정으로 로그인하면 탈퇴 완료 여부를 확인할 수 있어요.') });
    onSignInToCheck?.();
  };

  return (
    <View
      style={{
        backgroundColor: 'rgba(12,15,28,0.88)',
        borderRadius: radius,
        borderWidth: 1,
        borderColor: C.neutral200,
        paddingHorizontal: 14,
        paddingVertical: 12,
        gap: 10,
      }}
    >
      <T sb style={{ fontSize: 13, lineHeight: 19, color: C.text }}>
        {tr('We couldn’t confirm whether your previous account was deleted.', '이전 계정의 탈퇴 결과를 확인하지 못했어요.')}
      </T>
      <T style={{ fontSize: 11.5, lineHeight: 16.5, color: ink(65) }}>
        {tr('Sign in with the same account to check, or clear only that account’s data on this device.', '같은 계정으로 로그인해 확인하거나, 이 기기에 남은 해당 계정 데이터만 직접 삭제할 수 있어요.')}
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Btn
          kind="secondary"
          label={locked ? tr('Clearing…', '처리 중…') : tr('Clear device data', '기기 데이터 삭제')}
          disabled={locked}
          onPress={confirmDiscard}
          textStyle={{ fontSize: 12 }}
        />
        <Btn
          kind="ghost"
          label={tr('Sign in to check', '같은 계정으로 로그인해 확인')}
          disabled={locked}
          onPress={handleSignIn}
          textStyle={{ fontSize: 12, color: C.accent700 }}
        />
      </View>
    </View>
  );
}
