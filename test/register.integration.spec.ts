import { ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import testDatabaseUrl from '../scripts/test-database-url.cjs';
import { Environment } from '../src/config/environment';
import { PrismaService } from '../src/database/prisma.service';
import { PasswordService } from '../src/modules/auth/password.service';
import { RegisterService } from '../src/modules/auth/register.service';

const prisma = new PrismaService(
  new ConfigService<Environment, true>({
    DATABASE_URL: testDatabaseUrl(process.env.TEST_DATABASE_URL),
  }),
);
afterAll(async () => prisma.$disconnect());

it('persiste apenas Argon2id, cria PLAYER e detecta duplicidade no PostgreSQL', async () => {
  const email = randomUUID() + '@example.org';
  const password = ' frase de teste com espaços ';
  const passwords = new PasswordService();
  const rollback = new Error('Fim do cenário de teste');
  await expect(
    prisma.$transaction(async (tx) => {
      const service = new RegisterService(tx, passwords);
      const user = await service.register({
        name: ' Ana ',
        email: ' ' + email.toUpperCase() + ' ',
        password,
      });
      expect(Object.keys(user).sort()).toEqual(['email', 'id', 'name', 'role']);
      const row = await tx.user.findUniqueOrThrow({ where: { email } });
      expect(row.id).toBe(user.id);
      expect(row.role).toBe('PLAYER');
      expect(row.passwordHash.startsWith('$argon2id$')).toBe(true);
      expect(await passwords.verify(row.passwordHash, password)).toBe(true);
      await expect(
        service.register({ name: 'Ana', email, password }),
      ).rejects.toBeInstanceOf(ConflictException);
      throw rollback;
    }),
  ).rejects.toBe(rollback);
});
