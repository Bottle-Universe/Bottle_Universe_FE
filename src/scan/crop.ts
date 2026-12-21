// scan/crop.ts — 사진첩 사진 자르기 상자의 좌표 계산. 화면과 무관한 순수 함수라 테스트에서 그대로 쓴다.
// 상자(CropBox)는 사진 크기에 대한 비율(0~1)로 저장한다 — 화면 크기가 바뀌거나 탭을 오가도 같은 영역을 가리킨다.

export interface CropBox { x: number; y: number; w: number; h: number }
export interface Size { width: number; height: number }
export interface Frame { x: number; y: number; width: number; height: number }
export interface PixelRect { originX: number; originY: number; width: number; height: number }
// 끌기 시작 위치가 정하는 동작 — 가로(l/r)·세로(t/b) 변을 움직이거나 상자 전체를 옮긴다.
export interface CropGrip { h: 'l' | 'r' | null; v: 't' | 'b' | null; move: boolean }

export const FULL_CROP: CropBox = { x: 0, y: 0, w: 1, h: 1 };
export const CROP_MIN_VIEW = 56; // 화면에서 손가락으로 다시 잡을 수 있는 최소 크기(pt)
export const CROP_MIN_PIXELS = 200; // 라벨 글자를 읽을 수 있는 최소 원본 크기(px)
export const CROP_TOUCH = 28; // 변·모서리를 잡는 여유(pt)
export const CROP_TAP_SLOP = 6; // 이보다 적게 움직이고 떼면 끌기가 아니라 누르기로 본다(pt)

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** 사진 전체가 보이도록(contain) 영역 가운데에 놓았을 때의 표시 위치 */
export function fitContain(image: Size, area: Size, pad = 0): Frame {
  const aw = Math.max(0, area.width - pad * 2);
  const ah = Math.max(0, area.height - pad * 2);
  if (!(image.width > 0) || !(image.height > 0) || !aw || !ah) return { x: 0, y: 0, width: 0, height: 0 };
  const s = Math.min(aw / image.width, ah / image.height);
  const width = image.width * s;
  const height = image.height * s;
  return { x: (area.width - width) / 2, y: (area.height - height) / 2, width, height };
}

/** 상자의 최소 크기(비율) — 화면에서 잡을 수 있고 글자도 읽을 수 있는 크기 중 큰 쪽. 작은 사진은 사진 전체까지. */
export function minCropSize(image: Size, frame: Size): { w: number; h: number } {
  const one = (px: number, pt: number) => Math.min(1, Math.max(CROP_MIN_VIEW / Math.max(1, pt), CROP_MIN_PIXELS / Math.max(1, px)));
  return { w: one(image.width, frame.width), h: one(image.height, frame.height) };
}

// 한 축에서 어느 변을 잡았는지. 상자가 작아도 가운데는 이동으로 남도록 안쪽 여유는 1/4 까지만 쓴다.
function gripAxis<T>(p: number, lo: number, hi: number, start: T, end: T): T | null | undefined {
  if (p < lo - CROP_TOUCH || p > hi + CROP_TOUCH) return undefined;
  const inner = Math.min(CROP_TOUCH, (hi - lo) / 4);
  if (p <= lo + inner) return start;
  if (p >= hi - inner) return end;
  return null;
}

/** 손가락이 닿은 위치(화면 좌표)로 동작을 정한다. 상자에서 멀면 null. */
export function hitCrop(point: { x: number; y: number }, box: CropBox, frame: Frame): CropGrip | null {
  const l = frame.x + box.x * frame.width;
  const t = frame.y + box.y * frame.height;
  const h = gripAxis<'l' | 'r'>(point.x, l, l + box.w * frame.width, 'l', 'r');
  const v = gripAxis<'t' | 'b'>(point.y, t, t + box.h * frame.height, 't', 'b');
  if (h === undefined || v === undefined) return null;
  return { h, v, move: h === null && v === null };
}

