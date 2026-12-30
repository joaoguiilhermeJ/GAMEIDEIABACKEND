import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import type { IncomingMessage } from 'node:http';
import {
  JwtAuthGuard,
  type AuthenticatedRequest,
} from '../auth/jwt-auth.guard';

export type ViewerRequest = IncomingMessage & {
  user?: AuthenticatedRequest['user'];
};

@Injectable()
export class OptionalJwtGuard implements CanActivate {
  constructor(private readonly jwt: JwtAuthGuard) {}

  canActivate(context: ExecutionContext): boolean | Promise<boolean> {
    const request = context.switchToHttp().getRequest<ViewerRequest>();
    if (request.headersDistinct.authorization === undefined) return true;
    return this.jwt.canActivate(context);
  }
}
