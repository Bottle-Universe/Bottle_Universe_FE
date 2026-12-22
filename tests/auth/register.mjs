// node --disable-warning=ExperimentalWarning --disable-warning=MODULE_TYPELESS_PACKAGE_JSON \
//   --import ./tests/auth/register.mjs --test tests/auth/*.test.mjs
// (자세한 범위/한계는 src/auth/README.md 의 "테스트")
import { register } from 'node:module';

register('./hooks.mjs', import.meta.url);

// 앱 문구 언어는 기기 로캘을 따른다 — 테스트는 PC 로캘과 무관하게 영어로 시작한다(한국어 문구를 보는 테스트는 직접 바꾼다).
const { setLang } = await import('../../src/i18n/index.ts');
setLang('en');
