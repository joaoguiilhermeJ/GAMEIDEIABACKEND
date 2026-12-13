import { PasswordService } from '../src/modules/auth/password.service';
import { RegisterService } from '../src/modules/auth/register.service';
import { PrismaService } from '../src/database/prisma.service';

const input = {
  name: ' Ana ',
  email: ' ANA@example.org ',
  password: ' frase de teste com espaços ',
};

it('normaliza a identidade e envia ao Prisma somente campos permitidos', async () => {
  const passwords = new PasswordService();
  const hash = jest
    .spyOn(passwords, 'hash')
    .mockResolvedValue('resultado sintético');
  const created = {
    id: 'id',
    name: 'Ana',
    email: 'ana@example.org',
    role: 'PLAYER',
  };
  const create = jest
    .fn()
    .mockResolvedValue({ ...created, passwordHash: 'privado' });
  const service = new RegisterService(
    { user: { create } } as unknown as PrismaService,
    passwords,
  );

  await expect(
    service.register({ ...input, ...{ role: 'DEVELOPER' } }),
  ).resolves.toEqual(created);
  expect(hash).toHaveBeenCalledWith(input.password);
  expect(create).toHaveBeenCalledWith({
    data: {
      name: 'Ana',
      email: 'ana@example.org',
      passwordHash: 'resultado sintético',
      role: 'PLAYER',
    },
    select: { id: true, name: true, email: true, role: true },
  });
});
