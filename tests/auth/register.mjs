// node --disable-warning=ExperimentalWarning --disable-warning=MODULE_TYPELESS_PACKAGE_JSON \
//   --import ./tests/auth/register.mjs --test tests/auth/*.test.mjs
// (자세한 범위/한계는 src/auth/README.md 의 "테스트")
import { register } from 'node:module';

register('./hooks.mjs', import.meta.url);
