// Apple 로그인 버튼 규격(최소 높이·로고 HIG 비율 유지, 라벨 16pt 사용자 결정) 및 소셜 버튼 3종 라벨 굵기(regular) 통일 검증.
// 실행: npm run test:state
import { test } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { SOCIAL_BUTTON_METRICS } from '../../src/components/socialButtonMetrics.ts';
import { Platform } from '../auth/stubs/react-native.mjs';

const { SocialButton, AppleSignInButton } = await import('../../src/components/SocialButton.tsx');
const { font } = await import('../../src/theme/tokens.ts');
const { setLang } = await import('../../src/i18n/index.ts');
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

test('소셜 버튼 규격: 최소 44pt 높이·로고 HIG 비율(42~44%) 유지, 라벨은 사용자 요청에 따라 16pt(약 36%)', () => {
  assert.ok(SOCIAL_BUTTON_METRICS.height >= 44, `height=${SOCIAL_BUTTON_METRICS.height}`);
  assert.equal(SOCIAL_BUTTON_METRICS.fontSize, 16);
  const titleRatio = SOCIAL_BUTTON_METRICS.fontSize / SOCIAL_BUTTON_METRICS.height;
  const logoRatio = SOCIAL_BUTTON_METRICS.logoSize / SOCIAL_BUTTON_METRICS.height;
  // Apple HIG 권장 제목 비율(43%)에서 의도적으로 벗어난 사용자 요청 결정(16/44 ≈ 36.36%)
  assert.ok(titleRatio >= 0.35 && titleRatio <= 0.37, `titleRatio=${titleRatio}`);
  assert.ok(logoRatio >= 0.42 && logoRatio <= 0.44, `logoRatio=${logoRatio}`);
});

test('Apple·카카오·Google 버튼 라벨 3종 모두 한/영 regular 굵기(PretendardRegular / SpaceGrotesk_400Regular)와 동일 크기·행간을 사용한다', () => {
  const prevOS = Platform.OS;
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
      assert.equal(st.fontSize, SOCIAL_BUTTON_METRICS.fontSize);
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
      assert.equal(st.fontFamily, font.regular, '영문 라벨은 SpaceGrotesk_400Regular(400)여야 함');
      assert.equal(st.fontSize, SOCIAL_BUTTON_METRICS.fontSize);
      assert.equal(st.lineHeight, 22);
      assert.equal(st.letterSpacing, undefined);
    }
  } finally {
    Platform.OS = prevOS;
    setLang('ko');
  }
});
