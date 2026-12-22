// expo-image-manipulator 테스트 스텁 — manipulate(uri, options) → resize → renderAsync → saveAsync + release 추적.
export const SaveFormat = {
  JPEG: 'jpeg',
  PNG: 'png',
  WEBP: 'webp',
};

export const FlipType = {
  Vertical: 'vertical',
  Horizontal: 'horizontal',
};

let seq = 0;
export const calls = [];
let customHandler = null;

function defaultBoundedSize(width, height, maxWidth, maxHeight) {
  let scale = 1;
  if (maxWidth && maxWidth > 0) scale = Math.min(scale, maxWidth / width);
  if (maxHeight && maxHeight > 0) scale = Math.min(scale, maxHeight / height);
  if (scale >= 1) return { width, height };
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function __setHandler(fn) {
  customHandler = fn;
}

export function __reset() {
  seq = 0;
  calls.length = 0;
  customHandler = null;
}

export const ImageManipulator = {
  manipulate(source, options) {
    const id = ++seq;
    const rec = {
      id,
      source,
      loadOptions: options ?? null,
      resizes: [],
      crops: [],
      saveOptions: null,
      ctxReleased: false,
      refReleaseCount: 0,
    };
    calls.push(rec);

    if (customHandler) {
      return customHandler(source, options, rec, { defaultBoundedSize });
    }

    let curW = 4032;
    let curH = 3024;
    if (options?.maxWidth || options?.maxHeight) {
      const b = defaultBoundedSize(curW, curH, options.maxWidth, options.maxHeight);
      curW = b.width;
      curH = b.height;
    }

    const ctx = {
      resize(size) {
        rec.resizes.push(size);
        if (size.width && size.height) {
          curW = size.width;
          curH = size.height;
        } else if (size.width) {
          curH = Math.max(1, Math.round((curH * size.width) / curW));
          curW = size.width;
        } else if (size.height) {
          curW = Math.max(1, Math.round((curW * size.height) / curH));
          curH = size.height;
        }
        return ctx;
      },
      rotate() { return ctx; },
      flip() { return ctx; },
      crop(rect) {
        rec.crops.push(rect);
        curW = rect.width;
        curH = rect.height;
        return ctx;
      },
      reset() { return ctx; },
      release() {
        rec.ctxReleased = true;
      },
      async renderAsync() {
        return {
          width: curW,
          height: curH,
          release() {
            rec.refReleaseCount += 1;
          },
          async saveAsync(saveOptions) {
            rec.saveOptions = saveOptions ?? null;
            return {
              uri: `file:///cache/ImageManipulator/resized-${id}.jpg`,
              width: curW,
              height: curH,
              base64: saveOptions?.base64 ? `RESIZED_B64_${id}_${curW}x${curH}` : undefined,
            };
          },
        };
      },
    };
    return ctx;
  },
};
