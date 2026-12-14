import { UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomBytes, randomUUID } from 'node:crypto';
import testDatabaseUrl from '../scripts/test-database-url.cjs';
import { Environment } from '../src/config/environment';
import { PrismaService } from '../src/database/prisma.service';
import { LoginService } from '../src/modules/auth/login.service';
import { PasswordService } from '../src/modules/auth/password.service';
import { RegisterService } from '../src/modules/auth/register.service';

const prisma = new PrismaService(
  new ConfigService<Environment, true>({
    DATABASE_URL: testDatabaseUrl(process.env.TEST_DATABASE_URL),
  }),
);
afterAll(async () => prisma.$disconnect());

it('autentica o cadastro persistido com Argon2id e preserva os espaços da senha', async () => {
  const email = randomUUID() + '@example.org';
  const password = ' frase de teste com espaços ';
  const passwords = new PasswordService();
  const jwt = new JwtService({ secret: randomBytes(32) });
  const rollback = new Error('Fim do cenário de teste');
  await expect(
    prisma.$transaction(async (tx) => {
      const user = await new RegisterService(tx, passwords).register({
        name: 'Ana',
        email,
        password,
      });
      const login = new LoginService(tx, passwords, jwt);
      await login.onModuleInit();
      const { accessToken } = await login.login({
        email: ' ' + email.toUpperCase() + ' ',
        password,
      });
      expect(jwt.verify(accessToken).sub).toBe(user.id);
      await expect(
        login.login({ email, password: password.trim() }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      throw rollback;
    }),
  ).rejects.toBe(rollback);
  expect(await prisma.user.count({ where: { email } })).toBe(0);
});
