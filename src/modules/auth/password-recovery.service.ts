import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import {
  ForgotPasswordDto,
  ForgotPasswordResponseDto,
  ResetPasswordDto,
} from './password-recovery.dto';
import { PasswordService } from './password.service';
import {
  RECOVERY_MESSAGE_DELIVERY,
  type RecoveryMessageDelivery,
} from './recovery-message-delivery';
import { RecoveryRequestLimiter } from './recovery-request-limiter';

export const RECOVERY_TOKEN_TTL_MS = 15 * 60_000;
export const RECOVERY_RESPONSE: Readonly<ForgotPasswordResponseDto> =
  Object.freeze({
    message:
      'Se houver uma conta com esse e-mail, você receberá instruções de recuperação.',
  });

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

@Injectable()
export class PasswordRecoveryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    @Inject(RECOVERY_MESSAGE_DELIVERY)
    private readonly delivery: RecoveryMessageDelivery,
    private readonly limiter: RecoveryRequestLimiter,
  ) {}

  async forgotPassword(
    input: ForgotPasswordDto,
  ): Promise<ForgotPasswordResponseDto> {
    this.delivery.assertAvailable();
    const email = input.email.trim().toLowerCase();
    if (!this.limiter.allow(email)) return RECOVERY_RESPONSE;
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (!user) return RECOVERY_RESPONSE;

    const token = randomBytes(32).toString('base64url');
    const hash = tokenHash(token);
    const expiresAt = await this.prisma.$transaction(async (tx) => {
      // Requests and resets serialize on the same account, including token replacement.
      const rows = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM users WHERE id = ${user.id}::uuid FOR UPDATE
      `;
      if (!rows.length) return null;
      const createdAt = new Date();
      const expiresAt = new Date(createdAt.getTime() + RECOVERY_TOKEN_TTL_MS);
      const data = { tokenHash: hash, createdAt, expiresAt };
      await tx.passwordRecoveryToken.upsert({
        where: { userId: user.id },
        create: { userId: user.id, ...data },
        update: data,
      });
      return expiresAt;
    });
    if (!expiresAt) return RECOVERY_RESPONSE;

    try {
      await this.delivery.send({ email, token, expiresAt });
    } catch {
      // A provider failure must not disclose whether an account exists. Cleanup
      // only this request's hash; a newer concurrent token must survive.
      await this.prisma.passwordRecoveryToken
        .deleteMany({
          where: { userId: user.id, tokenHash: hash },
        })
        .catch(() => undefined);
    }
    return RECOVERY_RESPONSE;
  }

  async resetPassword(input: ResetPasswordDto): Promise<void> {
    const hash = tokenHash(input.token);
    const token = await this.prisma.passwordRecoveryToken.findUnique({
      where: { tokenHash: hash },
      select: { userId: true, expiresAt: true },
    });
    if (!token || token.expiresAt.getTime() <= Date.now())
      throw new BadRequestException();
    const passwordHash = await this.passwords.hash(input.newPassword);

    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM users WHERE id = ${token.userId}::uuid FOR UPDATE
      `;
      // Recheck after acquiring the lock and hashing: the token may have been
      // replaced, expired or consumed while this request was waiting.
      const consumed = await tx.passwordRecoveryToken.deleteMany({
        where: {
          userId: token.userId,
          tokenHash: hash,
          expiresAt: { gt: new Date() },
        },
      });
      if (consumed.count !== 1) throw new BadRequestException();
      await tx.user.update({
        where: { id: token.userId },
        data: { passwordHash, sessionVersion: { increment: 1 } },
      });
    });
  }
}
