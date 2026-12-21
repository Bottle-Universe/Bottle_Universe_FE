// expo-image-picker 테스트 스텁 — launchImageLibraryAsync 호출 기록 및 응답 제어.
export const pickCalls = [];
let pickImpl = async () => ({
  canceled: false,
  assets: [
    {
      uri: 'file:///cache/picker/picked-photo.heic',
      width: 4032,
      height: 3024,
      mimeType: 'image/heic',
    },
  ],
});

export function __setPickImpl(fn) {
  pickImpl = fn;
}

export function __reset() {
  pickCalls.length = 0;
  pickImpl = async () => ({
    canceled: false,
    assets: [
      {
        uri: 'file:///cache/picker/picked-photo.heic',
        width: 4032,
        height: 3024,
        mimeType: 'image/heic',
      },
    ],
  });
}

export async function launchImageLibraryAsync(opts) {
  pickCalls.push(opts ?? {});
  return pickImpl(opts);
}
