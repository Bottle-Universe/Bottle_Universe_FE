// 소셜 로그인 버튼 3종 규격(권장 높이 44pt, 로고 19pt 프로젝트 사양, 라벨 16pt 사용자 결정) 및
// 한/영 regular 굵기(PretendardRegular / SpaceGrotesk_400Regular) 통일 검증.
// 근거: https://developer.apple.com/design/human-interface-guidelines/sign-in-with-apple
// 실행: npm run test:state
import { test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { SOCIAL_BUTTON_METRICS } from '../../src/components/socialButtonMetrics.ts';
import { Platform } from '../auth/stubs/react-native.mjs';

const { SocialButton, AppleSignInButton } = await import('../../src/components/SocialButton.tsx');
const { getLang, setLang } = await import('../../src/i18n/index.ts');
const { Text } = await import('../auth/stubs/react-native.mjs');

function flattenStyle(style) {
  if (!style) return {};
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flattenStyle));
  return style;
}

function findTextStyle(el) {
  if (!el || typeof el !== 'object') return null;
  if (el.type === Text && typeof el.props?.children === 'string') {
    return flattenStyle(el.props.style);
  }
  if (typeof el.type === 'function') {
    return findTextStyle(el.type(el.props));
  }
  if (typeof el.type?.render === 'function') {
    return findTextStyle(el.type.render(el.props, null));
  }
  const kids = el.props?.children;
  if (Array.isArray(kids)) {
    for (const k of kids) {
      const found = findTextStyle(k);
      if (found) return found;
    }
  } else if (kids && typeof kids === 'object') {
    return findTextStyle(kids);
  }
  return null;
}

test('소셜 버튼 규격: 권장 높이 44pt·로고 19pt(프로젝트 사양)·라벨 16pt(사용자 결정, HIG 제목 비율 약 43% 대비 36.36%)', () => {
  // 44pt는 권장 높이·터치 영역 기준(Apple HIG 커스텀 버튼 최소 높이 안내는 30pt).
  assert.equal(SOCIAL_BUTTON_METRICS.height, 44);
  // 로고 19pt는 프로젝트 사양(Apple HIG 약 43% 안내는 커스텀 버튼 제목 크기 비율에 대한 안내이며 로고 규정이 아님).
  assert.equal(SOCIAL_BUTTON_METRICS.logoSize, 19);
  // 라벨 16pt(16/44 ≈ 36.36%)는 Apple HIG 커스텀 버튼 제목 권장 비율(약 43%)에서 의도적으로 벗어난 사용자 확정 결정.
  assert.equal(SOCIAL_BUTTON_METRICS.fontSize, 16);
  const titleRatio = SOCIAL_BUTTON_METRICS.fontSize / SOCIAL_BUTTON_METRICS.height;
  assert.ok(titleRatio >= 0.35 && titleRatio <= 0.37, `titleRatio=${titleRatio}`);
});

test('Apple·카카오·Google 버튼 라벨 3종 모두 한/영 regular 굵기(PretendardRegular / SpaceGrotesk_400Regular)와 16pt·행간 22를 사용한다', () => {
  const prevOS = Platform.OS;
  const prevLang = getLang();
  Platform.OS = 'ios';
  try {
    // 1) 한국어: 세 버튼 모두 PretendardRegular 적용 확인
    setLang('ko');
    const koButtons = [
      React.createElement(AppleSignInButton, { onPress: () => {} }),
      React.createElement(SocialButton, { kind: 'kakao', label: '카카오로 계속하기', onPress: () => {} }),
      React.createElement(SocialButton, { kind: 'google', label: 'Google로 계속하기', onPress: () => {} }),
    ];
    for (const btn of koButtons) {
      const st = findTextStyle(btn);
      assert.ok(st, '라벨 텍스트 스타일이 존재해야 함');
      assert.equal(st.fontFamily, 'PretendardRegular', '한글 라벨은 PretendardRegular(400)여야 함');
      assert.equal(st.fontSize, 16);
      assert.equal(st.lineHeight, 22);
      assert.equal(st.letterSpacing, undefined);
    }

    // 2) 영어: 세 버튼 모두 SpaceGrotesk_400Regular 적용 확인
    setLang('en');
    const enButtons = [
      React.createElement(AppleSignInButton, { onPress: () => {} }),
      React.createElement(SocialButton, { kind: 'kakao', label: 'Continue with Kakao', onPress: () => {} }),
      React.createElement(SocialButton, { kind: 'google', label: 'Continue with Google', onPress: () => {} }),
    ];
    for (const btn of enButtons) {
      const st = findTextStyle(btn);
      assert.ok(st, '라벨 텍스트 스타일이 존재해야 함');
      assert.equal(st.fontFamily, 'SpaceGrotesk_400Regular', '영문 라벨은 SpaceGrotesk_400Regular(400)여야 함');
      assert.equal(st.fontSize, 16);
      assert.equal(st.lineHeight, 22);
      assert.equal(st.letterSpacing, undefined);
    }
  } finally {
    Platform.OS = prevOS;
    setLang(prevLang);
  }
});
