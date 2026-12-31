// 메모리 expo-asset 스텁 — 앱에 든 그림은 이미 내려받아 둔 것으로 본다
export const bundled = (file) => `file:///bundle/${file}`;
export const Asset = { fromModule: (file) => ({ localUri: bundled(file), downloadAsync: async () => ({ localUri: bundled(file) }) }) };
