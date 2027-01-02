import {
  Inject,
  Injectable,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import { LoginDto, LoginResponseDto } from './login.dto';
import { PasswordService } from './password.service';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

@Injectable()
export class LoginService implements OnModuleInit {
  private dummyHash!: string;

  constructor(
    @Inject(PrismaService) private readonly prisma: Pick<PrismaService, 'user'>,
    private readonly passwords: PasswordService,
    private readonly jwt: JwtService,
  ) {}

  async onModuleInit(): Promise<void> {
    // Keep the same Argon2id verification cost for unknown accounts.
    this.dummyHash = await this.passwords.hash(randomBytes(32).toString('hex'));
  }

  async login(input: LoginDto): Promise<LoginResponseDto> {
    const user = await this.prisma.user.findUnique({
      where: { email: input.email.trim().toLowerCase() },
      select: { id: true, passwordHash: true, sessionVersion: true },
    });
    const valid = await this.passwords.verify(
      user?.passwordHash ?? this.dummyHash,
      input.password,
    );
    if (!user || !valid) throw new UnauthorizedException();

    return {
      accessToken: await this.jwt.signAsync({
        sub: user.id,
        sv: user.sessionVersion,
      }),
      tokenType: 'Bearer',
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    };
  }
}
