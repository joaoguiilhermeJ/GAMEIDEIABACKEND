import { Module } from '@nestjs/common';
import { PrismaModule } from '../../database/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { InteractionsController } from './interactions.controller';
import { InteractionsService } from './interactions.service';
import { OptionalJwtGuard } from './optional-jwt.guard';
@Module({
  imports: [AuthModule, PrismaModule],
  controllers: [InteractionsController],
  providers: [InteractionsService, OptionalJwtGuard],
})
export class InteractionsModule {}
