import { Module } from '@nestjs/common';
import { GamesController } from './games.controller';
import { GamesService } from './games.service';
import { RawgClient } from './rawg.client';

@Module({
  controllers: [GamesController],
  providers: [GamesService, RawgClient],
})
export class GamesModule {}
