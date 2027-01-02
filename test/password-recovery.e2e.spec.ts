import 'reflect-metadata';
import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/database/prisma.service';
import { RECOVERY_MESSAGE_DELIVERY } from '../src/modules/auth/recovery-message-delivery';
import { RECOVERY_RESPONSE } from '../src/modules/auth/password-recovery.service';
import { PasswordService } from '../src/modules/auth/password.service';
import { FakeRecoveryDelivery } from './recovery-delivery.fake';

const forgot = '/api/v1/auth/forgot-password';
const reset = '/api/v1/auth/reset-password';
const userId = randomUUID();
const email = 'ana@example.org';
const newPassword = ' nova senha com espaços ';
const token = randomBytes(32).toString('base64url');
const previousEnv = process.env;
let app: INestApplication;
let delivery: FakeRecoveryDelivery;
const user = { findUnique: jest.fn(), update: jest.fn() };
const tokens = {
  upsert: jest.fn(),
  deleteMany: jest.fn(),
  findUnique: jest.fn(),
};
const lock = jest.fn();
const transaction = jest.fn(async (run) =>
  run({ $queryRaw: lock, user, passwordRecoveryToken: tokens }),
);

beforeEach(async () => {
  process.env = {
    ...previousEnv,
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://127.0.0.1:1/spaw_unused',
    JWT_SECRET: randomBytes(32).toString('hex'),
  };
  user.findUnique.mockResolvedValue({ id: userId });
  tokens.findUnique.mockResolvedValue({
    userId,
    expiresAt: new Date(Date.now() + 900_000),
  });
  tokens.deleteMany.mockResolvedValue({ count: 1 });
  lock.mockResolvedValue([{ id: userId }]);
  delivery = new FakeRecoveryDelivery();
  const { AppModule } = await import('../src/app.module.js');
  const fixture = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({
      user,
      passwordRecoveryToken: tokens,
      $transaction: transaction,
    })
    .overrideProvider(RECOVERY_MESSAGE_DELIVERY)
    .useValue(delivery)
    .compile();
  app = fixture.createNestApplication();
  configureApp(app);
  await app.init();
});

