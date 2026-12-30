import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import { CommentsQueryDto } from './interactions.dto';
import {
  CommentPageDto,
  CommentResponseDto,
  LikeStateDto,
} from './interactions-response.dto';

function ownLikes(userId?: string) {
  return {
    where: userId ? { userId } : { userId: { in: [] } },
    select: { userId: true },
  } as const;
}
function commentSelect(userId?: string) {
  return {
    id: true,
    content: true,
    postId: true,
    createdAt: true,
    author: { select: { id: true, name: true, avatarUrl: true } },
    _count: { select: { likes: true } },
    likes: ownLikes(userId),
  } as const satisfies Prisma.CommentSelect;
}
function present({
  _count,
  likes,
  ...comment
}: Prisma.CommentGetPayload<{
  select: ReturnType<typeof commentSelect>;
}>): CommentResponseDto {
  return { ...comment, likes: _count.likes, liked: likes.length > 0 };
}
function mapMissing(error: unknown): never {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    ['P2003', 'P2025'].includes(error.code)
  )
    throw new NotFoundException();
  throw error;
}
type Target = 'post' | 'comment';

@Injectable()
export class InteractionsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    postId: string,
    { page, pageSize, sort }: CommentsQueryDto,
    userId?: string,
  ): Promise<CommentPageDto> {
    const orderBy: Prisma.CommentOrderByWithRelationInput[] = [
      { createdAt: 'desc' },
      { id: 'desc' },
    ];
    if (sort === 'popular') orderBy.unshift({ likes: { _count: 'desc' } });
    const [post, comments, count] = await this.prisma.$transaction(
      [
        this.prisma.post.findUnique({
          where: { id: postId },
          select: { id: true },
        }),
        this.prisma.comment.findMany({
          where: { postId },
          select: commentSelect(userId),
          orderBy,
          take: pageSize,
          skip: (page - 1) * pageSize,
        }),
        this.prisma.comment.count({ where: { postId } }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    if (!post) throw new NotFoundException();
    return {
      items: comments.map(present),
      pagination: {
        page,
        pageSize,
        totalItems: count,
        totalPages: Math.ceil(count / pageSize),
      },
    };
  }

  async comment(
    postId: string,
    authorId: string,
    content: string,
  ): Promise<CommentResponseDto> {
    try {
      return present(
        await this.prisma.comment.create({
          data: { postId, authorId, content },
          select: commentSelect(authorId),
        }),
      );
    } catch (error) {
      mapMissing(error);
    }
  }

  postState(id: string, userId?: string): Promise<LikeStateDto> {
    return this.readState('post', id, userId);
  }
  commentState(id: string, userId?: string): Promise<LikeStateDto> {
    return this.readState('comment', id, userId);
  }
  postLike(id: string, userId: string, liked: boolean): Promise<LikeStateDto> {
    return this.changeLike('post', id, userId, liked);
  }
  commentLike(
    id: string,
    userId: string,
    liked: boolean,
  ): Promise<LikeStateDto> {
    return this.changeLike('comment', id, userId, liked);
  }

  private async state(
    tx: Prisma.TransactionClient,
    target: Target,
    id: string,
    userId?: string,
  ): Promise<LikeStateDto> {
    const select = {
      _count: { select: { likes: true } },
      likes: ownLikes(userId),
    } as const;
    const row =
      target === 'post'
        ? await tx.post.findUniqueOrThrow({ where: { id }, select })
        : await tx.comment.findUniqueOrThrow({ where: { id }, select });
    return { likes: row._count.likes, liked: row.likes.length > 0 };
  }

  private async readState(
    target: Target,
    id: string,
    userId?: string,
  ): Promise<LikeStateDto> {
    try {
      return await this.prisma.$transaction(
        (tx) => this.state(tx, target, id, userId),
        { isolationLevel: 'RepeatableRead' },
      );
    } catch (error) {
      mapMissing(error);
    }
  }

  private async changeLike(
    target: Target,
    id: string,
    userId: string,
    liked: boolean,
  ): Promise<LikeStateDto> {
    try {
      return await this.prisma.$transaction(
        async (tx) => {
          // Todos os escritores de curtidas do alvo adquirem o mesmo lock antes da mutação.
          const rows =
            target === 'post'
              ? await tx.$queryRaw<
                  { id: string }[]
                >`SELECT id FROM posts WHERE id = ${id}::uuid FOR UPDATE`
              : await tx.$queryRaw<
                  { id: string }[]
                >`SELECT id FROM comments WHERE id = ${id}::uuid FOR UPDATE`;
          if (!rows.length) throw new NotFoundException();
          if (target === 'post') {
            const pair = { postId: id, userId };
            if (liked)
              await tx.postLike.createMany({
                data: pair,
                skipDuplicates: true,
              });
            else await tx.postLike.deleteMany({ where: pair });
          } else {
            const pair = { commentId: id, userId };
            if (liked)
              await tx.commentLike.createMany({
                data: pair,
                skipDuplicates: true,
              });
            else await tx.commentLike.deleteMany({ where: pair });
          }
          return this.state(tx, target, id, userId);
        },
        { isolationLevel: 'ReadCommitted' },
      );
    } catch (error) {
      mapMissing(error);
    }
  }
}
