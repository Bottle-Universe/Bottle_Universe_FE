// scan/prepareImage.ts — 라벨 스캔 전송 전 이미지 규격화(긴 변 최대 1568px, JPEG 품질 0.8, EXIF 방향 반영).
// 원본 고해상도(12MP 등) 사진을 그대로 보내면 서버 비전 처리 시간 제한을 넘겨 MISS 가 발생할 수 있다.
// 작은 사진은 확대하지 않으며, HEIC/PNG 등 비-JPEG 입력도 항상 JPEG base64 로 변환해 반환한다.
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { deleteAppCacheFileUri, isAppCacheFileUri } from '../auth/tempFiles';
import type { PixelRect } from './crop';

export const SCAN_MAX_LONG_EDGE = 1568;
export const SCAN_JPEG_QUALITY = 0.8;
// 사진첩 사진의 작업용 복사본 — 여기서 영역을 잘라 보내므로 12MP(4032px)는 줄이지 않고 그대로 둔다.
export const PHOTO_WORK_LONG_EDGE = 4096;
export const PHOTO_WORK_QUALITY = 0.92;

export interface PreparedScanImage {
  uri: string;
  base64: string;
  width: number;
  height: number;
}

export class ScanImagePrepareError extends Error {
  readonly cause?: unknown;
  /** 비정상 출력 파일 삭제에 실패했을 때 호출자가 활성 계정에 추적할 수 있도록 남긴 앱 캐시 URI */
  readonly orphanUri: string | null;
  constructor(message: string, cause?: unknown, orphanUri: string | null = null) {
    super(message);
    this.name = 'ScanImagePrepareError';
    this.cause = cause;
    this.orphanUri = orphanUri;
  }
}

export interface PrepareScanImageOptions {
  /** 선택적 원본 크기 힌트(렌더된 ImageRef 에 크기가 없을 때만 폴백으로 사용) */
  width?: number | null;
  height?: number | null;
  maxLongEdge?: number;
  compress?: number;
  /** 잘라 낼 영역(원본 픽셀). 원본 해상도에서 먼저 자른 뒤 축소해 멀리 찍힌 라벨 글자를 살린다. */
  crop?: PixelRect | null;
  /** 전송하지 않는 복사본은 false — 큰 base64 문자열을 만들지 않는다(기본 true). */
  base64?: boolean;
}

/**
 * 긴 변이 maxLongEdge 를 넘을 때만 정수 축소 목표({ width, height })를 계산한다.
 * - 양쪽 치수를 정수 픽셀로 함께 지정해 플랫폼별 비율 나눗셈·ceil 반올림으로 긴 변이 maxLongEdge 를 넘지 않게 한다.
 * - 이미 maxLongEdge 이하인 작은 사진은 확대하지 않고 null 을 반환한다.
 */
export function computeScanResize(
  width: number | null | undefined,
  height: number | null | undefined,
  maxLongEdge: number = SCAN_MAX_LONG_EDGE,
): { width: number; height: number } | null {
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
  if (width >= height) {
    return {
      width: maxLongEdge,
      height: Math.max(1, Math.min(maxLongEdge, Math.round((height * maxLongEdge) / width))),
    };
  }
  return {
    width: Math.max(1, Math.min(maxLongEdge, Math.round((width * maxLongEdge) / height))),
    height: maxLongEdge,
  };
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
  const wantBase64 = opts?.base64 !== false;

  let ctx: ReturnType<typeof ImageManipulator.manipulate> | null = null;
  let rendered: Awaited<ReturnType<ReturnType<typeof ImageManipulator.manipulate>['renderAsync']>> | null = null;

  try {
    if (opts?.crop) {
      // 디코딩 때 미리 줄이면 자를 좌표가 어긋나고 해상도도 잃으므로 원본 크기로 연다.
      ctx = ImageManipulator.manipulate(trimmed);
      ctx.crop(opts.crop);
    } else {
      ctx = ImageManipulator.manipulate(trimmed, { maxWidth: maxLongEdge, maxHeight: maxLongEdge });
    }
    rendered = await ctx.renderAsync();

    // 디코딩 다운샘플링이 적용되지 않았더라도(예: 특수 포맷·로더) 긴 변 제한을 확실히 보장한다.
    // ImageRef 의 width/height 는 EXIF 방향이 반영된 픽셀 기준이다.
    const refW = rendered.width > 0 ? rendered.width : opts?.crop?.width ?? opts?.width;
    const refH = rendered.height > 0 ? rendered.height : opts?.crop?.height ?? opts?.height;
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
      base64: wantBase64,
    });

    const outUri = typeof saved?.uri === 'string' ? saved.uri.trim() : '';
    const outBase64 = typeof saved?.base64 === 'string' ? saved.base64.trim() : '';
    const outW = saved?.width;
    const outH = saved?.height;
    const hasValidDims =
      typeof outW === 'number' &&
      typeof outH === 'number' &&
      Number.isFinite(outW) &&
      Number.isFinite(outH) &&
      outW > 0 &&
      outH > 0 &&
      Math.max(outW, outH) <= maxLongEdge;

    if (!outUri || (wantBase64 && !outBase64) || !hasValidDims) {
      let orphanUri: string | null = null;
      if (outUri) {
        const deleted = await deleteAppCacheFileUri(outUri);
        if (!deleted && (await isAppCacheFileUri(outUri))) {
          orphanUri = outUri;
        }
      }
      throw new ScanImagePrepareError(
        !outUri || (wantBase64 && !outBase64)
          ? 'resized image is missing uri or base64'
          : `invalid resized dimensions: ${String(outW)}x${String(outH)}`,
        undefined,
        orphanUri,
      );
    }

    return {
      uri: outUri,
      base64: outBase64,
      width: outW,
      height: outH,
    };
  } catch (e) {
    if (e instanceof ScanImagePrepareError) throw e;
    throw new ScanImagePrepareError((e as Error)?.message || 'image prepare failed', e);
  } finally {
    safeRelease(rendered);
    safeRelease(ctx);
  }
}

/** 사진첩에서 고른 사진을 자르기 화면용 복사본으로 만든다(방향 반영, JPEG 통일). 크기를 정확히 알아야 자를 좌표가 맞는다. */
export function preparePhotoCopy(uri: string, size?: { width?: number | null; height?: number | null }): Promise<PreparedScanImage> {
  return prepareScanImage(uri, { ...size, maxLongEdge: PHOTO_WORK_LONG_EDGE, compress: PHOTO_WORK_QUALITY, base64: false });
}
