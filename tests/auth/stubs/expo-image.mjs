// expo-image 스텁 — 사진은 react-native 스텁의 Image 처럼 그리고, 미리 받아 두라고 한 주소는 prefetched 에 적는다
import React from 'react';

export const prefetched = [];
export const Image = Object.assign(({ source, accessibilityLabel }) => React.createElement('img', { src: typeof source === 'string' ? source : source?.uri, 'data-rn': accessibilityLabel || undefined }), {
  prefetch: async (urls) => { prefetched.push(...[urls].flat()); return true; },
  configureCache() {},
});
