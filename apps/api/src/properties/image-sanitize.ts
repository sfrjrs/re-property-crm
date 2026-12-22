import { BadRequestException } from '@nestjs/common';
import sharp from 'sharp';

const MAX_EDGE_PX = 4096;

const ALLOWED_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);

export type SanitizedImage = {
  buffer: Buffer;
  contentType: string;
  extension: 'jpg' | 'png' | 'webp';
};

export async function sanitizePropertyPhoto(
  buffer: Buffer,
  mimeType: string,
): Promise<SanitizedImage> {
  if (!ALLOWED_MIME.has(mimeType)) {
    throw new BadRequestException(
      'Only JPEG, PNG, and WebP images are allowed',
    );
  }

  try {
    const image = sharp(buffer, { failOn: 'error' }).rotate();
    const metadata = await image.metadata();

    if (!metadata.width || !metadata.height) {
      throw new BadRequestException('Could not read image dimensions');
    }

    if (metadata.width > MAX_EDGE_PX || metadata.height > MAX_EDGE_PX) {
      throw new BadRequestException(
        `Image must be at most ${MAX_EDGE_PX}px on each side`,
      );
    }

    if (mimeType === 'image/jpeg') {
      return {
        buffer: await image.jpeg({ quality: 85 }).toBuffer(),
        contentType: 'image/jpeg',
        extension: 'jpg',
      };
    }

    if (mimeType === 'image/png') {
      return {
        buffer: await image.png().toBuffer(),
        contentType: 'image/png',
        extension: 'png',
      };
    }

    return {
      buffer: await image.webp({ quality: 85 }).toBuffer(),
      contentType: 'image/webp',
      extension: 'webp',
    };
  } catch (error) {
    if (error instanceof BadRequestException) {
      throw error;
    }
    throw new BadRequestException('Invalid or unsupported image file');
  }
}