// 도감 국가 샤드(.dogam)를 에셋으로 번들 — 런타임 지연 로드(Asset + File.json)용.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push('dogam');

module.exports = config;
