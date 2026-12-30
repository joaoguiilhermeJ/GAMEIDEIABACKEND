import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ImageInput } from '../../infrastructure/storage/image-policy';
import { StorageService } from '../../infrastructure/storage/storage.service';

const select = { avatarUrl: true, avatarPublicId: true } as const;

@Injectable()
export class AvatarsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  private async reference(id: string) {
    const reference = await this.prisma.user.findUnique({
      where: { id },
      select,
    });
    if (!reference) throw new NotFoundException();
    return reference;
  }

  async get(id: string) {
    const { avatarUrl } = await this.reference(id);
    return { avatarUrl };
  }

  async replace(id: string, input: ImageInput | null) {
    const previous = await this.reference(id);
    const uploaded = input && (await this.storage.upload('avatar', input));
    const data = {
      avatarUrl: uploaded?.url ?? null,
      avatarPublicId: uploaded?.publicId ?? null,
    };
    // Se o driver perder a confirmação do commit, preserve os arquivos.
    const { count } = await this.prisma.user.updateMany({
      where: { id, ...previous },
      data,
    });
    if (!count) {
      if (uploaded) await this.storage.deleteOwned('avatar', uploaded.publicId);
      throw new ConflictException();
    }
    if (previous.avatarPublicId)
      await this.storage.deleteOwned('avatar', previous.avatarPublicId);
    return { avatarUrl: data.avatarUrl };
  }
}
