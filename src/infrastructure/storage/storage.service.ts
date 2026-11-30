import {
  BadGatewayException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { CLOUDINARY_STORAGE, CloudinaryStorage } from './cloudinary.provider';
import { ImageInput, ImagePurpose, normalizeImage } from './image-policy';

interface StoredImage {
  url: string;
  publicId: string;
}

const ownedId =
  /^spaw-ideias\/(avatar|cover)\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);

  constructor(
    @Inject(CLOUDINARY_STORAGE)
    private readonly cloudinary: CloudinaryStorage | null,
  ) {}

  async upload(purpose: ImagePurpose, input: ImageInput): Promise<StoredImage> {
    const cloudinary = this.cloudinary;
    if (!cloudinary) throw new ServiceUnavailableException();

    const image = await normalizeImage(purpose, input);
    const publicId = `spaw-ideias/${purpose}/${randomUUID()}`;
    try {
      return { url: await cloudinary.upload(image, publicId), publicId };
    } catch {
      await this.deleteOwned(purpose, publicId);
      this.logger.warn('Falha ao enviar imagem ao armazenamento.');
      throw new BadGatewayException();
    }
  }

  // O identificador vem de uma referência persistida ou de upload desta operação.
  async deleteOwned(
    purpose: ImagePurpose,
    publicId: string | null | undefined,
  ): Promise<boolean> {
    if (
      !publicId ||
      !ownedId.test(publicId) ||
      !publicId.startsWith(`spaw-ideias/${purpose}/`)
    )
      return false;

    try {
      if (!this.cloudinary) throw new Error('Armazenamento indisponível.');
      await this.cloudinary.delete(publicId);
      return true;
    } catch {
      this.logger.warn('Falha ao remover imagem do armazenamento.');
      return false;
    }
  }
}
