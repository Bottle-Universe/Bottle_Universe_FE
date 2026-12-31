// 기록 탭이나 전체 목록에 놓을 것이 없을 때의 말 — 아직 비었을 때(Empty), 서버에서 받지 못했을 때(Failed)
import React from 'react';
import { View } from 'react-native';
import { tr } from '../../i18n';
import { C, type as typography } from '../../theme/tokens';
import { Reveal } from '../Motion';
import { Btn, FormNotice, T } from '../ui';

export function Empty({ title, text, action, onAction, other, onOther }: { title: string; text?: string; action?: string; onAction?: () => void; other?: string; onOther?: () => void }) {
  return (
    <Reveal dy={8} style={{ paddingTop: 54, alignItems: 'center', gap: 16 }}>
      <T style={{ fontSize: 36, color: C.gold }}>✦</T>
      <T sb style={typography.body}>{title}</T>
      {!!text && <T lineBreakStrategyIOS="hangul-word" style={{ ...typography.caption, color: C.muted, textAlign: 'center', marginTop: -8 }}>{text}</T>}
      {!!action && <Btn kind="secondary" label={action} onPress={onAction} />}
      {!!other && <Btn kind="ghost" label={other} onPress={onOther} style={{ marginTop: -8 }} />}
    </Reveal>
  );
}

export function Failed({ say, onRetry }: { say: string; onRetry: () => void }) {
  return (
    <View style={{ marginTop: 18 }}>
      <FormNotice tone="error">{say}</FormNotice>
      <Btn kind="secondary" label={tr('Try again', '다시 시도')} onPress={onRetry} style={{ alignSelf: 'flex-start', marginTop: 14 }} />
    </View>
  );
}
