export const openedUrls = [];
export const maybeCompleteAuthSession = () => ({ type: 'failed' });
export const openBrowserAsync = async (url) => {
  openedUrls.push(url);
  return { type: 'opened' };
};
export const __reset = () => { openedUrls.length = 0; };
