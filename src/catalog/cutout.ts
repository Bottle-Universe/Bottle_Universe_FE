// cutout.ts — 배경을 없앤 병 사진인지 주소로 가린다. 서버 응답에는 사진 종류가 없어, 이런 사진만 이 폴더에 올린다.
// 이런 사진은 뒤가 비쳐서, 사진이 떠오르는 동안 아래에 깔아 둔 병 그림을 물러나게 한다(components/BottleDisplay.tsx).
export const isCutout = (uri: string) => /\/products\/cutout\/[^/]+$/.test(uri.split('?')[0]);
