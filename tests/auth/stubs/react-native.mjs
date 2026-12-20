// Platform.OS 는 테스트가 바꿀 수 있게 가변 객체로 둔다.
export const Platform = { OS: 'android' };
// 뒤로가기 처리(useHardwareBack) 가져오기용 — 테스트는 순수 함수 backStep 만 쓴다
export const BackHandler = { addEventListener: () => ({ remove() {} }) };
export const ToastAndroid = { SHORT: 0, show() {} };
export const openedLinkingUrls = [];
export const Linking = {
  openURL: async (url) => { openedLinkingUrls.push(url); },
  __reset: () => { openedLinkingUrls.length = 0; },
};
