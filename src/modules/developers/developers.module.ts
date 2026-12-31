import { FollowsController } from '../follows/follows.controller';
import { FollowsService } from '../follows/follows.service';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { DevelopersController } from './developers.controller';
import { DevelopersService } from './developers.service';
import { PublicDevelopersController } from './public-developers.controller';
import { PublicDevelopersService } from './public-developers.service';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [
    DevelopersController,
    FollowsController,
    PublicDevelopersController,
  ],
  providers: [DevelopersService, FollowsService, PublicDevelopersService],
})
export class DevelopersModule {}
