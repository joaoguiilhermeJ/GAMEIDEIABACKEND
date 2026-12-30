import { FollowsController } from '../follows/follows.controller';
import { FollowsService } from '../follows/follows.service';
import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { DevelopersController } from './developers.controller';
import { DevelopersService } from './developers.service';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [DevelopersController, FollowsController],
  providers: [DevelopersService, FollowsService],
})
export class DevelopersModule {}
