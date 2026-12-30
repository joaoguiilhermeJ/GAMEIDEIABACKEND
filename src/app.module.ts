import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { validateEnvironment } from './config/environment';
import { PrismaModule } from './database/prisma.module';
import { DevelopersModule } from './modules/developers/developers.module';
import { PostsModule } from './modules/posts/posts.module';
import { InteractionsModule } from './modules/interactions/interactions.module';
import { GamesModule } from './modules/games/games.module';
import { HealthModule } from './modules/health/health.module';
import { AvatarsModule } from './modules/avatars/avatars.module';
import { AuthModule } from './modules/auth/auth.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    PrismaModule,
    AuthModule,
    AvatarsModule,
    DevelopersModule,
    HealthModule,
    GamesModule,
    PostsModule,
    InteractionsModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
