// 소셜 로그인 버튼 — 각 서비스의 브랜드 색·로고를 따르되, 높이·모서리·로고 정렬·서체를 하나로 통일한다.
// Apple: 검은 바탕 + 흰 애플 로고·글자 (Apple HIG 커스텀 버튼 규격, 외곽선 없이 다른 버튼과 통일)
// Google: 흰 바탕 + 컬러 G 로고 / 카카오: #FEE500 바탕 + 검은 말풍선, 글자는 85% 검정.
// 바탕만 살짝 비쳐 영상 배경과 어울리게 하고, 로고와 글자는 불투명하게 둔다.
import React from 'react';
import { ActivityIndicator, Platform, Pressable } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { T } from './ui';
import { tr } from '../i18n';
import { SOCIAL_BUTTON_METRICS } from './socialButtonMetrics';

export { SOCIAL_BUTTON_METRICS };

export type SocialKind = 'apple' | 'google' | 'kakao';

function AppleLogo({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        fill="#FFFFFF"
        d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09l.01-.01zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"
      />
    </Svg>
  );
}

function GoogleLogo({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <Path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <Path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <Path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </Svg>
  );
}

function KakaoLogo({ size = 20 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path fill="#000000" d="M12 3C6.48 3 2 6.58 2 11c0 2.83 1.86 5.32 4.66 6.74l-.95 3.48c-.08.3.26.55.52.38l4.15-2.75c.53.06 1.07.1 1.62.1 5.52 0 10-3.58 10-8S17.52 3 12 3z" />
    </Svg>
  );
}

const STYLE: Record<SocialKind, { bg: string; fg: string; Logo: (p: { size?: number }) => React.ReactElement }> = {
  apple: { bg: 'rgba(0,0,0,0.88)', fg: '#FFFFFF', Logo: AppleLogo },
  google: { bg: 'rgba(255,255,255,0.88)', fg: '#1F1F1F', Logo: GoogleLogo },
  kakao: { bg: 'rgba(254,229,0,0.88)', fg: 'rgba(0,0,0,0.85)', Logo: KakaoLogo },
};

export function SocialButton({ kind, label, onPress, disabled, busy }: {
  kind: SocialKind; label: string; onPress: () => void; disabled?: boolean; busy?: boolean;
}) {
  const { bg, fg, Logo } = STYLE[kind];
  return (
    <Pressable
      accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled, busy: !!busy }}
      disabled={disabled} onPress={disabled ? undefined : onPress}
      style={({ pressed }) => [
        {
          height: SOCIAL_BUTTON_METRICS.height,
          borderRadius: SOCIAL_BUTTON_METRICS.borderRadius,
          backgroundColor: bg,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: SOCIAL_BUTTON_METRICS.gap,
          paddingHorizontal: 20,
        },
        disabled && !busy && { opacity: 0.5 },
        pressed && !disabled && { transform: [{ scale: 0.97 }] },
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={fg} /> : <Logo size={SOCIAL_BUTTON_METRICS.logoSize} />}
      <T sb numberOfLines={1} style={{ fontSize: SOCIAL_BUTTON_METRICS.fontSize, lineHeight: 22, color: fg }}>{label}</T>
    </Pressable>
  );
}

// iOS 전용 Apple 로그인 버튼 — Apple HIG 커스텀 버튼 규격(공식 로고·모노크롬·승인 문구)을 유지하면서
// 카카오·Google 버튼과 높이·모서리·로고 위치·Pretendard 서체를 완전히 통일한다.
export function AppleSignInButton({ onPress, disabled, busy, label }: {
  onPress: () => void; disabled?: boolean; busy?: boolean; label?: string;
}) {
  if (Platform.OS !== 'ios') return null;
  const text = busy ? tr('Connecting…', '연결 중…') : (label || tr('Continue with Apple', 'Apple로 계속하기'));
  return <SocialButton kind="apple" label={text} onPress={onPress} disabled={disabled} busy={busy} />;
}
