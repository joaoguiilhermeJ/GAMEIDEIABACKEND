import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import {
  PublicCatalogQueryDto,
  CreateGameDto,
  UpdateGameDto,
} from './catalog.dto';

const internal = { externalSource: null, externalId: null };
const select = {
  id: true,
  name: true,
  genre: true,
  description: true,
  imageUrl: true,
  linkUrl: true,
  developerId: true,
  developer: { select: { user: { select: { name: true } } } },
  _count: { select: { posts: true } },
} as const;

function literal(value: string) {
  return value.replace(/[\\%_]/g, '\\$&');
}

function present({
  developer,
  _count,
  ...game
}: Prisma.GameGetPayload<{ select: typeof select }>) {
  return {
    ...game,
    developer: developer?.user.name ?? null,
    posts: _count.posts,
  };
}

@Injectable()
export class CatalogService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    {
      q,
      genre,
      page,
      pageSize,
      developerId: filterDeveloperId,
    }: PublicCatalogQueryDto,
    developerId?: string,
  ) {
    const where: Prisma.GameWhereInput = {
      ...internal,
      developerId: developerId ?? filterDeveloperId,
      // No ILIKE do PostgreSQL o termo deve ser literal, inclusive % e _.
      name: q ? { contains: literal(q), mode: 'insensitive' } : undefined,
      genre: genre
        ? { equals: literal(genre), mode: 'insensitive' }
        : undefined,
    };
    const [items, totalItems] = await this.prisma.$transaction(
      [
        this.prisma.game.findMany({
          where,
          select,
          orderBy: [{ name: 'asc' }, { id: 'asc' }],
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        this.prisma.game.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return {
      items: items.map(present),
      pagination: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
      },
    };
  }

  async find(id: string) {
    const game = await this.prisma.game.findUnique({
      where: { id, ...internal },
      select,
    });
    if (!game) throw new NotFoundException();
    return present(game);
  }

  async create(
    developerId: string,
    { name, genre, description, linkUrl }: CreateGameDto,
  ) {
    try {
      return present(
        await this.prisma.game.create({
          data: { developerId, name, genre, description, linkUrl },
          select,
        }),
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      )
        throw new ConflictException();
      throw error;
    }
  }

  async update(
    id: string,
    developerId: string,
    { name, genre, description, linkUrl }: UpdateGameDto,
  ) {
    const data = { name, genre, description, linkUrl };
    if (Object.values(data).every((value) => value === undefined))
      throw new BadRequestException();
    try {
      return present(
        await this.prisma.game.update({
          where: { id, ...internal, developerId },
          data,
          select,
        }),
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      ) {
        await this.find(id);
        throw new ForbiddenException();
      }
      throw error;
    }
  }

  async remove(id: string, developerId: string): Promise<void> {
    try {
      await this.prisma.game.delete({
        where: { id, ...internal, developerId },
        select: { id: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2003') throw new ConflictException();
        if (error.code === 'P2025') {
          await this.find(id);
          throw new ForbiddenException();
        }
      }
      throw error;
    }
  }
}
