// 소셜 로그인 버튼 — 각 서비스의 브랜드 색·로고를 따른다.
// Google: 흰 바탕 + 컬러 G 로고 / 카카오: #FEE500 바탕 + 검은 말풍선, 글자는 85% 검정.
// 바탕만 살짝 비쳐 영상 배경과 어울리게 하고, 로고와 글자는 불투명하게 둔다.
import React from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { T } from './ui';

export type SocialKind = 'google' | 'kakao';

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
        { minHeight: 54, borderRadius: 28, backgroundColor: bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
        disabled && !busy && { opacity: 0.5 },
        pressed && !disabled && { transform: [{ scale: 0.97 }] },
      ]}
    >
      {/* 로고는 왼쪽 고정, 글자는 버튼 가운데 */}
      <View style={{ position: 'absolute', left: 22 }}>
        {busy ? <ActivityIndicator size="small" color={fg} /> : <Logo size={20} />}
      </View>
      <T sb style={{ fontSize: 16, color: fg }}>{label}</T>
    </Pressable>
  );
}
