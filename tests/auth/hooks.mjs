// 테스트 전용 ESM resolve/load 훅 — 앱 소스(src/**.ts, .tsx)를 Node 에서 그대로 실행하기 위한 처리.
//  1) react-native / expo-* 등 네이티브 의존 모듈을 ./stubs 로 대체
//  2) Metro 스타일 확장자 없는 상대 import('./config')를 .ts/.tsx 로 해석
//  3) .tsx 파일은 typescript.transpileModule 로 JSX 를 변환해 실행(BUProvider·화면 렌더링 테스트용)
//  4) `?flags=pub0,desc0` 등 쿼리 파라미터로 src/auth/features.ts 가상 모듈을 대체해
//     PUBLIC_REVIEWS_ENABLED / PRODUCT_DESCRIPTION_ENABLED / DEMO_TOOLS_ENABLED 의 true/false 를 각각 독립 검증
//  5) assets 의 JSON 을 Metro 처럼 import 속성 없이 읽는다
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const STUBS = {
  expo: './stubs/expo.mjs',
  'react-native': './stubs/react-native.mjs',
  'react-native-svg': './stubs/ui-mocks.mjs',
  'react-native-safe-area-context': './stubs/ui-mocks.mjs',
  '@react-native-community/slider': './stubs/ui-mocks.mjs',
  'expo-blur': './stubs/ui-mocks.mjs',
  'expo-linear-gradient': './stubs/ui-mocks.mjs',
  'expo-auth-session': './stubs/expo-auth-session.mjs',
  'expo-web-browser': './stubs/expo-web-browser.mjs',
  'expo-secure-store': './stubs/expo-secure-store.mjs',
  'expo-apple-authentication': './stubs/expo-apple-authentication.mjs',
  'expo-crypto': './stubs/expo-crypto.mjs',
  'expo-file-system': './stubs/expo-file-system.mjs',
  'expo-asset': './stubs/expo-asset.mjs',
  'expo-font': './stubs/expo-font.mjs',
  'expo-gl': './stubs/expo-gl.mjs',
  'expo-video': './stubs/expo-video.mjs',
  'expo-image': './stubs/expo-image.mjs',
  'expo-image-manipulator': './stubs/expo-image-manipulator.mjs',
  'expo-camera': './stubs/expo-camera.mjs',
  'expo-image-picker': './stubs/expo-image-picker.mjs',
  'expo-linking': './stubs/expo-linking.mjs',
  'expo-haptics': './stubs/expo-haptics.mjs',
  '@react-native-async-storage/async-storage': './stubs/async-storage.mjs',
};

// features.ts 플래그에 직접·간접 의존하는 모듈만 ?flags=... 쿼리를 전파한다.
// (store.tsx, session.ts, bottles.ts 등 전역 싱글턴은 공유 유지)
const FLAG_SCOPED_SUFFIXES = [
  '/src/auth/features.ts',
  '/src/reviews/api.ts',
  '/src/reviews/useMyReview.ts',
  '/src/screens/ProductReviews.tsx',
  '/src/screens/DetailServerSections.tsx',
  '/src/screens/DetailScreen.tsx',
  '/src/screens/UniverseScreen.tsx',
  '/src/screens/SettingsScreen.tsx',
  '/src/screens/AtlasScreen.tsx',
  '/src/screens/ReviewSheet.tsx',
];

function extractFlags(specifier, parentURL) {
  const qIdx = specifier.indexOf('?');
  if (qIdx >= 0) {
    const sp = new URLSearchParams(specifier.slice(qIdx + 1));
    if (sp.has('flags')) return sp.get('flags');
  }
  if (parentURL && parentURL.includes('?')) {
    const sp = new URL(parentURL).searchParams;
    if (sp.has('flags')) return sp.get('flags');
  }
  return null;
}

