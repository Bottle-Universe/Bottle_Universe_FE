// 메모리 SecureStore — 호출 이력(calls)과 옵션(keychainService)을 기록해 검사할 수 있게 한다.
export const store = new Map();
export const calls = [];
export const __reset = () => { store.clear(); calls.length = 0; };

export async function getItemAsync(key, options) {
  calls.push({ op: 'get', key, options });
  return store.has(key) ? store.get(key) : null;
}
export async function setItemAsync(key, value, options) {
  calls.push({ op: 'set', key, options });
  store.set(key, value);
}
export async function deleteItemAsync(key, options) {
  calls.push({ op: 'delete', key, options });
  store.delete(key);
}
