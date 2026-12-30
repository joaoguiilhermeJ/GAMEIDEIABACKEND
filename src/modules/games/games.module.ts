import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { CatalogController } from './catalog.controller';
import { CatalogService } from './catalog.service';
import { RawgResolver } from './rawg.resolver';
import { GamesController } from './games.controller';
import { GamesService } from './games.service';
import { RawgClient } from './rawg.client';

@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [GamesController, CatalogController],
  providers: [GamesService, RawgClient, CatalogService, RawgResolver],
  exports: [RawgResolver],
})
export class GamesModule {}