/** 끌기 시작 때의 상자에 이동량(화면 pt)을 적용한다. 사진 밖으로 나가거나 최소 크기보다 작아지지 않는다. */
export function dragCrop(start: CropBox, grip: CropGrip, dx: number, dy: number, frame: Size, min: { w: number; h: number }): CropBox {
  if (!(frame.width > 0) || !(frame.height > 0)) return start;
  const nx = dx / frame.width;
  const ny = dy / frame.height;
  if (grip.move) {
    return { ...start, x: clamp(start.x + nx, 0, 1 - start.w), y: clamp(start.y + ny, 0, 1 - start.h) };
  }
  let { x, y, w, h } = start;
  if (grip.h === 'l') {
    const right = x + w;
    x = clamp(x + nx, 0, Math.max(0, right - min.w));
    w = right - x;
  } else if (grip.h === 'r') {
    w = clamp(w + nx, Math.min(min.w, 1 - x), 1 - x);
  }
  if (grip.v === 't') {
    const bottom = y + h;
    y = clamp(y + ny, 0, Math.max(0, bottom - min.h));
    h = bottom - y;
  } else if (grip.v === 'b') {
    h = clamp(h + ny, Math.min(min.h, 1 - y), 1 - y);
  }
  return { x, y, w, h };
}

/**
 * 라벨을 눌렀을 때의 상자 — 처음에는 누른 곳을 가운데로 라벨 크기의 상자를 놓고, 이미 고른 뒤에는 같은 크기로 옮긴다.
 * 끌기로 봐야 하는 자리(고른 상자 안쪽·변, 사진 전체일 때의 모서리)와 사진 밖은 null.
 */
export function tapCrop(point: { x: number; y: number }, box: CropBox, frame: Frame, min: { w: number; h: number }): CropBox | null {
  const px = (point.x - frame.x) / frame.width;
  const py = (point.y - frame.y) / frame.height;
  if (!(px >= 0 && px <= 1 && py >= 0 && py <= 1)) return null;
  const grip = hitCrop(point, box, frame);
  const full = isFullCrop(box);
  if (grip && !(full && !(grip.h && grip.v))) return null;
  const side = Math.min(frame.width, frame.height) * 0.42;
  const w = full ? clamp(side / frame.width, min.w, 1) : box.w;
  const h = full ? clamp((side * 1.15) / frame.height, min.h, 1) : box.h;
  return { x: clamp(px - w / 2, 0, 1 - w), y: clamp(py - h / 2, 0, 1 - h), w, h };
}

/** 사진을 자르는 중인지 — 이때는 탭 바를 숨겨 사진을 크게 보여 준다. 스캔을 시작하면 다른 탭을 볼 수 있게 다시 나온다. */
export function isCropping(s: { tab: string; photo: string | null; photoSize: Size | null; scanning: boolean }): boolean {
  return s.tab === 'scan' && s.photo != null && s.photoSize != null && !s.scanning;
}

/** 사실상 사진 전체인지 — 손끝 오차(0.5%)는 전체로 본다 */
export function isFullCrop(box: CropBox | null | undefined): boolean {
  if (!box) return true;
  return box.x <= 0.005 && box.y <= 0.005 && box.x + box.w >= 0.995 && box.y + box.h >= 0.995;
}

/** 비율 상자를 원본 픽셀 사각형으로. 정수로 맞추고 사진 밖으로 나가지 않게 한다(네이티브 crop 은 벗어나면 실패). */
export function cropToPixels(box: CropBox, image: Size): PixelRect {
  const originX = clamp(Math.round(box.x * image.width), 0, Math.max(0, image.width - 1));
  const originY = clamp(Math.round(box.y * image.height), 0, Math.max(0, image.height - 1));
  return {
    originX,
    originY,
    width: clamp(Math.round(box.w * image.width), 1, image.width - originX),
    height: clamp(Math.round(box.h * image.height), 1, image.height - originY),
  };
}
