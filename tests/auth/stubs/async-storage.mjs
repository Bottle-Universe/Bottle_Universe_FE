// 메모리 AsyncStorage — 토큰 평문 유출 검사 + get/set/remove 장애·지연(hook) 시뮬레이션을 지원한다.
export const store = new Map();
export const failGetKeys = new Set();
export const failSetKeys = new Set();
export const failRemoveKeys = new Set();
export const hooks = { onGet: null, onSet: null, onRemove: null };
export const __reset = () => {
  store.clear();
  failGetKeys.clear();
  failSetKeys.clear();
  failRemoveKeys.clear();
  hooks.onGet = null;
  hooks.onSet = null;
  hooks.onRemove = null;
};
export default {
  getItem: async (k) => {
    if (hooks.onGet) await hooks.onGet(k);
    if (failGetKeys.has(k)) throw new Error(`getItem failed: ${k}`);
    return store.has(k) ? store.get(k) : null;
  },
  setItem: async (k, v) => {
    if (hooks.onSet) await hooks.onSet(k, v);
    if (failSetKeys.has(k)) throw new Error(`setItem failed: ${k}`);
    store.set(k, v);
  },
  removeItem: async (k) => {
    if (hooks.onRemove) await hooks.onRemove(k);
    if (failRemoveKeys.has(k)) throw new Error(`removeItem failed: ${k}`);
    store.delete(k);
  },
};
