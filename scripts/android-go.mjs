// android-go — 물리 기기(USB)에서 dev-client를 "localhost + adb reverse"로 확실히 띄운다.
//
// 왜 필요한가: `expo start`는 기본적으로 PC의 LAN IP(예: http://10.25.61.255:8081)로 앱을 붙이려 한다.
// USB로 연결된 물리 기기는 그 LAN IP에 못 닿는 경우가 많아 번들 다운로드가 끊기고(흰 화면) 만다.
// 이 스크립트는 (1) 실제로 켜져 있는 Metro 포트를 자동 감지 → (2) adb reverse로 USB 터널 구성
// → (3) 앱을 localhost:<포트>로 직접 실행한다. 그래서 `a`를 누를 때와 달리 항상 성공한다.
//
// 사용:  npm run android:go        (Metro가 이미 떠 있어야 함 — 다른 터미널에서 npm start)

import { execSync } from 'node:child_process';

const PACKAGE = 'com.anonymous.BottleUniverse'; // app.json android.package
const SCHEME = 'exp+bottleuniverse';            // dev-client 기본 스킴 (exp+<slug 소문자>)
const CANDIDATE_PORTS = [8081, 8082, 8083, 8084];

function sh(cmd) {
  return execSync(cmd, { stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();
}

async function findMetroPort() {
  // CLI 인자로 포트를 넘기면 그걸 우선 사용:  npm run android:go -- 8082
  const argPort = process.argv[2];
  const ports = argPort ? [Number(argPort)] : CANDIDATE_PORTS;
  for (const port of ports) {
    try {
      const res = await fetch(`http://localhost:${port}/status`, { signal: AbortSignal.timeout(1000) });
      // Metro는 /status 에 "packager-status:running" 을 응답한다.
      if (res.ok) return port;
    } catch {
      /* 해당 포트 미응답 — 다음 후보로 */
    }
  }
  return null;
}

async function main() {
  // 기기 연결 확인
  const devices = sh('adb devices').split('\n').slice(1).filter((l) => /\tdevice$/.test(l));
  if (devices.length === 0) {
    console.error('✗ 연결된 기기가 없습니다. USB 연결 + `adb devices`로 확인하세요.');
    process.exit(1);
  }

  const port = await findMetroPort();
  if (!port) {
    console.error(`✗ Metro dev server를 찾지 못했습니다. 먼저 다른 터미널에서 \`npm start\` 로 Metro를 띄우세요.`);
    console.error(`  (확인한 포트: ${CANDIDATE_PORTS.join(', ')})`);
    process.exit(1);
  }
  console.log(`• Metro 감지: localhost:${port}`);

  // USB 터널 구성 — 기기의 localhost:<port> → PC의 localhost:<port>
  sh(`adb reverse tcp:${port} tcp:${port}`);
  console.log(`• adb reverse tcp:${port} tcp:${port} OK`);

  // 앱을 localhost로 직접 실행
  const url = encodeURIComponent(`http://localhost:${port}`);
  sh(`adb shell am force-stop ${PACKAGE}`);
  sh(`adb shell am start -a android.intent.action.VIEW -d "${SCHEME}://expo-development-client/?url=${url}" ${PACKAGE}`);
  console.log(`✓ 앱 실행: ${SCHEME}://...?url=http://localhost:${port}`);
  console.log('  화면이 안 뜨면 이 명령을 한 번 더 실행하세요.');
}

main();
