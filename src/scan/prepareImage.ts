// scan/prepareImage.ts — 라벨 스캔 전송 전 이미지 규격화(긴 변 최대 1568px, JPEG 품질 0.8, EXIF 방향 반영).
// 원본 고해상도(12MP 등) 사진을 그대로 보내면 서버 비전 처리 시간 제한을 넘겨 MISS 가 발생할 수 있다.
// 작은 사진은 확대하지 않으며, HEIC/PNG 등 비-JPEG 입력도 항상 JPEG base64 로 변환해 반환한다.
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export const SCAN_MAX_LONG_EDGE = 1568;
export const SCAN_JPEG_QUALITY = 0.8;

export interface PreparedScanImage {
  uri: string;
  base64: string;
  width: number;
  height: number;
}

export class ScanImagePrepareError extends Error {
  readonly cause?: unknown;
  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = 'ScanImagePrepareError';
    this.cause = cause;
  }
}

export interface PrepareScanImageOptions {
  /** 선택적 원본 크기 힌트(렌더된 ImageRef 에 크기가 없을 때만 폴백으로 사용) */
  width?: number | null;
  height?: number | null;
  maxLongEdge?: number;
  compress?: number;
}

/**
 * 긴 변이 maxLongEdge 를 넘을 때만 축소 목표를 계산한다.
 * - 가로/정사각형(width >= height): { width: maxLongEdge }
 * - 세로(height > width): { height: maxLongEdge }
 * - 이미 maxLongEdge 이하인 작은 사진은 확대하지 않고 null 을 반환한다.
 */
export function computeScanResize(
  width: number | null | undefined,
  height: number | null | undefined,
  maxLongEdge: number = SCAN_MAX_LONG_EDGE,
): { width: number } | { height: number } | null {
  if (
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }
  if (Math.max(width, height) <= maxLongEdge) return null;
  return width >= height ? { width: maxLongEdge } : { height: maxLongEdge };
}

function safeRelease(obj: { release?: () => void } | null | undefined): void {
  try {
    obj?.release?.();
  } catch {
    /* 네이티브 공유 객체 해제 오류는 무시 */
  }
}

/**
 * 촬영·앨범 선택으로 얻은 로컬 이미지 URI 를 스캔 전송 규격(긴 변 최대 1568px, JPEG 0.8)으로 변환한다.
 * - Expo SDK 58 ImageManipulator.manipulate(uri, { maxWidth, maxHeight }) 로 디코딩 단계에서 다운샘플링하고
 *   EXIF 방향을 픽셀에 반영한다(작은 사진은 확대하지 않음).
 * - 로더가 maxWidth/maxHeight 를 적용하지 못한 경우에도 renderAsync() 뒤 크기를 한 번 더 확인해 resize 로 축소한다.
 * - 실패하면 원본으로 폴백하지 않고 ScanImagePrepareError 를 던진다.
 */
export async function prepareScanImage(
  uri: string | null | undefined,
  opts?: PrepareScanImageOptions,
): Promise<PreparedScanImage> {
  const trimmed = typeof uri === 'string' ? uri.trim() : '';
  if (!trimmed) {
    throw new ScanImagePrepareError('empty image uri');
  }
  const maxLongEdge = opts?.maxLongEdge ?? SCAN_MAX_LONG_EDGE;
  const compress = opts?.compress ?? SCAN_JPEG_QUALITY;

  let ctx: ReturnType<typeof ImageManipulator.manipulate> | null = null;
  let rendered: Awaited<ReturnType<ReturnType<typeof ImageManipulator.manipulate>['renderAsync']>> | null = null;

  try {
    ctx = ImageManipulator.manipulate(trimmed, { maxWidth: maxLongEdge, maxHeight: maxLongEdge });
    rendered = await ctx.renderAsync();

    // 디코딩 다운샘플링이 적용되지 않았더라도(예: 특수 포맷·로더) 긴 변 제한을 확실히 보장한다.
    // ImageRef 의 width/height 는 EXIF 방향이 반영된 픽셀 기준이다.
    const refW = rendered.width > 0 ? rendered.width : opts?.width;
    const refH = rendered.height > 0 ? rendered.height : opts?.height;
    const extraResize = computeScanResize(refW, refH, maxLongEdge);
    if (extraResize) {
      safeRelease(rendered);
      rendered = null;
      ctx.resize(extraResize);
      rendered = await ctx.renderAsync();
    }

    const saved = await rendered.saveAsync({
      format: SaveFormat.JPEG,
      compress,
      base64: true,
    });

    const outUri = typeof saved?.uri === 'string' ? saved.uri.trim() : '';
    const outBase64 = typeof saved?.base64 === 'string' ? saved.base64.trim() : '';
    if (!outUri || !outBase64) {
      throw new ScanImagePrepareError('resized image is missing uri or base64');
    }

    return {
      uri: outUri,
      base64: outBase64,
      width: saved.width,
      height: saved.height,
    };
  } catch (e) {
    if (e instanceof ScanImagePrepareError) throw e;
    throw new ScanImagePrepareError((e as Error)?.message || 'image prepare failed', e);
  } finally {
    safeRelease(rendered);
    safeRelease(ctx);
  }
}
