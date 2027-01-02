import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { isUUID } from 'class-validator';
import type { IncomingMessage } from 'node:http';
import { PrismaService } from '../../database/prisma.service';
import type { User } from '../../generated/prisma/client';
import { ACCESS_TOKEN_TTL_SECONDS } from './login.service';

export type AuthenticatedRequest = IncomingMessage & {
  user: Pick<User, 'id' | 'name' | 'email' | 'role'>;
};

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    @Inject(PrismaService) private readonly prisma: Pick<PrismaService, 'user'>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    // headersDistinct preserva cabeçalhos Authorization repetidos.
    const headers = request.headersDistinct.authorization;
    if (headers?.length !== 1) throw new UnauthorizedException();
    const token = /^Bearer (\S+)$/i.exec(headers[0])?.[1];
    if (!token) throw new UnauthorizedException();

    const { sub, sessionVersion } = await this.verifySubject(token);
    const user = await this.prisma.user.findUnique({
      where: { id: sub },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        sessionVersion: true,
      },
    });
    if (!user || user.sessionVersion !== sessionVersion)
      throw new UnauthorizedException();

    const { id, name, email, role } = user;
    request.user = { id, name, email, role };
    return true;
  }

  private async verifySubject(
    token: string,
  ): Promise<{ sub: string; sessionVersion: number }> {
    let claims: Record<string, unknown>;
    try {
      claims = await this.jwt.verifyAsync<Record<string, unknown>>(token);
    } catch {
      throw new UnauthorizedException();
    }
    const { sub, iat, exp, sv } = claims;
    const hasVersion = Object.hasOwn(claims, 'sv');
    if (
      Object.keys(claims).length !== (hasVersion ? 4 : 3) ||
      (hasVersion &&
        (typeof sv !== 'number' || !Number.isSafeInteger(sv) || sv < 0)) ||
      typeof sub !== 'string' ||
      !isUUID(sub, '4') ||
      typeof iat !== 'number' ||
      !Number.isSafeInteger(iat) ||
      iat > Math.floor(Date.now() / 1000) ||
      exp !== iat + ACCESS_TOKEN_TTL_SECONDS
    ) {
      throw new UnauthorizedException();
    }
    // Legacy JWTs remain valid only until the first password reset (version 0).
    return { sub, sessionVersion: hasVersion ? (sv as number) : 0 };
  }
}
