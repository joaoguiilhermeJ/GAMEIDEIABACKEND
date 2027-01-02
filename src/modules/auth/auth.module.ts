import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { Environment } from '../../config/environment';
import { PrismaModule } from '../../database/prisma.module';
import { AuthController } from './auth.controller';
import { JwtAuthGuard } from './jwt-auth.guard';
import { ACCESS_TOKEN_TTL_SECONDS, LoginService } from './login.service';
import { RegisterService } from './register.service';
import { PasswordService } from './password.service';
import { PasswordRecoveryService } from './password-recovery.service';
import { RecoveryRequestLimiter } from './recovery-request-limiter';
import {
  RECOVERY_MESSAGE_DELIVERY,
  UnavailableRecoveryMessageDelivery,
} from './recovery-message-delivery';

@Module({
  imports: [
    PrismaModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Environment, true>) => ({
        secret: config.get('JWT_SECRET', { infer: true }),
        signOptions: {
          algorithm: 'HS256',
          expiresIn: ACCESS_TOKEN_TTL_SECONDS,
        },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    PasswordService,
    RegisterService,
    LoginService,
    JwtAuthGuard,
    PasswordRecoveryService,
    RecoveryRequestLimiter,
    {
      provide: RECOVERY_MESSAGE_DELIVERY,
      useClass: UnavailableRecoveryMessageDelivery,
    },
  ],
  exports: [JwtModule, PasswordService, JwtAuthGuard],
})
export class AuthModule {}
