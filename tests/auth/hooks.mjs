// 테스트 전용 ESM resolve 훅 — 앱 소스(src/**.ts)를 Node 에서 그대로 실행하기 위한 두 가지 처리.
//  1) react-native / expo-* 등 네이티브 의존 모듈을 ./stubs 로 대체
//  2) Metro 스타일 확장자 없는 상대 import('./config')를 .ts 로 해석
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const STUBS = {
  'react-native': './stubs/react-native.mjs',
  'expo-auth-session': './stubs/expo-auth-session.mjs',
  'expo-web-browser': './stubs/expo-web-browser.mjs',
  'expo-secure-store': './stubs/expo-secure-store.mjs',
  'expo-apple-authentication': './stubs/expo-apple-authentication.mjs',
  'expo-crypto': './stubs/expo-crypto.mjs',
  'expo-file-system': './stubs/expo-file-system.mjs',
  '@react-native-async-storage/async-storage': './stubs/async-storage.mjs',
};

export async function resolve(specifier, context, nextResolve) {
  if (STUBS[specifier]) {
    return { url: new URL(STUBS[specifier], import.meta.url).href, shortCircuit: true };
  }
  // db.ts 는 `import { TastedRecord } from './bottles'` (타입 전용이지만 값 import 문법) — 무거운 데이터 모듈 대신 빈 스텁
  if (specifier === './bottles' && context.parentURL?.endsWith('/src/data/db.ts')) {
    return { url: new URL('./stubs/bottles.mjs', import.meta.url).href, shortCircuit: true };
  }
  // recognizer.ts 는 `countryToIso` 만 사용 — match.ts 의 expo-asset/require(json) 의존을 테스트용 스텁으로 대체
  if (specifier === './match' && context.parentURL?.endsWith('/src/scan/recognizer.ts')) {
    return { url: new URL('./stubs/scan-match.mjs', import.meta.url).href, shortCircuit: true };
  }
  // 확장자 없는 상대 import → .ts. (테스트가 `config.ts?case=1` 처럼 쿼리로 모듈 캐시를 피할 수 있게 쿼리는 확장자 판정에서 제외)
  const bare = specifier.split(/[?#]/)[0];
  if ((bare.startsWith('./') || bare.startsWith('../')) && !/\.[a-z]+$/i.test(bare) && context.parentURL) {
    const candidate = new URL(bare + '.ts', context.parentURL);
    if (existsSync(fileURLToPath(candidate))) return { url: candidate.href, shortCircuit: true };
    // 디렉터리 import('../auth') → index.ts (Metro 와 같은 해석)
    const index = new URL(bare.replace(/\/?$/, '/index.ts'), context.parentURL);
    if (existsSync(fileURLToPath(index))) return { url: index.href, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}
