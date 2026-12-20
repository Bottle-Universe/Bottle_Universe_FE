// Apple 로그인 버튼 HIG 비율 검증(높이 대비 제목·로고 약 43%).
// 실행: npm run test:state
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SOCIAL_BUTTON_METRICS } from '../../src/components/socialButtonMetrics.ts';

test('Apple HIG 커스텀 버튼 비율: 최소 44pt 높이, 제목·로고 크기가 높이의 약 43% 범위(42~44%)', () => {
  assert.ok(SOCIAL_BUTTON_METRICS.height >= 44, `height=${SOCIAL_BUTTON_METRICS.height}`);
  const titleRatio = SOCIAL_BUTTON_METRICS.fontSize / SOCIAL_BUTTON_METRICS.height;
  const logoRatio = SOCIAL_BUTTON_METRICS.logoSize / SOCIAL_BUTTON_METRICS.height;
  assert.ok(titleRatio >= 0.42 && titleRatio <= 0.44, `titleRatio=${titleRatio}`);
  assert.ok(logoRatio >= 0.42 && logoRatio <= 0.44, `logoRatio=${logoRatio}`);
});
