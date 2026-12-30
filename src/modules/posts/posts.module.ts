import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { GamesModule } from '../games/games.module';
import { PostsController } from './posts.controller';
import { PostsService } from './posts.service';
@Module({
  imports: [AuthModule, PrismaModule, GamesModule],
  controllers: [PostsController],
  providers: [PostsService],
})
export class PostsModule {}
