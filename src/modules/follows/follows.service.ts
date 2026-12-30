import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { FollowPageDto } from './follows.dto';

const identity = { id: true, name: true, avatarUrl: true } as const;
function pageInfo({ page, pageSize }: FollowPageDto, totalItems: number) {
  return {
    page,
    pageSize,
    totalItems,
    totalPages: Math.ceil(totalItems / pageSize),
  };
}

@Injectable()
export class FollowsService {
  constructor(private readonly prisma: PrismaService) {}
  async change(followerId: string, developerId: string, following: boolean) {
    if (followerId.toLowerCase() === developerId.toLowerCase())
      throw new BadRequestException();
    const pair = { followerId, developerId };
    try {
      const [, profile] = await this.prisma.$transaction([
        following
          ? this.prisma.developerFollow.createMany({
              data: pair,
              skipDuplicates: true,
            })
          : this.prisma.developerFollow.deleteMany({ where: pair }),
        this.prisma.developerProfile.findUniqueOrThrow({
          where: { userId: developerId },
          select: { _count: { select: { followers: true } } },
        }),
      ]);
      return { following, followers: profile._count.followers };
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        ['P2003', 'P2025'].includes(e.code)
      )
        throw new NotFoundException();
      throw e;
    }
  }

  async followers(developerId: string, query: FollowPageDto) {
    const [profile, rows] = await this.prisma.$transaction(
      [
        this.prisma.developerProfile.findUnique({
          where: { userId: developerId },
          select: { _count: { select: { followers: true } } },
        }),
        this.prisma.developerFollow.findMany({
          where: { developerId },
          select: {
            createdAt: true,
            follower: { select: { ...identity, role: true } },
          },
          orderBy: [{ createdAt: 'desc' }, { followerId: 'desc' }],
          take: query.pageSize,
          skip: (query.page - 1) * query.pageSize,
        }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    if (!profile) throw new NotFoundException();
    return {
      items: rows.map(({ createdAt, follower }) => ({
        ...follower,
        since: createdAt,
      })),
      pagination: pageInfo(query, profile._count.followers),
    };
  }
  async following(followerId: string, query: FollowPageDto) {
    const [total, rows] = await this.prisma.$transaction(
      [
        this.prisma.developerFollow.count({ where: { followerId } }),
        this.prisma.developerFollow.findMany({
          where: { followerId },
          select: {
            createdAt: true,
            developer: {
              select: {
                user: { select: identity },
                avatarUrl: true,
                _count: { select: { followers: true } },
              },
            },
          },
          orderBy: [{ createdAt: 'desc' }, { developerId: 'desc' }],
          take: query.pageSize,
          skip: (query.page - 1) * query.pageSize,
        }),
      ],
      { isolationLevel: 'RepeatableRead' },
    );
    return {
      items: rows.map(({ createdAt, developer }) => ({
        ...developer.user,
        studioLogoUrl: developer.avatarUrl,
        followers: developer._count.followers,
        since: createdAt,
      })),
      pagination: pageInfo(query, total),
    };
  }
}
