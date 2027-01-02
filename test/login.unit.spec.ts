import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../src/database/prisma.service';
import { LoginService } from '../src/modules/auth/login.service';
import { PasswordService } from '../src/modules/auth/password.service';

const input = { email: ' ANA@example.org ', password: ' senha com espaços ' };
const account = {
  id: 'user-id',
  passwordHash: 'valor armazenado',
  sessionVersion: 0,
};

async function setup() {
  const findUnique = jest.fn();
  const passwords = new PasswordService();
  const hash = jest
    .spyOn(passwords, 'hash')
    .mockResolvedValue('valor fictício');
  const verify = jest.spyOn(passwords, 'verify').mockResolvedValue(false);
  const jwt = new JwtService();
  const sign = jest
    .spyOn(jwt, 'signAsync')
    .mockResolvedValue('token sintético');
  const service = new LoginService(
    { user: { findUnique } } as unknown as PrismaService,
    passwords,
    jwt,
  );
  await service.onModuleInit();
  return { service, findUnique, hash, verify, sign };
}

it('consulta id, hash e versão e assina a sessão obtida do banco', async () => {
  const { service, findUnique, verify, sign } = await setup();
  findUnique.mockResolvedValueOnce(account);
  verify.mockResolvedValueOnce(true);
  await expect(
    service.login({ ...input, ...{ role: 'DEVELOPER', sub: 'outro' } }),
  ).resolves.toEqual({
    accessToken: 'token sintético',
    tokenType: 'Bearer',
    expiresIn: 900,
  });
  expect(findUnique).toHaveBeenCalledWith({
    where: { email: 'ana@example.org' },
    select: { id: true, passwordHash: true, sessionVersion: true },
  });
  expect(verify).toHaveBeenCalledWith(account.passwordHash, input.password);
  expect(sign).toHaveBeenCalledWith({
    sub: account.id,
    sv: account.sessionVersion,
  });
});

it('faz uma verificação por tentativa e recusa conta ausente mesmo quando o hash fictício confere', async () => {
  const { service, findUnique, hash, verify, sign } = await setup();
  findUnique.mockResolvedValueOnce(account).mockResolvedValue(null);
  verify.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
  for (let attempt = 0; attempt < 3; attempt++) {
    await expect(service.login(input)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  }
  expect(hash).toHaveBeenCalledTimes(1);
  expect(verify.mock.calls).toEqual([
    [account.passwordHash, input.password],
    ['valor fictício', input.password],
    ['valor fictício', input.password],
  ]);
  expect(sign).not.toHaveBeenCalled();
});

it('interrompe o login sem assinar um token quando a consulta falha', async () => {
  const { service, findUnique, verify, sign } = await setup();
  const error = new Error('falha de consulta');
  findUnique.mockRejectedValueOnce(error);
  await expect(service.login(input)).rejects.toBe(error);
  expect(verify).not.toHaveBeenCalled();
  expect(sign).not.toHaveBeenCalled();
});

it('assina a versão lida junto ao hash mesmo quando a senha muda durante a verificação', async () => {
  const { service, findUnique, verify, sign } = await setup();
  findUnique.mockResolvedValueOnce({ ...account, sessionVersion: 3 });
  verify.mockImplementationOnce(async () => {
    findUnique.mockResolvedValue({ ...account, sessionVersion: 4 });
    return true;
  });
  await service.login(input);
  expect(findUnique).toHaveBeenCalledTimes(1);
  expect(sign).toHaveBeenCalledWith({ sub: account.id, sv: 3 });
});
