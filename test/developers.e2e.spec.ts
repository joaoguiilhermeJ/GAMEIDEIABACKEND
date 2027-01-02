import 'reflect-metadata';
import { INestApplication, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/database/prisma.service';
import { Prisma } from '../src/generated/prisma/client';

const path = '/api/v1/developers';
const me = path + '/me';
const create = path + '/profile';
const user = {
  id: randomUUID(),
  sessionVersion: 0,
  name: 'Ana',
  email: 'ana@example.org',
  role: 'PLAYER',
};
const secret = randomBytes(32).toString('hex');
const jwt = new JwtService({ secret, signOptions: { expiresIn: 900 } });
const bearer = 'Bearer ' + jwt.sign({ sub: user.id });
const other = randomUUID();
const input = { bio: 'Estúdio', websiteUrl: 'https://example.org' };
const profile = { ...input, avatarUrl: null };
const developerProfile = {
  create: jest.fn(),
  findUnique: jest.fn(),
  update: jest.fn(),
};
const account = {
  findUnique: jest.fn().mockResolvedValue(user),
  update: jest.fn(),
};
const transaction = jest.fn((run) => run({ user: account, developerProfile }));

let app: INestApplication;
const previousEnv = process.env;
beforeAll(async () => {
  process.env = {
    ...previousEnv,
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://127.0.0.1:1/spaw_unused',
    JWT_SECRET: secret,
  };
  const { AppModule } = await import('../src/app.module.js');
  const fixture = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({ user: account, developerProfile, $transaction: transaction })
    .compile();
  app = fixture.createNestApplication();
  configureApp(app);
  await app.init();
});
afterEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
});
afterAll(async () => {
  await app?.close();
  process.env = previousEnv;
});

it.each(['get', 'post', 'patch'] as const)(
  '%s exige autenticação',
  async (method) => {
    const api = request(app.getHttpServer());
    await api[method](method === 'post' ? create : me).expect(401);
    expect(account.findUnique).not.toHaveBeenCalled();
  },
);

it('cria o próprio perfil e responde 409 para duplicata', async () => {
  developerProfile.create.mockResolvedValueOnce(profile).mockRejectedValueOnce(
    new Prisma.PrismaClientKnownRequestError('privado', {
      code: 'P2002',
      clientVersion: 'test',
    }),
  );
  const post = () =>
    request(app.getHttpServer()).post(create).set('Authorization', bearer);
  await post().send(input).expect(201, profile);
  expect(developerProfile.create).toHaveBeenCalledWith(
    expect.objectContaining({ data: { ...input, userId: user.id } }),
  );
  await post().send({}).expect(409, { statusCode: 409, message: 'Conflict' });
});

it.each([
  { role: 'DEVELOPER' },
  { userId: other },
  { user_id: other },
  { id: other },
  { createdAt: '2026-01-01' },
  { avatarUrl: 'https://example.org/avatar' },
  { bio: 123 },
  { bio: '  ' },
  { websiteUrl: 'javascript:alert(1)' },
  { websiteUrl: 'http://example.org' },
])('rejeita o campo inválido %j na criação e na edição', async (payload) => {
  const api = request(app.getHttpServer());
  for (const operation of [api.post(create), api.patch(me)]) {
    await operation.set('Authorization', bearer).send(payload).expect(400);
  }
  expect(transaction).not.toHaveBeenCalled();
  expect(developerProfile.update).not.toHaveBeenCalled();
});

it('rejeita PATCH sem alteração', async () => {
  await request(app.getHttpServer())
    .patch(me)
    .set('Authorization', bearer)
    .send({})
    .expect(400);
  expect(developerProfile.update).not.toHaveBeenCalled();
});

it('consulta e edita o próprio perfil mesmo com identificador alheio na URL', async () => {
  const api = request(app.getHttpServer());
  developerProfile.findUnique.mockResolvedValueOnce(profile);
  developerProfile.update.mockResolvedValueOnce({ ...profile, bio: null });
  await api
    .get(me)
    .query({ userId: other })
    .set('Authorization', bearer)
    .expect('Cache-Control', 'no-store')
    .expect(200, profile);
  await api
    .patch(me)
    .query({ userId: other })
    .set('Authorization', bearer)
    .send({ bio: null })
    .expect(200, { ...profile, bio: null });
  for (const operation of [
    developerProfile.findUnique,
    developerProfile.update,
  ]) {
    expect(operation).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: user.id } }),
    );
  }
});

it('oculta detalhes internos na resposta e no log', async () => {
  const log = jest
    .spyOn(Logger.prototype, 'error')
    .mockImplementation(() => {});
  developerProfile.create.mockRejectedValueOnce(new Error('falha privada'));
  await request(app.getHttpServer())
    .post(create)
    .set('Authorization', bearer)
    .send({})
    .expect(500, { statusCode: 500, message: 'Internal Server Error' });
  expect(log.mock.calls).toEqual([['Falha HTTP 500']]);
});

it('rejeita arrays mesmo com todos os campos opcionais', async () => {
  for (const payload of [[], [input]]) {
    await request(app.getHttpServer())
      .post(create)
      .set('Authorization', bearer)
      .send(payload)
      .expect(400);
  }
  expect(transaction).not.toHaveBeenCalled();
});
