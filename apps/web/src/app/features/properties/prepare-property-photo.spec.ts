import {
  MAX_PHOTO_EDGE_PX,
  MAX_PHOTO_UPLOAD_BYTES,
  OUTPUT_PHOTO_MIME,
  PhotoPrepareError,
  TARGET_PHOTO_UPLOAD_BYTES,
  buildEncodePlan,
  fitsUnderUploadLimit,
  fitsWellUnderUploadLimit,
  jpegOutputFileName,
  preparePropertyPhoto,
  scaleToMaxEdge,
  type DecodedPhoto,
  type PhotoRasterizer,
} from './prepare-property-photo';

type EncodeCall = {
  width: number;
  height: number;
  quality: number;
};

function fakeDecoded(width: number, height: number): DecodedPhoto & { closed: boolean } {
  const decoded = {
    width,
    height,
    source: {} as CanvasImageSource,
    closed: false,
    close() {
      decoded.closed = true;
    },
  };
  return decoded;
}

function fakeRasterizer(options: {
  width: number;
  height: number;
  encodeSize: (width: number, height: number, quality: number) => number;
  decodeError?: boolean;
  encodeError?: boolean;
}): PhotoRasterizer & { calls: EncodeCall[]; decoded: ReturnType<typeof fakeDecoded> | null } {
  const rasterizer = {
    calls: [] as EncodeCall[],
    decoded: null as ReturnType<typeof fakeDecoded> | null,
    async decode() {
      if (options.decodeError) {
        throw new Error('decode failed');
      }
      rasterizer.decoded = fakeDecoded(options.width, options.height);
      return rasterizer.decoded;
    },
    async encodeJpeg(
      _image: DecodedPhoto,
      width: number,
      height: number,
      quality: number,
    ) {
      rasterizer.calls.push({ width, height, quality });
      if (options.encodeError) {
        throw new Error('encode failed');
      }
      const size = options.encodeSize(width, height, quality);
      return new Blob([new Uint8Array(size)], { type: OUTPUT_PHOTO_MIME });
    },
  };
  return rasterizer;
}

function pickerFile(name: string, type: string, size = 32): File {
  return new File([new Uint8Array(size)], name, { type });
}

describe('scaleToMaxEdge', () => {
  it('scales down images whose longest edge exceeds 2048px and keeps aspect ratio', () => {
    expect(scaleToMaxEdge(4000, 3000)).toEqual({ width: 2048, height: 1536 });
    expect(scaleToMaxEdge(1000, 4000)).toEqual({ width: 512, height: 2048 });
  });

  it('does not upscale images already within the max edge', () => {
    expect(scaleToMaxEdge(800, 600)).toEqual({ width: 800, height: 600 });
    expect(scaleToMaxEdge(MAX_PHOTO_EDGE_PX, 1200)).toEqual({
      width: MAX_PHOTO_EDGE_PX,
      height: 1200,
    });
  });
});

describe('jpegOutputFileName', () => {
  it('replaces the original extension with .jpg', () => {
    expect(jpegOutputFileName('kitchen.PNG')).toBe('kitchen.jpg');
    expect(jpegOutputFileName('front.webp')).toBe('front.jpg');
    expect(jpegOutputFileName('no-extension')).toBe('no-extension.jpg');
    expect(jpegOutputFileName('')).toBe('photo.jpg');
  });
});

describe('upload byte limits', () => {
  it('treats sizes at the 10 MB cap as allowed and prefers a smaller target', () => {
    expect(fitsUnderUploadLimit(MAX_PHOTO_UPLOAD_BYTES)).toBe(true);
    expect(fitsUnderUploadLimit(MAX_PHOTO_UPLOAD_BYTES + 1)).toBe(false);
    expect(fitsWellUnderUploadLimit(TARGET_PHOTO_UPLOAD_BYTES)).toBe(true);
    expect(fitsWellUnderUploadLimit(TARGET_PHOTO_UPLOAD_BYTES + 1)).toBe(false);
  });
});

describe('buildEncodePlan', () => {
  it('starts at the scaled size and later steps quality and dimensions down', () => {
    const plan = buildEncodePlan(4096, 2048);
    expect(plan[0]).toEqual({ width: 2048, height: 1024, quality: 0.92 });
    expect(plan.some((attempt) => attempt.quality < 0.92)).toBe(true);
    expect(plan.some((attempt) => attempt.width < 2048)).toBe(true);
    expect(plan.every((attempt) => attempt.width <= 2048 && attempt.height <= 1024)).toBe(
      true,
    );
  });

  it('keeps original dimensions for small images on the first attempts', () => {
    const plan = buildEncodePlan(640, 480);
    expect(plan[0]).toEqual({ width: 640, height: 480, quality: 0.92 });
  });
});

