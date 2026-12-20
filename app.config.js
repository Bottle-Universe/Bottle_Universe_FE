// app.json 을 기반으로 Android App Link(intentFilters)만 환경변수로 주입한다.
// 소셜 로그인 callback 도메인(https://auth.<서비스도메인>/oauth/<provider>/callback)이 아직 미정이라
// app.json 에 고정값을 넣을 수 없다. EXPO_PUBLIC_AUTH_LINK_HOST 가 있을 때만 활성화되고, 없으면 app.json 그대로다.
//
// ⚠️ intentFilters 는 네이티브 매니페스트를 바꾼다 → 값을 넣거나 바꾼 뒤엔 dev client 를 다시 빌드해야 한다
//    (npx expo prebuild --clean 또는 npx expo run:android). Metro 재시작만으로는 반영되지 않는다.
// ⚠️ autoVerify 가 통과하려면 해당 호스트의 /.well-known/assetlinks.json 에 패키지명 + 서명 SHA-256 이 있어야 한다
//    (src/auth/README.md 참고). 검증에 실패하면 https 링크가 앱이 아니라 브라우저로 열린다.
module.exports = ({ config }) => {
  // src/auth/config.ts 의 AUTH_LINK_HOST 와 같은 정규화 — 두 곳은 항상 같은 호스트여야 한다.
  const host = (process.env.EXPO_PUBLIC_AUTH_LINK_HOST || '')
    .trim()
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, '');
  if (!host) return config;

  const existingDomains = (config.ios && config.ios.associatedDomains) || [];
  const iosDomains = [`applinks:${host}`, `webcredentials:${host}`].filter((d) => !existingDomains.includes(d));

  return {
    ...config,
    ios: {
      ...config.ios,
      associatedDomains: [...existingDomains, ...iosDomains],
    },
    android: {
      ...config.android,
      intentFilters: [
        ...((config.android && config.android.intentFilters) || []),
        {
          autoVerify: true,
          action: 'VIEW',
          // /oauth/google/callback, /oauth/kakao/callback(OAuth) + /auth/verify-email(이메일 인증, 백엔드 v0.2 §5.1·§8)
          data: [
            { scheme: 'https', host, pathPrefix: '/oauth' },
            { scheme: 'https', host, pathPrefix: '/auth/verify-email' },
          ],
          category: ['BROWSABLE', 'DEFAULT'],
        },
      ],
    },
  };
};
