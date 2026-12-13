import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { Environment } from '../../config/environment';
import { PrismaModule } from '../../database/prisma.module';
import { AuthController } from './auth.controller';
import { RegisterService } from './register.service';
import { PasswordService } from './password.service';

@Module({
  imports: [
    PrismaModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Environment, true>) => ({
        secret: config.get('JWT_SECRET', { infer: true }),
        signOptions: { algorithm: 'HS256', expiresIn: '15m' },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [PasswordService, RegisterService],
  exports: [JwtModule, PasswordService],
})
export class AuthModule {}
