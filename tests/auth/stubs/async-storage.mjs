// 메모리 AsyncStorage — 토큰이 "여기(평문)"에 새지 않는지 검사하려고 store 를 노출한다.
export const store = new Map();
export const failSetKeys = new Set();
export const failRemoveKeys = new Set();
export const __reset = () => { store.clear(); failSetKeys.clear(); failRemoveKeys.clear(); };
export default {
  getItem: async (k) => (store.has(k) ? store.get(k) : null),
  setItem: async (k, v) => {
    if (failSetKeys.has(k)) throw new Error(`setItem failed: ${k}`);
    store.set(k, v);
  },
  removeItem: async (k) => {
    if (failRemoveKeys.has(k)) throw new Error(`removeItem failed: ${k}`);
    store.delete(k);
  },
};
