import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { RawgClient } from './rawg.client';

const select = { id: true, name: true, genre: true, imageUrl: true } as const;

export interface RawgReference {
  id: string;
  name: string;
  genre: string;
  imageUrl: string | null;
  externalId: string;
  externalSource: 'RAWG';
  attributionUrl: string;
}

@Injectable()
export class RawgResolver {
  private readonly pending = new Map<string, Promise<RawgReference>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly rawg: RawgClient,
  ) {}

  async resolve(externalId: string): Promise<RawgReference> {
    if (
      typeof externalId !== 'string' ||
      !/^[1-9]\d{0,15}$/.test(externalId) ||
      !Number.isSafeInteger(Number(externalId))
    )
      throw new BadRequestException();

    const existing = this.pending.get(externalId);
    if (existing) return existing;
    const request = this.load(externalId);
    this.pending.set(externalId, request);
    try {
      return await request;
    } finally {
      this.pending.delete(externalId);
    }
  }

  private async load(externalId: string): Promise<RawgReference> {
    const pair = { externalSource: 'RAWG', externalId } as const;
    const where = { externalSource_externalId: pair };
    let local = await this.prisma.game.findUnique({ where, select });
    if (!local) {
      const game = await this.rawg.detail(Number(externalId));
      // A chave composta arbitra concorrência entre instâncias sem sobrescrever a vencedora.
      await this.prisma.game.createMany({
        data: {
          ...pair,
          name: game.name,
          genre: game.genre ?? 'Não informado',
          imageUrl: game.background_image,
        },
        skipDuplicates: true,
      });
      local = await this.prisma.game.findUniqueOrThrow({ where, select });
    }
    return { ...local, ...pair, attributionUrl: 'https://rawg.io/' };
  }
}
