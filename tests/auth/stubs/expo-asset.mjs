// 메모리 expo-asset 스텁 — 앱에 든 그림은 이미 내려받아 둔 것으로 본다
export const Asset = { fromModule: (file) => ({ downloadAsync: async () => ({ localUri: `file:///bundle/${file}` }) }) };
