import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, PostCategory } from '../../generated/prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { RawgResolver } from '../games/rawg.resolver';
import { CreatePostDto, FeedQueryDto, UpdatePostDto } from './posts.dto';
import { PostPageDto, PostResponseDto } from './posts-response.dto';

const select = {
  id: true,
  title: true,
  content: true,
  category: true,
  genre: true,
  createdAt: true,
  gameId: true,
  author: { select: { id: true, name: true, avatarUrl: true } },
  game: {
    select: {
      id: true,
      name: true,
      genre: true,
      imageUrl: true,
      developerId: true,
      externalSource: true,
      externalId: true,
    },
  },
  _count: { select: { likes: true, comments: true } },
} as const;
function present({
  game,
  _count,
  ...post
}: Prisma.PostGetPayload<{ select: typeof select }>): PostResponseDto {
  return {
    ...post,
    genre: game?.genre ?? post.genre,
    game: game && {
      ...game,
      attributionUrl:
        game.externalSource === 'RAWG' ? 'https://rawg.io/' : null,
    },
    likes: _count.likes,
    commentsCount: _count.comments,
  };
}
function dbCode(error: unknown, code: string) {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError && error.code === code
  );
}

@Injectable()
export class PostsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rawg: RawgResolver,
  ) {}
  async list(
    { page, pageSize, category, gameId, genre, sort }: FeedQueryDto,
    authorId?: string,
  ): Promise<PostPageDto> {
    const term = genre
      ? {
          equals: genre.replace(/[\\%_]/g, '\\$&'),
          mode: 'insensitive' as const,
        }
      : undefined;
    const where: Prisma.PostWhereInput = {
      authorId,
      category,
      gameId,
      ...(term && { OR: [{ genre: term }, { game: { genre: term } }] }),
    };
    const orderBy: Prisma.PostOrderByWithRelationInput[] = [
      { createdAt: 'desc' },
      { id: 'desc' },
    ];
    if (sort === 'popular') orderBy.unshift({ likes: { _count: 'desc' } });
    const [rows, totalItems] = await this.prisma.$transaction(
      [
        this.prisma.post.findMany({
          where,
          select,
          orderBy,
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        this.prisma.post.count({ where }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return {
      items: rows.map(present),
      pagination: {
        page,
        pageSize,
        totalItems,
        totalPages: Math.ceil(totalItems / pageSize),
      },
    };
  }
  async find(id: string): Promise<PostResponseDto> {
    const row = await this.prisma.post.findUnique({ where: { id }, select });
    if (!row) throw new NotFoundException();
    return present(row);
  }
  private async association(
    input: UpdatePostDto,
    previous?: {
      gameId: string | null;
      genre: string | null;
      category: PostCategory;
    },
  ) {
    if (input.externalGame && input.gameId !== undefined)
      throw new BadRequestException();
    const category = input.category ?? previous?.category;
    if (!category) throw new BadRequestException();
    let gameId =
      input.gameId === undefined ? (previous?.gameId ?? null) : input.gameId;
    let genre =
      input.genre === undefined ? (previous?.genre ?? null) : input.genre;
    if (input.externalGame || gameId) {
      if (input.genre != null) throw new BadRequestException();
      genre = null;
      if (input.externalGame)
        gameId = (await this.rawg.resolve(input.externalGame.externalId)).id;
      else if (
        input.gameId &&
        !(await this.prisma.game.findUnique({
          where: { id: input.gameId, externalSource: null, externalId: null },
          select: { id: true },
        }))
      )
        throw new NotFoundException();
    } else if (category !== 'IDEA' || !genre) throw new BadRequestException();
    return { gameId, genre, category };
  }
  async create(
    authorId: string,
    input: CreatePostDto,
  ): Promise<PostResponseDto> {
    const association = await this.association(input);
    try {
      return present(
        await this.prisma.post.create({
          data: {
            authorId,
            title: input.title,
            content: input.content,
            ...association,
          },
          select,
        }),
      );
    } catch (e) {
      if (dbCode(e, 'P2003')) throw new ConflictException();
      throw e;
    }
  }
  private async owned(id: string, authorId: string) {
    const row = await this.prisma.post.findUnique({
      where: { id },
      select: { authorId: true, category: true, gameId: true, genre: true },
    });
    if (!row) throw new NotFoundException();
    if (row.authorId !== authorId) throw new ForbiddenException();
    return row;
  }
  async update(
    id: string,
    authorId: string,
    input: UpdatePostDto,
  ): Promise<PostResponseDto> {
    if (!Object.values(input).some((v) => v !== undefined))
      throw new BadRequestException();
    const previous = await this.owned(id, authorId);
    const association = await this.association(input, previous);
    try {
      return present(
        await this.prisma.post.update({
          where: { id, ...previous },
          data: { title: input.title, content: input.content, ...association },
          select,
        }),
      );
    } catch (e) {
      if (dbCode(e, 'P2025') || dbCode(e, 'P2003'))
        throw new ConflictException();
      throw e;
    }
  }
  async remove(id: string, authorId: string): Promise<void> {
    const deleted = await this.prisma.post.deleteMany({
      where: { id, authorId },
    });
    if (!deleted.count) {
      await this.owned(id, authorId);
      throw new ConflictException();
    }
  }
}
