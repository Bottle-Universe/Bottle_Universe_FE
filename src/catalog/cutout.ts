// cutout.ts — 배경을 없앤 병 사진인지 주소로 가린다. 서버 응답에는 사진 종류가 없어, 이런 사진만 이 폴더에 올린다.
// 흰 종이를 깔지 않고 어두운 화면 위에 바로 놓는다.
export const isCutout = (uri: string) => /\/products\/cutout\/[^/]+$/.test(uri.split('?')[0]);
