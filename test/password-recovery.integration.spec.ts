import 'reflect-metadata';
import {
  BadRequestException,
  ExecutionContext,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import testDatabaseUrl from '../scripts/test-database-url.cjs';
import { Environment } from '../src/config/environment';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/database/prisma.service';
import { JwtAuthGuard } from '../src/modules/auth/jwt-auth.guard';
import { LoginService } from '../src/modules/auth/login.service';
import {
  PasswordRecoveryService,
  RECOVERY_RESPONSE,
} from '../src/modules/auth/password-recovery.service';
import { PasswordService } from '../src/modules/auth/password.service';
import { RECOVERY_MESSAGE_DELIVERY } from '../src/modules/auth/recovery-message-delivery';
import { RecoveryRequestLimiter } from '../src/modules/auth/recovery-request-limiter';
import { FakeRecoveryDelivery } from './recovery-delivery.fake';

const database = testDatabaseUrl(process.env.TEST_DATABASE_URL);
const prisma = new PrismaService(
  new ConfigService<Environment, true>({ DATABASE_URL: database }),
);
const secret = randomBytes(32).toString('hex');
const jwt = new JwtService({
  secret,
  signOptions: { algorithm: 'HS256', expiresIn: 900 },
  verifyOptions: { algorithms: ['HS256'] },
});
const oldPassword = ' senha anterior com espaços ';
const newPassword = ' nova senha com espaços ';
const ids: string[] = [];
const previousEnv = process.env;
const digest = (token: string) =>
  createHash('sha256').update(token).digest('hex');

function recovery(
  delivery = new FakeRecoveryDelivery(),
  passwords = new PasswordService(),
  client = prisma,
) {
  return {
    delivery,
    passwords,
    service: new PasswordRecoveryService(
      client,
      passwords,
      delivery,
      new RecoveryRequestLimiter(),
    ),
  };
}

async function account(passwordHash = 'hash sintético não usado no login') {
  const user = await prisma.user.create({
    data: {
      name: 'Ana',
      email: randomUUID() + '@example.org',
      passwordHash,
      role: 'PLAYER',
    },
  });
  ids.push(user.id);
  return user;
}

async function appFixture(delivery?: FakeRecoveryDelivery, production = false) {
  process.env = {
    ...previousEnv,
    NODE_ENV: production ? 'production' : 'test',
    DATABASE_URL: database,
    JWT_SECRET: secret,
  };
  const { AppModule } = await import('../src/app.module.js');
  const builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({
      user: prisma.user,
      passwordRecoveryToken: prisma.passwordRecoveryToken,
      $transaction: prisma.$transaction.bind(prisma),
    });
  if (delivery)
    builder.overrideProvider(RECOVERY_MESSAGE_DELIVERY).useValue(delivery);
  const fixture = await builder.compile();
  const app = fixture.createNestApplication();
  configureApp(app);
  await app.init();
  return app;
}

function authenticate(token: string) {
  const context = {
    switchToHttp: () => ({
      getRequest: () => ({
        headersDistinct: { authorization: ['Bearer ' + token] },
      }),
    }),
  } as unknown as ExecutionContext;
  return new JwtAuthGuard(jwt, prisma).canActivate(context);
}

afterEach(async () => {
  jest.restoreAllMocks();
  await prisma.user.deleteMany({ where: { id: { in: ids.splice(0) } } });
  process.env = previousEnv;
});
afterAll(async () => prisma.$disconnect());

it('HTTP com PostgreSQL: cadastro/login, recuperação, troca Argon2id, rejeição da senha antiga e revogação de JWTs antigos e legados', async () => {
  const delivery = new FakeRecoveryDelivery();
  const app = await appFixture(delivery);
  const email = randomUUID() + '@example.org';
  try {
    const api = request(app.getHttpServer());
    const { body: user } = await api
      .post('/api/v1/auth/register')
      .send({ name: 'Ana', email, password: oldPassword })
      .expect(201);
    ids.push(user.id);
    const { body: login } = await api
      .post('/api/v1/auth/login')
      .send({ email, password: oldPassword })
      .expect(200);
    const legacy = jwt.sign({ sub: user.id });
    for (const token of [login.accessToken, legacy])
      await api
        .get('/api/v1/auth/me')
        .set('Authorization', 'Bearer ' + token)
        .expect(200, user);
    for (const address of [
      email.toUpperCase(),
      randomUUID() + '@example.org',
    ]) {
      await api
        .post('/api/v1/auth/forgot-password')
        .send({ email: address })
        .expect(200, RECOVERY_RESPONSE);
    }
    expect(delivery.messages).toHaveLength(1);
    const { token } = delivery.messages[0];
    const row = await prisma.passwordRecoveryToken.findUniqueOrThrow({
      where: { userId: user.id },
    });
    expect(row.tokenHash).toBe(digest(token));
    expect(row.expiresAt.getTime() - row.createdAt.getTime()).toBe(900_000);
    expect(JSON.stringify(row)).not.toContain(token);
    await api
      .post('/api/v1/auth/reset-password')
      .send({ token, newPassword })
      .expect(204);
    const changed = await prisma.user.findUniqueOrThrow({
      where: { id: user.id },
    });
    expect(changed.passwordHash).toMatch(/^\$argon2id\$/);
    expect(changed.sessionVersion).toBe(1);
    expect(
      await prisma.passwordRecoveryToken.count({ where: { userId: user.id } }),
    ).toBe(0);
    for (const token of [login.accessToken, legacy])
      await api
        .get('/api/v1/auth/me')
        .set('Authorization', 'Bearer ' + token)
        .expect(401);
    await api
      .post('/api/v1/auth/reset-password')
      .send({ token, newPassword: 'outra senha suficientemente longa' })
      .expect(400);
    await api
      .post('/api/v1/auth/login')
      .send({ email, password: oldPassword })
      .expect(401);
    const { body: current } = await api
      .post('/api/v1/auth/login')
      .send({ email, password: newPassword })
      .expect(200);
    expect(jwt.verify(current.accessToken).sv).toBe(1);
    await api
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer ' + current.accessToken)
      .expect(200, user);
  } finally {
    await app.close();
  }
});

it('produção sem provedor real responde 503 para todo e-mail e não persiste recuperação', async () => {
  const user = await account();
  const app = await appFixture(undefined, true);
  const lookup = jest.spyOn(prisma.user, 'findUnique');
  try {
    for (const email of [user.email, randomUUID() + '@example.org']) {
      await request(app.getHttpServer())
        .post('/api/v1/auth/forgot-password')
        .send({ email })
        .expect(503, { statusCode: 503, message: 'Service Unavailable' });
    }
    expect(lookup).not.toHaveBeenCalled();
    expect(
      await prisma.passwordRecoveryToken.count({ where: { userId: user.id } }),
    ).toBe(0);
  } finally {
    await app.close();
  }
});

it('token inválido, expirado e substituído não altera senha ou versão', async () => {
  const user = await account();
  const { service, delivery } = recovery();
  await service.forgotPassword({ email: user.email });
  const first = delivery.messages[0].token;
  await service.forgotPassword({ email: user.email });
  await expect(
    service.resetPassword({ token: first, newPassword }),
  ).rejects.toBeInstanceOf(BadRequestException);
  await expect(
    service.resetPassword({
      token: randomBytes(32).toString('base64url'),
      newPassword,
    }),
  ).rejects.toBeInstanceOf(BadRequestException);
  await prisma.passwordRecoveryToken.update({
    where: { userId: user.id },
    data: { expiresAt: new Date(0) },
  });
  await expect(
    service.resetPassword({ token: delivery.messages[1].token, newPassword }),
  ).rejects.toBeInstanceOf(BadRequestException);
  expect(
    await prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
  ).toMatchObject({ passwordHash: user.passwordHash, sessionVersion: 0 });
});

it('duas redefinições concorrentes em instâncias distintas consomem exatamente uma vez', async () => {
  const user = await account();
  const first = recovery();
  const second = recovery();
  await first.service.forgotPassword({ email: user.email });
  const token = first.delivery.messages[0].token;
  const results = await Promise.allSettled([
    first.service.resetPassword({ token, newPassword }),
    second.service.resetPassword({
      token,
      newPassword: 'outra nova senha suficientemente longa',
    }),
  ]);
  expect(
    results.filter((result) => result.status === 'fulfilled'),
  ).toHaveLength(1);
  const rejected = results.find((result) => result.status === 'rejected');
  expect(rejected).toMatchObject({ reason: expect.any(BadRequestException) });
  const changed = await prisma.user.findUniqueOrThrow({
    where: { id: user.id },
  });
  expect(changed.sessionVersion).toBe(1);
  const winner =
    results[0].status === 'fulfilled'
      ? newPassword
      : 'outra nova senha suficientemente longa';
  expect(await new PasswordService().verify(changed.passwordHash, winner)).toBe(
    true,
  );
  expect(
    await prisma.passwordRecoveryToken.count({ where: { userId: user.id } }),
  ).toBe(0);
});

it('solicitações concorrentes em instâncias distintas deixam só o último token utilizável', async () => {
  const user = await account();
  const delivery = new FakeRecoveryDelivery();
  const services = [recovery(delivery), recovery(delivery), recovery(delivery)];
  await Promise.all(
    services.map(({ service }) =>
      service.forgotPassword({ email: user.email }),
    ),
  );
  expect(delivery.messages).toHaveLength(3);
  const row = await prisma.passwordRecoveryToken.findUniqueOrThrow({
    where: { userId: user.id },
  });
  const live = delivery.messages.find(
    (message) => digest(message.token) === row.tokenHash,
  )!;
  expect(live).toBeDefined();
  for (const message of delivery.messages.filter(
    (message) => message !== live,
  )) {
    await expect(
      services[0].service.resetPassword({ token: message.token, newPassword }),
    ).rejects.toBeInstanceOf(BadRequestException);
  }
  await services[0].service.resetPassword({ token: live.token, newPassword });
  expect(
    (await prisma.user.findUniqueOrThrow({ where: { id: user.id } }))
      .sessionVersion,
  ).toBe(1);
});

it('nova recuperação durante o hash impede reset com o token substituído', async () => {
  const user = await account();
  const request = recovery();
  const resetting = recovery();
  await request.service.forgotPassword({ email: user.email });
  const oldToken = request.delivery.messages[0].token;
  let release!: () => void;
  let entered!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  const enteredHash = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const realHash = resetting.passwords.hash.bind(resetting.passwords);
  jest
    .spyOn(resetting.passwords, 'hash')
    .mockImplementationOnce(async (password) => {
      entered();
      await waiting;
      return realHash(password);
    });
  const pending = resetting.service.resetPassword({
    token: oldToken,
    newPassword,
  });
  const outcome = expect(pending).rejects.toBeInstanceOf(BadRequestException);
  await enteredHash;
  try {
    await request.service.forgotPassword({ email: user.email });
  } finally {
    release();
  }
  await outcome;
  expect(
    await prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
  ).toMatchObject({ passwordHash: user.passwordHash, sessionVersion: 0 });
  await resetting.service.resetPassword({
    token: request.delivery.messages[1].token,
    newPassword,
  });
});

it('falha de escrita após consumir token reverte consumo, senha e versão no PostgreSQL', async () => {
  const user = await account();
  const normal = recovery();
  await normal.service.forgotPassword({ email: user.email });
  const token = normal.delivery.messages[0].token;
  const failure = new Error('falha de escrita sintética');
  const failingClient = prisma.$extends({
    query: {
      user: {
        async update() {
          throw failure;
        },
      },
    },
  }) as unknown as PrismaService;
  const failing = recovery(
    new FakeRecoveryDelivery(),
    new PasswordService(),
    failingClient,
  );
  await expect(
    failing.service.resetPassword({ token, newPassword }),
  ).rejects.toBe(failure);
  expect(
    await prisma.passwordRecoveryToken.count({
      where: { userId: user.id, tokenHash: digest(token) },
    }),
  ).toBe(1);
  expect(
    await prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
  ).toMatchObject({ passwordHash: user.passwordHash, sessionVersion: 0 });
  await normal.service.resetPassword({ token, newPassword });
});

it('expiração durante o hash é reavaliada antes de consumir o token', async () => {
  const user = await account();
  const { service, delivery, passwords } = recovery();
  await service.forgotPassword({ email: user.email });
  const hash = passwords.hash.bind(passwords);
  jest.spyOn(passwords, 'hash').mockImplementationOnce(async (password) => {
    const result = await hash(password);
    await prisma.passwordRecoveryToken.update({
      where: { userId: user.id },
      data: { expiresAt: new Date(0) },
    });
    return result;
  });
  await expect(
    service.resetPassword({ token: delivery.messages[0].token, newPassword }),
  ).rejects.toBeInstanceOf(BadRequestException);
  expect(
    (await prisma.user.findUniqueOrThrow({ where: { id: user.id } }))
      .sessionVersion,
  ).toBe(0);
});

it('login em andamento com senha antiga nunca ganha versão nova após o reset', async () => {
  const passwords = new PasswordService();
  const user = await account(await passwords.hash(oldPassword));
  const login = new LoginService(prisma, passwords, jwt);
  await login.onModuleInit();
  const resetting = recovery();
  await resetting.service.forgotPassword({ email: user.email });
  let release!: () => void;
  let entered!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  const enteredVerify = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const verify = passwords.verify.bind(passwords);
  jest
    .spyOn(passwords, 'verify')
    .mockImplementationOnce(async (encoded, password) => {
      const result = await verify(encoded, password);
      entered();
      await waiting;
      return result;
    });
  const pending = login.login({ email: user.email, password: oldPassword });
  await enteredVerify;
  try {
    await resetting.service.resetPassword({
      token: resetting.delivery.messages[0].token,
      newPassword,
    });
  } finally {
    release();
  }
  const { accessToken } = await pending;
  expect(jwt.verify(accessToken).sv).toBe(0);
  await expect(authenticate(accessToken)).rejects.toBeInstanceOf(
    UnauthorizedException,
  );
  await expect(
    login.login({ email: user.email, password: oldPassword }),
  ).rejects.toBeInstanceOf(UnauthorizedException);
  const current = await login.login({
    email: user.email,
    password: newPassword,
  });
  await expect(authenticate(current.accessToken)).resolves.toBe(true);
});

it('falha de envio antiga não apaga token criado por solicitação concorrente', async () => {
  const user = await account();
  const first = recovery();
  const next = recovery();
  let release!: () => void;
  let entered!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  const enteredSend = new Promise<void>((resolve) => {
    entered = resolve;
  });
  first.delivery.send.mockImplementationOnce(async () => {
    entered();
    await waiting;
    throw new Error('falha sintética');
  });
  const pending = first.service.forgotPassword({ email: user.email });
  await enteredSend;
  try {
    await next.service.forgotPassword({ email: user.email });
  } finally {
    release();
  }
  await expect(pending).resolves.toEqual(RECOVERY_RESPONSE);
  const row = await prisma.passwordRecoveryToken.findUniqueOrThrow({
    where: { userId: user.id },
  });
  expect(row.tokenHash).toBe(digest(next.delivery.messages[0].token));
  await next.service.resetPassword({
    token: next.delivery.messages[0].token,
    newPassword,
  });
});
