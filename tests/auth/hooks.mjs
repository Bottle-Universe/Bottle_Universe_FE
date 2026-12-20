// 테스트 전용 ESM resolve/load 훅 — 앱 소스(src/**.ts, .tsx)를 Node 에서 그대로 실행하기 위한 처리.
//  1) react-native / expo-* 등 네이티브 의존 모듈을 ./stubs 로 대체
//  2) Metro 스타일 확장자 없는 상대 import('./config')를 .ts/.tsx 로 해석
//  3) .tsx 파일은 typescript.transpileModule 로 JSX 를 변환해 실행(BUProvider 스토어 테스트용)
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const STUBS = {
  'react-native': './stubs/react-native.mjs',
  'expo-auth-session': './stubs/expo-auth-session.mjs',
  'expo-web-browser': './stubs/expo-web-browser.mjs',
  'expo-secure-store': './stubs/expo-secure-store.mjs',
  'expo-apple-authentication': './stubs/expo-apple-authentication.mjs',
  'expo-crypto': './stubs/expo-crypto.mjs',
  'expo-file-system': './stubs/expo-file-system.mjs',
  'expo-linking': './stubs/expo-linking.mjs',
  '@react-native-async-storage/async-storage': './stubs/async-storage.mjs',
};

export async function resolve(specifier, context, nextResolve) {
  if (STUBS[specifier]) {
    return { url: new URL(STUBS[specifier], import.meta.url).href, shortCircuit: true };
  }
  // 무거운 도감/바틀 데이터 모듈 대신 테스트용 최소 스텁
  if (
    (specifier === './bottles' && (context.parentURL?.endsWith('/src/data/db.ts') || context.parentURL?.endsWith('/src/data/adapter.ts'))) ||
    (specifier === '../data/bottles' && context.parentURL?.endsWith('/src/state/store.tsx'))
  ) {
    return { url: new URL('./stubs/bottles.mjs', import.meta.url).href, shortCircuit: true };
  }
  if (specifier === '../data/atlas' && context.parentURL?.endsWith('/src/state/store.tsx')) {
    return { url: new URL('./stubs/atlas.mjs', import.meta.url).href, shortCircuit: true };
  }
  if (specifier === '../collection/records' && context.parentURL?.endsWith('/src/state/store.tsx')) {
    return { url: new URL('./stubs/collection-records.mjs', import.meta.url).href, shortCircuit: true };
  }
  // recognizer.ts / store.tsx 는 `countryToIso` 만 사용 — match.ts 의 expo-asset/require(json) 의존을 스텁으로 대체
  if (
    (specifier === './match' && context.parentURL?.endsWith('/src/scan/recognizer.ts')) ||
    (specifier === '../scan/match' && context.parentURL?.endsWith('/src/state/store.tsx'))
  ) {
    return { url: new URL('./stubs/scan-match.mjs', import.meta.url).href, shortCircuit: true };
  }
  // 확장자 없는 상대 import → .ts / .tsx. (테스트가 `config.ts?case=1` 처럼 쿼리로 모듈 캐시를 피할 수 있게 쿼리는 확장자 판정에서 제외)
  const bare = specifier.split(/[?#]/)[0];
  if ((bare.startsWith('./') || bare.startsWith('../')) && !/\.[a-z]+$/i.test(bare) && context.parentURL) {
    for (const ext of ['.ts', '.tsx']) {
      const candidate = new URL(bare + ext, context.parentURL);
      if (existsSync(fileURLToPath(candidate))) return { url: candidate.href, shortCircuit: true };
    }
    // 디렉터리 import('../auth') → index.ts (Metro 와 같은 해석)
    const index = new URL(bare.replace(/\/?$/, '/index.ts'), context.parentURL);
    if (existsSync(fileURLToPath(index))) return { url: index.href, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  const bare = url.split(/[?#]/)[0];
  if (bare.startsWith('file://') && bare.endsWith('.tsx')) {
    const filePath = fileURLToPath(bare);
    const raw = readFileSync(filePath, 'utf8');
    const out = ts.transpileModule(raw, {
      fileName: filePath,
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ESNext,
        jsx: ts.JsxEmit.React,
      },
    });
    return { format: 'module', source: out.outputText, shortCircuit: true };
  }
  return nextLoad(url, context);
}
