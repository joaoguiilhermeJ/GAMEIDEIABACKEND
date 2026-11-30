import { FactoryProvider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';
import { Environment } from '../../config/environment';

export const CLOUDINARY_STORAGE = Symbol('CLOUDINARY_STORAGE');

export interface CloudinaryStorage {
  upload(image: Buffer, publicId: string): Promise<string>;
  delete(publicId: string): Promise<void>;
}

export const cloudinaryProvider: FactoryProvider<CloudinaryStorage | null> = {
  provide: CLOUDINARY_STORAGE,
  inject: [ConfigService],
  useFactory: (config: ConfigService<Environment, true>) => {
    const credentials = config.get('cloudinary', { infer: true });
    if (!credentials) return null;

    const options = {
      cloud_name: credentials.cloudName,
      api_key: credentials.apiKey,
      api_secret: credentials.apiSecret,
      resource_type: 'image' as const,
      type: 'upload' as const,
      timeout: 15_000,
    };

    return {
      upload(image, publicId) {
        return new Promise((resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            {
              ...options,
              public_id: publicId,
              overwrite: false,
              allowed_formats: ['webp'],
            },
            (error, result) => {
              const url = result && URL.parse(result.secure_url);
              if (
                error ||
                !result ||
                result.public_id !== publicId ||
                result.resource_type !== 'image' ||
                result.format !== 'webp' ||
                !url ||
                url.origin !== 'https://res.cloudinary.com' ||
                url.username ||
                url.password ||
                url.search ||
                url.hash ||
                !url.pathname.startsWith(
                  `/${credentials.cloudName}/image/upload/`,
                ) ||
                !url.pathname.endsWith(`/${publicId}.webp`)
              ) {
                reject(
                  new Error('Cloudinary não confirmou o envio da imagem.'),
                );
                return;
              }
              resolve(url.href);
            },
          );

          stream.once('error', () => {
            reject(new Error('Falha no envio da imagem ao Cloudinary.'));
          });
          stream.end(image);
        });
      },
      async delete(publicId) {
        const response: unknown = await cloudinary.uploader.destroy(publicId, {
          ...options,
          invalidate: true,
        });
        if (
          typeof response !== 'object' ||
          response === null ||
          !('result' in response) ||
          (response.result !== 'ok' && response.result !== 'not found')
        ) {
          throw new Error('Cloudinary não confirmou a remoção da imagem.');
        }
      },
    };
  },
};
