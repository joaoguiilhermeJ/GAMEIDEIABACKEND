import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import { PublicDevelopersQueryDto } from './public-developers.dto';

const select = {
  bio: true,
  websiteUrl: true,
  avatarUrl: true,
  user: { select: { id: true, name: true, avatarUrl: true, createdAt: true } },
  _count: { select: { followers: true, games: true } },
} as const;

function present(
  profile: Prisma.DeveloperProfileGetPayload<{ select: typeof select }>,
) {
  return {
    ...profile.user,
    studioLogoUrl: profile.avatarUrl,
    bio: profile.bio,
    websiteUrl: profile.websiteUrl,
    followers: profile._count.followers,
    games: profile._count.games,
  };
}

@Injectable()
export class PublicDevelopersService {
  constructor(private readonly prisma: PrismaService) {}

  async list({ q, page, pageSize, sort }: PublicDevelopersQueryDto) {
    const where: Prisma.DeveloperProfileWhereInput = q
      ? {
          user: {
            name: {
              contains: q.replace(/[\\%_]/g, '\\$&'),
              mode: 'insensitive',
            },
          },
        }
      : {};
    const orderBy: Prisma.DeveloperProfileOrderByWithRelationInput[] = [
      ...(sort === 'popular'
        ? [{ followers: { _count: 'desc' as const } }]
        : []),
      { user: { createdAt: 'desc' } },
      { userId: 'desc' },
    ];
    const [rows, totalItems] = await this.prisma.$transaction(
      [
        this.prisma.developerProfile.findMany({
          where,
          select,
          orderBy,
          skip: (page - 1) * pageSize,
          take: pageSize,
        }),
        this.prisma.developerProfile.count({ where }),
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

  async find(id: string) {
    const profile = await this.prisma.developerProfile.findUnique({
      where: { userId: id },
      select,
    });
    if (!profile) throw new NotFoundException();
    return present(profile);
  }
}
