// app.json 을 기반으로 Android App Link(intentFilters)와 iOS Associated Domains 를 환경변수로 주입하고,
// production 빌드에서는 HTTPS redirect · Associated Domains · PKCE 조합이 어긋나면 즉시 빌드를 실패시킨다.
//
// ⚠️ intentFilters / associatedDomains 는 네이티브 설정을 바꾼다 → 값을 넣거나 바꾼 뒤엔
//    네이티브 클린 빌드(EAS build 또는 npx expo prebuild --clean)가 필요하다.
const clean = (v) => (typeof v === 'string' && v.trim() ? v.trim() : '');

const normalizeHost = (raw) =>
  clean(raw)
    .replace(/^https?:\/\//i, '')
    .replace(/\/+$/, '');

function validateProductionOAuth(env, host, existingDomains) {
  const errors = [];

  if (!host) {
    errors.push('EXPO_PUBLIC_AUTH_LINK_HOST is required in production builds (cannot fall back to custom scheme).');
  } else if (/[/?#\s]/.test(host)) {
    errors.push(`EXPO_PUBLIC_AUTH_LINK_HOST must be a plain hostname without path or query: "${host}"`);
  }

  for (const d of existingDomains) {
    if (typeof d === 'string' && d.includes('?mode=developer')) {
      errors.push(`iOS associatedDomains must not include ?mode=developer in production builds: "${d}"`);
    }
  }

  const apiUrl = clean(env.EXPO_PUBLIC_AUTH_API_URL) || clean(env.EXPO_PUBLIC_API_URL);
  if (!apiUrl || !/^https:\/\//i.test(apiUrl)) {
    errors.push('EXPO_PUBLIC_AUTH_API_URL (or EXPO_PUBLIC_API_URL) must be an https:// URL in production builds.');
  }

  const providers = [
    {
      name: 'google',
      clientIdEnv: 'EXPO_PUBLIC_GOOGLE_CLIENT_ID',
      redirectEnv: 'EXPO_PUBLIC_GOOGLE_REDIRECT_URI',
      pkceEnv: 'EXPO_PUBLIC_GOOGLE_USE_PKCE',
      expectedPath: '/oauth/google/callback',
    },
    {
      name: 'kakao',
      clientIdEnv: 'EXPO_PUBLIC_KAKAO_CLIENT_ID',
      redirectEnv: 'EXPO_PUBLIC_KAKAO_REDIRECT_URI',
      pkceEnv: 'EXPO_PUBLIC_KAKAO_USE_PKCE',
      expectedPath: '/oauth/kakao/callback',
    },
  ];

  for (const p of providers) {
    if (!clean(env[p.clientIdEnv])) {
      errors.push(`${p.clientIdEnv} is required in production builds.`);
    }

    if (clean(env[p.pkceEnv]).toLowerCase() === 'false') {
      errors.push(`${p.pkceEnv}=false is forbidden in production builds; PKCE must stay enabled.`);
    }

    const explicitRedirect = clean(env[p.redirectEnv]);
    if (!explicitRedirect) continue;

    let parsed;
    try {
      parsed = new URL(explicitRedirect);
    } catch {
      errors.push(`${p.redirectEnv} is not a valid URL: "${explicitRedirect}"`);
      continue;
    }

    if (parsed.protocol !== 'https:') {
      errors.push(`${p.redirectEnv} must use https:// in production builds (got "${explicitRedirect}").`);
    }
    if (host && parsed.host.toLowerCase() !== host.toLowerCase()) {
      errors.push(
        `${p.redirectEnv} host ("${parsed.host}") must match EXPO_PUBLIC_AUTH_LINK_HOST ("${host}") so iOS Universal Links and Android App Links can intercept the callback.`,
      );
    }
    if (parsed.pathname !== p.expectedPath) {
      errors.push(`${p.redirectEnv} path ("${parsed.pathname}") must be exactly "${p.expectedPath}".`);
    }
  }

  if (errors.length) {
    throw new Error(`[Bottle Universe] Invalid production OAuth configuration:\n- ${errors.join('\n- ')}`);
  }
}

module.exports = ({ config }) => {
  const env = process.env;
  const isProduction = env.EAS_BUILD_PROFILE === 'production' || env.APP_ENV === 'production';
  const existingDomains = (config.ios && config.ios.associatedDomains) || [];
  // src/auth/config.ts 의 AUTH_LINK_HOST 와 같은 정규화 — 두 곳은 항상 같은 호스트여야 한다.
  const host = normalizeHost(env.EXPO_PUBLIC_AUTH_LINK_HOST);

  if (isProduction) {
    validateProductionOAuth(env, host, existingDomains);
  }

  if (!host) return config;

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
