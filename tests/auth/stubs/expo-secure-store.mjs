// 메모리 SecureStore — 호출 이력(calls), 삭제 실패, getItemAsync 지연(hook) 시뮬레이션을 지원한다.
export const store = new Map();
export const calls = [];
export const control = { failDelete: false, onGet: null };
export const __reset = () => { store.clear(); calls.length = 0; control.failDelete = false; control.onGet = null; };

export async function getItemAsync(key, options) {
  calls.push({ op: 'get', key, options });
  if (control.onGet) await control.onGet(key);
  return store.has(key) ? store.get(key) : null;
}
export async function setItemAsync(key, value, options) {
  calls.push({ op: 'set', key, options });
  store.set(key, value);
}
export async function deleteItemAsync(key, options) {
  calls.push({ op: 'delete', key, options });
  if (control.failDelete) throw new Error('securestore delete failed');
  store.delete(key);
}
