import { ConflictException, Inject, Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { Prisma } from '../../generated/prisma/client';
import { PasswordService } from './password.service';
import { RegisterDto, RegisteredUserDto } from './register.dto';

@Injectable()
export class RegisterService {
  constructor(
    @Inject(PrismaService) private readonly prisma: Pick<PrismaService, 'user'>,
    private readonly passwords: PasswordService,
  ) {}

  async register(input: RegisterDto): Promise<RegisteredUserDto> {
    const passwordHash = await this.passwords.hash(input.password);
    try {
      const user = await this.prisma.user.create({
        data: {
          name: input.name.trim(),
          email: input.email.trim().toLowerCase(),
          passwordHash,
          role: 'PLAYER',
        },
        select: { id: true, name: true, email: true, role: true },
      });
      return {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      };
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException();
      }
      throw error;
    }
  }
}
