// 메모리 AsyncStorage — 토큰이 "여기(평문)"에 새지 않는지 검사하려고 store 를 노출한다.
export const store = new Map();
export const __reset = () => store.clear();
export default {
  getItem: async (k) => (store.has(k) ? store.get(k) : null),
  setItem: async (k, v) => { store.set(k, v); },
  removeItem: async (k) => { store.delete(k); },
};
