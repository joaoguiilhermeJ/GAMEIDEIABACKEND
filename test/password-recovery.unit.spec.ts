import {
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { PrismaService } from '../src/database/prisma.service';
import {
  PasswordRecoveryService,
  RECOVERY_RESPONSE,
  RECOVERY_TOKEN_TTL_MS,
} from '../src/modules/auth/password-recovery.service';
import { PasswordService } from '../src/modules/auth/password.service';
import { RecoveryRequestLimiter } from '../src/modules/auth/recovery-request-limiter';
import { UnavailableRecoveryMessageDelivery } from '../src/modules/auth/recovery-message-delivery';
import { FakeRecoveryDelivery } from './recovery-delivery.fake';

const userId = randomUUID();
const email = 'ana@example.org';
const input = {
  token: randomBytes(32).toString('base64url'),
  newPassword: ' nova senha com espaços ',
};
const digest = (token: string) =>
  createHash('sha256').update(token).digest('hex');

function setup() {
  const user = {
    findUnique: jest.fn().mockResolvedValue({ id: userId }),
    update: jest.fn(),
  };
  const tokens = {
    upsert: jest.fn(),
    deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
    findUnique: jest.fn().mockResolvedValue({
      userId,
      expiresAt: new Date(Date.now() + RECOVERY_TOKEN_TTL_MS),
    }),
  };
  const lock = jest.fn().mockResolvedValue([{ id: userId }]);
  const transaction = jest.fn(async (run) =>
    run({ $queryRaw: lock, user, passwordRecoveryToken: tokens }),
  );
  const prisma = {
    user,
    passwordRecoveryToken: tokens,
    $transaction: transaction,
  } as unknown as PrismaService;
  const passwords = new PasswordService();
  const hash = jest
    .spyOn(passwords, 'hash')
    .mockResolvedValue('hash Argon2id sintético');
  const delivery = new FakeRecoveryDelivery();
  const service = new PasswordRecoveryService(
    prisma,
    passwords,
    delivery,
    new RecoveryRequestLimiter(),
  );
  return { service, delivery, user, tokens, lock, transaction, hash };
}

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('normaliza e-mail, gera 256 bits, persiste só hash por 15 minutos e responde genericamente', async () => {
  const { service, delivery, user, tokens, lock } = setup();
  await expect(
    service.forgotPassword({ email: ' ANA@EXAMPLE.ORG ' }),
  ).resolves.toEqual(RECOVERY_RESPONSE);
  expect(user.findUnique).toHaveBeenCalledWith({
    where: { email },
    select: { id: true },
  });
  expect(lock).toHaveBeenCalledTimes(1);
  const message = delivery.messages[0];
  expect(Buffer.from(message.token, 'base64url')).toHaveLength(32);
  expect(message.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  const stored = tokens.upsert.mock.calls[0][0];
  expect(stored.where).toEqual({ userId });
  expect(stored.create.tokenHash).toBe(digest(message.token));
  expect(stored.update).toEqual({
    tokenHash: digest(message.token),
    createdAt: stored.create.createdAt,
    expiresAt: message.expiresAt,
  });
  expect(message.expiresAt.getTime() - stored.create.createdAt.getTime()).toBe(
    RECOVERY_TOKEN_TTL_MS,
  );
  expect(JSON.stringify(stored)).not.toContain(message.token);
});

it('e-mail inexistente tem a mesma resposta, sem criar token ou enviar mensagem', async () => {
  const { service, user, tokens, delivery, transaction } = setup();
  user.findUnique.mockResolvedValue(null);
  await expect(service.forgotPassword({ email })).resolves.toEqual(
    RECOVERY_RESPONSE,
  );
  expect(tokens.upsert).not.toHaveBeenCalled();
  expect(transaction).not.toHaveBeenCalled();
  expect(delivery.send).not.toHaveBeenCalled();
});

it('indisponibilidade é verificada antes de consultar contas ou consumir a cota', async () => {
  const { service, user, delivery } = setup();
  delivery.available = false;
  for (const address of [email, 'ausente@example.org']) {
    await expect(
      service.forgotPassword({ email: address }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  }
  expect(user.findUnique).not.toHaveBeenCalled();
  expect(delivery.send).not.toHaveBeenCalled();
  const unavailable = new UnavailableRecoveryMessageDelivery();
  expect(() => unavailable.assertAvailable()).toThrow(
    ServiceUnavailableException,
  );
  await expect(unavailable.send()).rejects.toBeInstanceOf(
    ServiceUnavailableException,
  );
});

it('nova solicitação substitui o hash anterior e usa tokens distintos', async () => {
  const { service, tokens, delivery } = setup();
  await service.forgotPassword({ email });
  await service.forgotPassword({ email });
  expect(tokens.upsert).toHaveBeenCalledTimes(2);
  expect(delivery.messages[0].token).not.toBe(delivery.messages[1].token);
  expect(tokens.upsert.mock.calls[0][0].where).toEqual(
    tokens.upsert.mock.calls[1][0].where,
  );
});

it('suprime tentativas por e-mail, independentemente da existência da conta', async () => {
  for (const exists of [true, false]) {
    const { service, user, delivery } = setup();
    if (!exists) user.findUnique.mockResolvedValue(null);
    for (let attempt = 0; attempt < 4; attempt++) {
      await expect(service.forgotPassword({ email })).resolves.toEqual(
        RECOVERY_RESPONSE,
      );
    }
    expect(user.findUnique).toHaveBeenCalledTimes(3);
    expect(delivery.send).toHaveBeenCalledTimes(exists ? 3 : 0);
  }
});

it('falha de entrega não revela a conta e limpa somente o hash daquela solicitação', async () => {
  const { service, delivery, tokens } = setup();
  delivery.send.mockRejectedValueOnce(new Error('dados privados do provedor'));
  await expect(service.forgotPassword({ email })).resolves.toEqual(
    RECOVERY_RESPONSE,
  );
  expect(tokens.deleteMany).toHaveBeenCalledWith({
    where: {
      userId,
      tokenHash: tokens.upsert.mock.calls[0][0].create.tokenHash,
    },
  });
});

it('remoção da conta durante a solicitação não gera token nem falha distinta', async () => {
  const { service, lock, tokens, delivery } = setup();
  lock.mockResolvedValueOnce([]);
  await expect(service.forgotPassword({ email })).resolves.toEqual(
    RECOVERY_RESPONSE,
  );
  expect(tokens.upsert).not.toHaveBeenCalled();
  expect(delivery.send).not.toHaveBeenCalled();
});

it.each([null, { userId, expiresAt: new Date(0) }])(
  'token inválido/expirado é rejeitado antes do Argon2 (caso %#)',
  async (row) => {
    const { service, tokens, hash, transaction } = setup();
    tokens.findUnique.mockResolvedValueOnce(row);
    await expect(service.resetPassword(input)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(hash).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  },
);

it('consome o token, troca a senha com PasswordService e revoga sessões na mesma transação', async () => {
  const { service, tokens, hash, user, lock } = setup();
  await expect(service.resetPassword(input)).resolves.toBeUndefined();
  expect(hash).toHaveBeenCalledWith(input.newPassword);
  expect(tokens.findUnique).toHaveBeenCalledWith({
    where: { tokenHash: digest(input.token) },
    select: { userId: true, expiresAt: true },
  });
  expect(lock).toHaveBeenCalledTimes(1);
  expect(tokens.deleteMany).toHaveBeenCalledWith({
    where: {
      userId,
      tokenHash: digest(input.token),
      expiresAt: { gt: expect.any(Date) },
    },
  });
  expect(user.update).toHaveBeenCalledWith({
    where: { id: userId },
    data: {
      passwordHash: 'hash Argon2id sintético',
      sessionVersion: { increment: 1 },
    },
  });
});

it('token consumido ou substituído durante o hash não altera senha nem versão', async () => {
  const { service, tokens, user } = setup();
  tokens.deleteMany.mockResolvedValueOnce({ count: 0 });
  await expect(service.resetPassword(input)).rejects.toBeInstanceOf(
    BadRequestException,
  );
  expect(user.update).not.toHaveBeenCalled();
});

it('revalida expiração após o custo do hash e espera do lock', async () => {
  const { service, tokens, hash } = setup();
  const start = Date.now();
  jest.useFakeTimers({ now: start });
  tokens.findUnique.mockResolvedValueOnce({
    userId,
    expiresAt: new Date(start + 1000),
  });
  hash.mockImplementationOnce(async () => {
    jest.setSystemTime(start + 2000);
    return 'hash';
  });
  await service.resetPassword(input);
  expect(tokens.deleteMany.mock.calls[0][0].where.expiresAt.gt.getTime()).toBe(
    start + 2000,
  );
});

it('limiter expira a cota e mantém memória limitada sem armazenar e-mails em claro', () => {
  const limiter = new RecoveryRequestLimiter();
  const now = Date.now();
  const clock = jest.spyOn(Date, 'now').mockReturnValue(now);
  expect([0, 1, 2, 3].map(() => limiter.allow(email))).toEqual([
    true,
    true,
    true,
    false,
  ]);
  clock.mockReturnValue(now + RECOVERY_TOKEN_TTL_MS);
  expect(limiter.allow(email)).toBe(true);
  for (let index = 0; index < 9999; index++)
    limiter.allow(index + '@example.org');
  expect(() => limiter.allow('extra@example.org')).toThrow(
    ServiceUnavailableException,
  );
  clock.mockReturnValue(now + RECOVERY_TOKEN_TTL_MS * 2);
  expect(limiter.allow('extra@example.org')).toBe(true);
});
