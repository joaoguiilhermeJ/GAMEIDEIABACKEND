import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import { ProfileInputDto, ProfileResponseDto } from './profile.dto';

const select = { bio: true, websiteUrl: true, avatarUrl: true } as const;

@Injectable()
export class DevelopersService {
  constructor(private readonly prisma: PrismaService) {}

  async create(
    userId: string,
    { bio, websiteUrl }: ProfileInputDto,
  ): Promise<ProfileResponseDto> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        await tx.user.update({
          where: { id: userId },
          data: { role: 'DEVELOPER' },
          select: { id: true },
        });
        // A PK compartilhada arbitra também as criações simultâneas.
        return tx.developerProfile.create({
          data: { userId, bio, websiteUrl },
          select,
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2002') throw new ConflictException();
        if (error.code === 'P2025') throw new UnauthorizedException();
      }
      throw error;
    }
  }

  async find(userId: string): Promise<ProfileResponseDto> {
    const profile = await this.prisma.developerProfile.findUnique({
      where: { userId },
      select,
    });
    if (!profile) throw new NotFoundException();
    return profile;
  }

  async update(
    userId: string,
    { bio, websiteUrl }: ProfileInputDto,
  ): Promise<ProfileResponseDto> {
    if (bio === undefined && websiteUrl === undefined)
      throw new BadRequestException();
    try {
      return await this.prisma.developerProfile.update({
        where: { userId },
        data: { bio, websiteUrl },
        select,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2025'
      )
        throw new NotFoundException();
      throw error;
    }
  }
}