afterEach(async () => {
  await app?.close();
  process.env = previousEnv;
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

it('aceita e-mail normalizado e retorna a mesma resposta/cache para conta existente e inexistente', async () => {
  const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
  const error = jest
    .spyOn(Logger.prototype, 'error')
    .mockImplementation(() => {});
  const api = request(app.getHttpServer());
  await api
    .post(forgot)
    .send({ email: ' ANA@EXAMPLE.ORG ' })
    .expect('Cache-Control', 'no-store')
    .expect(200, RECOVERY_RESPONSE);
  const message = delivery.messages[0];
  expect(message.email).toBe(email);
  expect(user.findUnique).toHaveBeenCalledWith({
    where: { email },
    select: { id: true },
  });
  user.findUnique.mockResolvedValueOnce(null);
  await api
    .post(forgot)
    .send({ email: 'ausente@example.org' })
    .expect('Cache-Control', 'no-store')
    .expect(200, RECOVERY_RESPONSE);
  expect(log).not.toHaveBeenCalled();
  expect(error).not.toHaveBeenCalled();
});

it.each([
  {},
  { email: 'inválido' },
  { email: ['ana@example.org'] },
  { email: 'a\ud800@example.org' },
  { email, userId },
  { email, role: 'DEVELOPER' },
])('rejeita pedido inválido antes da persistência (caso %#)', async (body) => {
  await request(app.getHttpServer()).post(forgot).send(body).expect(400);
  expect(user.findUnique).not.toHaveBeenCalled();
  expect(delivery.send).not.toHaveBeenCalled();
});

it('limita forgot por IP e suprime por e-mail sem distinguir existência', async () => {
  const api = request(app.getHttpServer());
  for (let attempt = 0; attempt < 5; attempt++) {
    await api
      .post(forgot)
      .send({ email })
      .expect('X-RateLimit-Limit', '5')
      .expect(200, RECOVERY_RESPONSE);
  }
  await api
    .post(forgot)
    .send({ email })
    .expect(429, { statusCode: 429, message: 'Too Many Requests' });
  expect(user.findUnique).toHaveBeenCalledTimes(3);
  expect(delivery.send).toHaveBeenCalledTimes(3);
});

it('retorna 503 idêntico para qualquer conta antes do banco quando a entrega está indisponível', async () => {
  delivery.available = false;
  const log = jest
    .spyOn(Logger.prototype, 'error')
    .mockImplementation(() => {});
  for (const address of [email, 'ausente@example.org']) {
    await request(app.getHttpServer())
      .post(forgot)
      .send({ email: address })
      .expect(503, { statusCode: 503, message: 'Service Unavailable' });
  }
  expect(user.findUnique).not.toHaveBeenCalled();
  expect(delivery.send).not.toHaveBeenCalled();
  expect(log.mock.calls).toEqual([['Falha HTTP 503'], ['Falha HTTP 503']]);
});

it('falha de entrega não expõe a existência da conta nem mensagens privadas', async () => {
  delivery.send.mockRejectedValueOnce(new Error('privado: ' + token));
  const log = jest
    .spyOn(Logger.prototype, 'error')
    .mockImplementation(() => {});
  await request(app.getHttpServer())
    .post(forgot)
    .send({ email })
    .expect(200, RECOVERY_RESPONSE);
  expect(log).not.toHaveBeenCalled();
  expect(tokens.deleteMany).toHaveBeenCalledTimes(1);
});

it.each([15, 128])(
  'redefine com senha de %s caracteres sem retornar token, senha ou JWT',
  async (length) => {
    const hash = jest
      .spyOn(app.get(PasswordService), 'hash')
      .mockResolvedValue('hash sintético');
    const response = await request(app.getHttpServer())
      .post(reset)
      .send({ token, newPassword: 'a'.repeat(length) })
      .expect('Cache-Control', 'no-store')
      .expect(204);
    expect(response.text).toBe('');
    expect(hash).toHaveBeenCalledWith('a'.repeat(length));
    expect(user.update).toHaveBeenCalledTimes(1);
  },
);

it.each([
  { token: undefined },
  { token: '' },
  { token: 'x'.repeat(42) },
  { token: 'x'.repeat(44) },
  { token: ' '.repeat(43) },
  { token: [] },
  { newPassword: undefined },
  { newPassword: 'a'.repeat(14) },
  { newPassword: 'a'.repeat(129) },
  { newPassword: ' '.repeat(20) },
  { newPassword: 'a'.repeat(15) + '\ud800' },
  { newPassword: 123 },
  { email },
  { passwordHash: 'indevido' },
  { userId },
  { sv: 0 },
])(
  'rejeita reset inválido sem vazar os valores ou chamar o hash (caso %#)',
  async (patch) => {
    const hash = jest.spyOn(app.get(PasswordService), 'hash');
    const { body } = await request(app.getHttpServer())
      .post(reset)
      .send({ token, newPassword, ...patch })
      .expect(400);
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain(token);
    expect(serialized).not.toContain(newPassword);
    expect(tokens.findUnique).not.toHaveBeenCalled();
    expect(hash).not.toHaveBeenCalled();
  },
);

it('usa o mesmo 400 para token desconhecido, expirado e já consumido', async () => {
  const api = request(app.getHttpServer());
  const hash = jest
    .spyOn(app.get(PasswordService), 'hash')
    .mockResolvedValue('hash sintético');
  tokens.findUnique
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ userId, expiresAt: new Date(0) });
  for (let attempt = 0; attempt < 2; attempt++) {
    await api
      .post(reset)
      .send({ token, newPassword })
      .expect(400, { statusCode: 400, message: 'Bad Request' });
  }
  tokens.deleteMany.mockResolvedValueOnce({ count: 0 });
  await api
    .post(reset)
    .send({ token, newPassword })
    .expect(400, { statusCode: 400, message: 'Bad Request' });
  expect(hash).toHaveBeenCalledTimes(1);
  expect(user.update).not.toHaveBeenCalled();
});

it('limita reset antes de consultar o token ou executar Argon2', async () => {
  tokens.findUnique.mockResolvedValue(null);
  const api = request(app.getHttpServer());
  for (let attempt = 0; attempt < 10; attempt++) {
    await api
      .post(reset)
      .send({ token, newPassword })
      .expect('X-RateLimit-Limit', '10')
      .expect(400);
  }
  await api.post(reset).send({ token, newPassword }).expect(429);
  expect(tokens.findUnique).toHaveBeenCalledTimes(10);
});

it('sanitiza falhas internas sem registrar senha nem token', async () => {
  tokens.findUnique.mockRejectedValueOnce(new Error(token + ' ' + newPassword));
  const log = jest
    .spyOn(Logger.prototype, 'error')
    .mockImplementation(() => {});
  await request(app.getHttpServer())
    .post(reset)
    .send({ token, newPassword })
    .expect(500, { statusCode: 500, message: 'Internal Server Error' });
  expect(log.mock.calls).toEqual([['Falha HTTP 500']]);
});
