export const MAX_PHOTO_EDGE_PX = 2048;
export const MAX_PHOTO_UPLOAD_BYTES = 10 * 1024 * 1024;
export const TARGET_PHOTO_UPLOAD_BYTES = Math.floor(9.5 * 1024 * 1024);
export const MIN_PHOTO_EDGE_PX = 320;
export const OUTPUT_PHOTO_MIME = 'image/jpeg';
export const JPEG_QUALITY_STEPS = [0.92, 0.85, 0.75, 0.65, 0.55, 0.45, 0.35] as const;
export const DIMENSION_SCALE_STEPS = [1, 0.85, 0.7, 0.55, 0.4] as const;

export type PhotoPrepareFailureReason = 'decode' | 'too-large' | 'encode';

export class PhotoPrepareError extends Error {
  readonly reason: PhotoPrepareFailureReason;

  constructor(reason: PhotoPrepareFailureReason, message: string) {
    super(message);
    this.name = 'PhotoPrepareError';
    this.reason = reason;
  }
}

export type ScaledSize = {
  width: number;
  height: number;
};

export type EncodeAttempt = ScaledSize & {
  quality: number;
};

export type DecodedPhoto = {
  width: number;
  height: number;
  source: CanvasImageSource;
  close: () => void;
};

export type PhotoRasterizer = {
  decode: (file: Blob) => Promise<DecodedPhoto>;
  encodeJpeg: (
    image: DecodedPhoto,
    width: number,
    height: number,
    quality: number,
  ) => Promise<Blob>;
};

export function isPhotoPrepareError(error: unknown): error is PhotoPrepareError {
  return error instanceof PhotoPrepareError;
}

export function scaleToMaxEdge(
  width: number,
  height: number,
  maxEdge = MAX_PHOTO_EDGE_PX,
): ScaledSize {
  const safeWidth = Math.max(1, Math.round(width));
  const safeHeight = Math.max(1, Math.round(height));
  const longest = Math.max(safeWidth, safeHeight);
  if (longest <= maxEdge) {
    return { width: safeWidth, height: safeHeight };
  }

  const scale = maxEdge / longest;
  return {
    width: Math.max(1, Math.round(safeWidth * scale)),
    height: Math.max(1, Math.round(safeHeight * scale)),
  };
}

export function jpegOutputFileName(originalName: string): string {
  const trimmed = originalName.trim();
  const base = trimmed.replace(/\.[^./\\]+$/, '').trim();
  return `${base || 'photo'}.jpg`;
}

export function fitsWellUnderUploadLimit(
  size: number,
  targetBytes = TARGET_PHOTO_UPLOAD_BYTES,
): boolean {
  return size <= targetBytes;
}

export function fitsUnderUploadLimit(
  size: number,
  maxBytes = MAX_PHOTO_UPLOAD_BYTES,
): boolean {
  return size <= maxBytes;
}

export function buildEncodePlan(width: number, height: number): EncodeAttempt[] {
  const base = scaleToMaxEdge(width, height);
  const attempts: EncodeAttempt[] = [];
  const seen = new Set<string>();

  for (const scale of DIMENSION_SCALE_STEPS) {
    const nextWidth = Math.max(1, Math.round(base.width * scale));
    const nextHeight = Math.max(1, Math.round(base.height * scale));
    const key = `${nextWidth}x${nextHeight}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);

    for (const quality of JPEG_QUALITY_STEPS) {
      attempts.push({ width: nextWidth, height: nextHeight, quality });
    }

    if (scale !== 1 && Math.max(nextWidth, nextHeight) <= MIN_PHOTO_EDGE_PX) {
      break;
    }
  }

  return attempts;
}

export async function preparePropertyPhoto(
  file: File,
  rasterizer: PhotoRasterizer = browserPhotoRasterizer,
): Promise<File> {
  let decoded: DecodedPhoto;
  try {
    decoded = await rasterizer.decode(file);
  } catch {
    throw new PhotoPrepareError(
      'decode',
      'Could not read this photo. Choose a JPEG, PNG, or WebP image and try again.',
    );
  }

  try {
    if (!decoded.width || !decoded.height) {
      throw new PhotoPrepareError(
        'decode',
        'Could not read this photo. Choose a JPEG, PNG, or WebP image and try again.',
      );
    }

    const plan = buildEncodePlan(decoded.width, decoded.height);
    let lastBlob: Blob | null = null;

    for (const attempt of plan) {
      try {
        lastBlob = await rasterizer.encodeJpeg(
          decoded,
          attempt.width,
          attempt.height,
          attempt.quality,
        );
      } catch {
        throw new PhotoPrepareError(
          'encode',
          'Could not prepare this photo for upload. Try a JPEG, PNG, or WebP image.',
        );
      }

      if (fitsWellUnderUploadLimit(lastBlob.size)) {
        return toJpegFile(lastBlob, file.name);
      }
    }

    if (lastBlob && fitsUnderUploadLimit(lastBlob.size)) {
      return toJpegFile(lastBlob, file.name);
    }

    throw new PhotoPrepareError(
      'too-large',
      'This photo is still too large after resizing and compression. Try a smaller image.',
    );
  } finally {
    decoded.close();
  }
}

export const propertyPhotoPreparer = {
  prepare: (file: File): Promise<File> => preparePropertyPhoto(file),
};

function toJpegFile(blob: Blob, originalName: string): File {
  return new File([blob], jpegOutputFileName(originalName), {
    type: OUTPUT_PHOTO_MIME,
    lastModified: Date.now(),
  });
}

async function decodeWithImageBitmap(file: Blob): Promise<DecodedPhoto> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    bitmap = await createImageBitmap(file);
  }

  return {
    width: bitmap.width,
    height: bitmap.height,
    source: bitmap,
    close: () => bitmap.close(),
  };
}

function loadHtmlImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      if (!image.naturalWidth || !image.naturalHeight) {
        reject(new Error('Image has no dimensions'));
        return;
      }
      resolve(image);
    };
    image.onerror = () => reject(new Error('Could not decode image'));
    image.src = url;
  });
}

async function decodeWithHtmlImage(file: Blob): Promise<DecodedPhoto> {
  const url = URL.createObjectURL(file);
  try {
    const image = await loadHtmlImage(url);
    return {
      width: image.naturalWidth,
      height: image.naturalHeight,
      source: image,
      close: () => URL.revokeObjectURL(url),
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

async function decodeInBrowser(file: Blob): Promise<DecodedPhoto> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await decodeWithImageBitmap(file);
    } catch {
      // Fall through to HTMLImageElement when bitmap decode is unavailable.
    }
  }
  return decodeWithHtmlImage(file);
}

function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Could not encode image'));
          return;
        }
        resolve(blob);
      },
      OUTPUT_PHOTO_MIME,
      quality,
    );
  });
}

export const browserPhotoRasterizer: PhotoRasterizer = {
  decode: decodeInBrowser,
  async encodeJpeg(image, width, height, quality) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas is not available');
    }

    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(image.source, 0, 0, width, height);
    return canvasToJpegBlob(canvas, quality);
  },
};
