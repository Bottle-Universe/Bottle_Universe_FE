// expo-font 스텁 — 읽어 들인 글꼴의 이름만 적어 둔다
export const loaded = new Set();
export const loadAsync = async (fonts) => { Object.keys(fonts).forEach((name) => loaded.add(name)); };
