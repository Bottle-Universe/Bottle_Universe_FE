import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('지구본 픽셀 범위가 번들 국가 경계와 일치한다', () => {
  const script = fileURLToPath(new URL('../../scripts/build-globe.mjs', import.meta.url));
  execFileSync(process.execPath, [script, '--check']);
});