function attachFlagsIfScoped(urlObj, flags) {
  if (!flags) return urlObj.href;
  const pathname = urlObj.pathname;
  if (FLAG_SCOPED_SUFFIXES.some((s) => pathname.endsWith(s))) {
    urlObj.searchParams.set('flags', flags);
  }
  return urlObj.href;
}

export async function resolve(specifier, context, nextResolve) {
  if (STUBS[specifier]) {
    return { url: new URL(STUBS[specifier], import.meta.url).href, shortCircuit: true };
  }
  // db.ts 는 `import { TastedRecord } from './bottles'` (타입 전용이지만 값 import 문법) — 빈 스텁
  if (specifier === './bottles' && context.parentURL?.endsWith('/src/data/db.ts')) {
    return { url: new URL('./stubs/bottles.mjs', import.meta.url).href, shortCircuit: true };
  }
  if (
    (specifier === '../data/atlas' && (context.parentURL?.includes('/src/state/store.tsx') || context.parentURL?.includes('/src/screens/') || context.parentURL?.endsWith('/src/analytics/insights.ts'))) ||
    (specifier === '../data/dogam' && (context.parentURL?.includes('/src/screens/') || context.parentURL?.includes('/src/components/') || context.parentURL?.includes('/src/recap/') || context.parentURL?.endsWith('/src/analytics/insights.ts'))) ||
    (specifier === '../../data/dogam' && context.parentURL?.includes('/src/components/log/')) ||
    (specifier === './dogam' && context.parentURL?.includes('/src/data/demo.ts')) ||
    (specifier === '../components/Cosmos' && context.parentURL?.includes('/src/screens/')) ||
    (specifier === '../components/LoginBackground' && context.parentURL?.includes('/src/screens/')) || // 영상 파일을 require 한다
    (specifier === '../components/welcome/SeaScene' && context.parentURL?.includes('/src/screens/WelcomeScreen.tsx')) || // 그림 파일을 require 한다
    (specifier === './art' && (context.parentURL?.includes('/src/components/buddy/Buddy.tsx') || context.parentURL?.includes('/src/components/log/Stories.tsx'))) || // 〃
    (specifier === './bottleArt' && context.parentURL?.includes('/src/components/BottleDisplay.tsx')) || // 〃
    (specifier === '../three/UniverseView' && context.parentURL?.includes('/src/screens/UniverseScreen.tsx'))
  ) {
    const stub = specifier === '../data/atlas' ? './stubs/atlas.mjs' : './stubs/ui-mocks.mjs';
    return { url: new URL(stub, import.meta.url).href, shortCircuit: true };
  }
  // 이름으로 찾기 — 나라 이름은 화면들과 같은 스텁으로, 이름 파일(require)은 저장소의 파일을 그대로 읽는 스텁으로
  if (context.parentURL?.endsWith('/src/components/find/NameSearch.tsx')) {
    const stub = { '../../data/dogam': './stubs/ui-mocks.mjs', '../../data/nameFiles': './stubs/name-files.mjs' }[specifier];
    if (stub) return { url: new URL(stub, import.meta.url).href, shortCircuit: true };
  }
  if (/^(\.\.\/)+recap\/make$/.test(specifier) && /\/src\/(screens|components)\//.test(context.parentURL ?? '')) {
    return { url: new URL('./stubs/recap-make.mjs', import.meta.url).href, shortCircuit: true };
  }
  if (specifier === '../collection/records' && (context.parentURL?.includes('/src/state/store.tsx') || context.parentURL?.includes('/src/components/GuideCard.tsx'))) {
    return { url: new URL('./stubs/collection-records.mjs', import.meta.url).href, shortCircuit: true };
  }
  // records.ts(시음 기록 이름 채우기)·atlas.ts(오프라인 목록) — 이름이 붙은 작은 도감 데이터로 대체
  if (
    (specifier === '../data/dogam' && context.parentURL?.endsWith('/src/collection/records.ts')) ||
    (specifier === './dogam' && context.parentURL?.endsWith('/src/data/atlas.ts'))
  ) {
    return { url: new URL('./stubs/dogam-names.mjs', import.meta.url).href, shortCircuit: true };
  }
  // recognizer.ts / store.tsx 는 `countryToIso` 만 사용 — match.ts 의 expo-asset/require(json) 의존을 스텁으로 대체
  if (
    (specifier === './match' && context.parentURL?.endsWith('/src/scan/recognizer.ts')) ||
    (specifier === '../scan/match' && (context.parentURL?.includes('/src/state/store.tsx') || context.parentURL?.endsWith('/src/collection/records.ts')))
  ) {
    return { url: new URL('./stubs/scan-match.mjs', import.meta.url).href, shortCircuit: true };
  }

  const flags = extractFlags(specifier, context.parentURL);
  const bare = specifier.split(/[?#]/)[0];
  const query = specifier.includes('?') ? specifier.slice(specifier.indexOf('?')) : '';

  if ((bare.startsWith('./') || bare.startsWith('../')) && context.parentURL) {
    // 명시적 .ts / .tsx 경로에 ?flags=... 전파
    if (/\.(ts|tsx)$/i.test(bare)) {
      const candidate = new URL(bare + query, context.parentURL);
      if (existsSync(fileURLToPath(new URL(bare, context.parentURL)))) {
        return { url: attachFlagsIfScoped(candidate, flags), shortCircuit: true };
      }
    }
    // 확장자 없는 상대 import → .ts / .tsx
    if (!/\.[a-z]+$/i.test(bare)) {
      for (const ext of ['.ts', '.tsx']) {
        const candidate = new URL(bare + ext, context.parentURL);
        if (existsSync(fileURLToPath(candidate))) {
          return { url: attachFlagsIfScoped(candidate, flags), shortCircuit: true };
        }
      }
      // 디렉터리 import('../auth') → index.ts (Metro 와 같은 해석)
      const index = new URL(bare.replace(/\/?$/, '/index.ts'), context.parentURL);
      if (existsSync(fileURLToPath(index))) {
        return { url: attachFlagsIfScoped(index, flags), shortCircuit: true };
      }
    }
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  const parsed = new URL(url);
  const bare = parsed.origin === 'null' ? url.split(/[?#]/)[0] : `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
  const flags = parsed.searchParams.get('flags');

  // 플래그 모듈 대체: src/auth/features.ts?flags=pub0,desc0 등
  if (flags && parsed.pathname.endsWith('/src/auth/features.ts')) {
    const tokens = new Set(flags.split(',').filter(Boolean));
    const email = tokens.has('email1') ? true : false;
    const pub = tokens.has('pub1') ? true : false;
    const desc = tokens.has('desc1') ? true : false;
    const demo = tokens.has('demo1') ? true : false;
    return {
      format: 'module',
      source: `export const EMAIL_AUTH_ENABLED = ${email};\nexport const PUBLIC_REVIEWS_ENABLED = ${pub};\nexport const PRODUCT_DESCRIPTION_ENABLED = ${desc};\nexport const DEMO_TOOLS_ENABLED = ${demo};\n`,
      shortCircuit: true,
    };
  }

  if (bare.startsWith('file://') && (bare.endsWith('.tsx') || bare.endsWith('/src/reviews/useMyReview.ts') || bare.endsWith('/src/collection/useCollectionState.ts'))) {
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

  // 앱의 JSON 데이터 — Metro 는 그냥 import 하지만 Node 는 `with { type: 'json' }` 를 요구한다
  if (bare.startsWith('file://') && /\/assets\/.+\.json$/.test(bare) && context.importAttributes?.type !== 'json') {
    return { format: 'module', source: `export default ${readFileSync(fileURLToPath(bare), 'utf8')};`, shortCircuit: true };
  }
  return nextLoad(url, context);
}