describe('preparePropertyPhoto', () => {
  it('resizes large dimensions, re-encodes to JPEG, and updates the filename', async () => {
    const rasterizer = fakeRasterizer({
      width: 4000,
      height: 3000,
      encodeSize: () => 120_000,
    });

    const prepared = await preparePropertyPhoto(
      pickerFile('porch.png', 'image/png'),
      rasterizer,
    );

    expect(rasterizer.calls[0]).toEqual({ width: 2048, height: 1536, quality: 0.92 });
    expect(prepared.type).toBe(OUTPUT_PHOTO_MIME);
    expect(prepared.name).toBe('porch.jpg');
    expect(prepared.size).toBe(120_000);
    expect(rasterizer.decoded?.closed).toBe(true);
  });

  it('does not upscale small images and still re-encodes them', async () => {
    const rasterizer = fakeRasterizer({
      width: 800,
      height: 600,
      encodeSize: () => 40_000,
    });

    const prepared = await preparePropertyPhoto(
      pickerFile('small.webp', 'image/webp'),
      rasterizer,
    );

    expect(rasterizer.calls).toEqual([{ width: 800, height: 600, quality: 0.92 }]);
    expect(prepared.name).toBe('small.jpg');
    expect(prepared.type).toBe(OUTPUT_PHOTO_MIME);
  });

  it('accepts picker files larger than 10 MB and compresses until under the cap', async () => {
    const rasterizer = fakeRasterizer({
      width: 3000,
      height: 2000,
      encodeSize: (_width, _height, quality) =>
        quality > 0.8 ? MAX_PHOTO_UPLOAD_BYTES + 250_000 : TARGET_PHOTO_UPLOAD_BYTES - 1024,
    });
    const oversized = pickerFile(
      'huge.jpg',
      'image/jpeg',
      MAX_PHOTO_UPLOAD_BYTES + 2048,
    );

    const prepared = await preparePropertyPhoto(oversized, rasterizer);

    expect(oversized.size).toBeGreaterThan(MAX_PHOTO_UPLOAD_BYTES);
    expect(rasterizer.calls.length).toBeGreaterThan(1);
    expect(prepared.size).toBeLessThanOrEqual(TARGET_PHOTO_UPLOAD_BYTES);
    expect(prepared.size).toBeLessThanOrEqual(MAX_PHOTO_UPLOAD_BYTES);
    expect(prepared.name).toBe('huge.jpg');
  });

  it('steps dimensions down when quality reduction is not enough', async () => {
    const rasterizer = fakeRasterizer({
      width: 2048,
      height: 1536,
      encodeSize: (width) =>
        width >= 2048 ? MAX_PHOTO_UPLOAD_BYTES + 50_000 : TARGET_PHOTO_UPLOAD_BYTES - 10,
    });

    const prepared = await preparePropertyPhoto(
      pickerFile('wide.jpg', 'image/jpeg'),
      rasterizer,
    );

    expect(rasterizer.calls.some((call) => call.width < 2048)).toBe(true);
    expect(prepared.size).toBeLessThanOrEqual(TARGET_PHOTO_UPLOAD_BYTES);
  });

  it('returns a too-large error when compression cannot fit under 10 MB', async () => {
    const rasterizer = fakeRasterizer({
      width: 2048,
      height: 2048,
      encodeSize: () => MAX_PHOTO_UPLOAD_BYTES + 1,
    });

    await expect(
      preparePropertyPhoto(pickerFile('dense.jpg', 'image/jpeg'), rasterizer),
    ).rejects.toMatchObject({
      name: 'PhotoPrepareError',
      reason: 'too-large',
    });
    expect(rasterizer.decoded?.closed).toBe(true);
  });

  it('does not fall back to the original file when decoding fails', async () => {
    const rasterizer = fakeRasterizer({
      width: 100,
      height: 100,
      encodeSize: () => 10,
      decodeError: true,
    });
    const original = pickerFile('broken.heic', 'image/heic');

    await expect(preparePropertyPhoto(original, rasterizer)).rejects.toBeInstanceOf(
      PhotoPrepareError,
    );
    await expect(preparePropertyPhoto(original, rasterizer)).rejects.toMatchObject({
      reason: 'decode',
    });
    expect(rasterizer.calls).toEqual([]);
  });
});
