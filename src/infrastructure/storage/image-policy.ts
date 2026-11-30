import {
  BadRequestException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import sharp from 'sharp';

export const imageSizeLimits = {
  avatar: 2 * 1024 * 1024,
  cover: 5 * 1024 * 1024,
} as const;

export type ImagePurpose = keyof typeof imageSizeLimits;

export interface ImageInput {
  buffer: Buffer;
  mimeType: string;
}

const formats = {
  'image/jpeg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const;

function detectMime(buffer: Buffer): keyof typeof formats | undefined {
  if (buffer.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) {
    return 'image/jpeg';
  }
  if (buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) {
    return 'image/png';
  }
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
}

export async function normalizeImage(
  purpose: ImagePurpose,
  { buffer, mimeType }: ImageInput,
): Promise<Buffer> {
  const limit = imageSizeLimits[purpose];

  if (buffer.length > limit) throw new PayloadTooLargeException();
  if (buffer.length === 0) throw new BadRequestException('Imagem vazia.');

  const detected = detectMime(buffer);
  if (!detected || detected !== mimeType) {
    throw new UnsupportedMediaTypeException(
      'Use JPEG, PNG ou WebP com MIME correspondente.',
    );
  }

  let normalized: Buffer;
  try {
    const image = sharp(buffer, {
      failOn: 'warning',
      limitInputPixels: 12_000_000,
    });
    const metadata = await image.metadata();
    if (metadata.format !== formats[detected] || (metadata.pages ?? 1) > 1) {
      throw new Error('Imagem incompatível.');
    }

    normalized = await image.autoOrient().webp().toBuffer();
  } catch {
    throw new UnsupportedMediaTypeException(
      'Imagem inválida ou acima do limite de pixels.',
    );
  }

  if (normalized.length > limit) throw new PayloadTooLargeException();
  return normalized;
}
