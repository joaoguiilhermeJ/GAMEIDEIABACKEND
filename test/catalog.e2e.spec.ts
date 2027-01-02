import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/database/prisma.service';
import { Prisma } from '../src/generated/prisma/client';

const path = '/api/v1/games';
const id = randomUUID();
const user = {
  id: randomUUID(),
  name: 'Ana',
  sessionVersion: 0,
  role: 'DEVELOPER',
};
const account = { findUnique: jest.fn().mockResolvedValue(user) };
const game = {
  create: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
  findUnique: jest.fn(),
  findMany: jest.fn().mockResolvedValue([]),
  count: jest.fn().mockResolvedValue(0),
};
const input = { name: 'Teste', genre: 'RPG' };
const row = {
  id,
  ...input,
  developerId: user.id,
  developer: { user: { name: user.name } },
  _count: { posts: 3 },
};
const output = {
  id,
  ...input,
  developerId: user.id,
  developer: user.name,
  posts: 3,
};
const secret = randomBytes(32).toString('hex');
const bearer =
  'Bearer ' +
  new JwtService({ secret }).sign({ sub: user.id }, { expiresIn: 900 });
const expiredBearer =
  'Bearer ' +
  new JwtService({ secret }).sign(
    { sub: user.id, iat: Math.floor(Date.now() / 1000) - 1000 },
    { expiresIn: 900 },
  );
const previousEnv = process.env;
let app: INestApplication;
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
    .useValue({
      user: account,
      game,
      $transaction: (calls: unknown[]) => Promise.all(calls),
    })
    .compile();
  app = fixture.createNestApplication();
  configureApp(app);
  await app.init();
});
afterAll(async () => {
  await app?.close();
  process.env = previousEnv;
});
const api = () => request(app.getHttpServer());
it('exige JWT válido e o papel atual nas rotas privadas', async () => {
  for (const operation of [
    () => api().get(path + '/mine'),
    () => api().post(path).send(input),
    () =>
      api()
        .patch(path + '/' + id)
        .send(input),
    () => api().delete(path + '/' + id),
  ]) {
    await operation().expect(401);
    await operation().set('Authorization', 'Bearer invalid').expect(401);
    await operation().set('Authorization', expiredBearer).expect(401);
    account.findUnique.mockResolvedValueOnce({ ...user, role: 'PLAYER' });
    await operation().set('Authorization', bearer).expect(403);
  }
  expect(game.create).not.toHaveBeenCalled();
  expect(game.update).not.toHaveBeenCalled();
  expect(game.delete).not.toHaveBeenCalled();
});

it.each([
  { name: null },
  { genre: null },
  { genre: '  ' },
  { description: '\u0000' },
  { linkUrl: 'http://example.org' },
  { linkUrl: 'https://a:b@example.org' },
  { developerId: id },
  { imageUrl: 'https://example.org' },
  { externalSource: 'RAWG', externalId: '1' },
])('rejeita %j', async (payload) => {
  await api()
    .post(path)
    .set('Authorization', bearer)
    .send({ ...input, ...payload })
    .expect(400);
  await api()
    .patch(path + '/' + id)
    .set('Authorization', bearer)
    .send(payload)
    .expect(400);
});

it('rejeita atualização vazia, UUID e consultas inválidas', async () => {
  await api()
    .patch(path + '/' + id)
    .set('Authorization', bearer)
    .send({})
    .expect(400);
  await api()
    .get(path + '/invalid')
    .expect(400);
  for (const query of [
    'q=',
    'page=0',
    'pageSize=51',
    'page=1&page=2',
    'developerId=x',
    'genre=%20',
  ]) {
    await api()
      .get(path + '?' + query)
      .expect(400);
  }
});

it('cadastra, consulta e altera sem expor relações internas', async () => {
  game.create.mockResolvedValueOnce(row);
  await api()
    .post(path)
    .set('Authorization', bearer)
    .send({ ...input, name: ' Teste ' })
    .expect(201, output);
  expect(game.create).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({ ...input, developerId: user.id }),
    }),
  );
  game.findUnique.mockResolvedValueOnce(row);
  await api()
    .get(path + '/' + id)
    .expect(200, output);
  await api()
    .get(path + '/' + randomUUID())
    .expect(404);
  game.update.mockResolvedValueOnce({ ...row, linkUrl: null });
  await api()
    .patch(path + '/' + id)
    .set('Authorization', bearer)
    .send({ linkUrl: null })
    .expect(200, { ...output, linkUrl: null });
  await api()
    .get(path)
    .expect(200, {
      items: [],
      pagination: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 },
    });
  await api()
    .get(path + '/mine')
    .set('Authorization', bearer)
    .expect('Cache-Control', 'no-store')
    .expect(200);
  expect(game.findMany.mock.calls.at(-1)[0].where.developerId).toBe(user.id);
});

it('traduz conflito de integridade sem divulgar detalhes', async () => {
  game.create.mockRejectedValueOnce(
    new Prisma.PrismaClientKnownRequestError('privado', {
      code: 'P2003',
      clientVersion: 'test',
    }),
  );
  await api()
    .post(path)
    .set('Authorization', bearer)
    .send(input)
    .expect(409, { statusCode: 409, message: 'Conflict' });
});

it('impede PATCH de outro proprietário e distingue jogo ausente', async () => {
  game.update.mockRejectedValue(
    new Prisma.PrismaClientKnownRequestError('privado', {
      code: 'P2025',
      clientVersion: 'test',
    }),
  );
  game.findUnique.mockResolvedValueOnce({
    ...row,
    developerId: randomUUID(),
  });
  await api()
    .patch(path + '/' + id)
    .set('Authorization', bearer)
    .send({ name: 'Outro nome' })
    .expect(403, { statusCode: 403, message: 'Forbidden' });
  game.findUnique.mockResolvedValueOnce(null);
  await api()
    .patch(path + '/' + id)
    .set('Authorization', bearer)
    .send({ name: 'Outro nome' })
    .expect(404, { statusCode: 404, message: 'Not Found' });
  game.update.mockReset();
});

it('filtra jogos públicos por UUID de desenvolvedor e não aceita filtro no catálogo próprio', async () => {
  await request(app.getHttpServer())
    .get(path)
    .query({ developerId: user.id })
    .expect(200);
  expect(game.findMany).toHaveBeenLastCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ developerId: user.id }),
    }),
  );
  await request(app.getHttpServer())
    .get(path)
    .query({ developerId: 'invalid' })
    .expect(400);
  await request(app.getHttpServer())
    .get(path + '/mine')
    .set('Authorization', bearer)
    .query({ developerId: id })
    .expect(400);
});

it('aplica o limite global no catálogo público', async () => {
  for (let i = 0; i <= 120; i++) {
    const response = await api().get(path);
    if (response.status === 429) {
      expect(response.body).toEqual({
        statusCode: 429,
        message: 'Too Many Requests',
      });
      return;
    }
    expect(response.status).toBe(200);
  }
  throw new Error('Limite não aplicado');
});

it('protege DELETE e preserva jogos vinculados', async () => {
  const remove = () => api().delete(path + '/' + id);
  await remove().expect(401);
  account.findUnique.mockResolvedValueOnce({ ...user, role: 'PLAYER' });
  await remove().set('Authorization', bearer).expect(403);
  const error = (code: string) =>
    new Prisma.PrismaClientKnownRequestError('privado', {
      code,
      clientVersion: 'test',
    });
  game.delete
    .mockRejectedValueOnce(error('P2025'))
    .mockRejectedValueOnce(error('P2025'))
    .mockRejectedValueOnce(error('P2003'));
  game.findUnique
    .mockResolvedValueOnce({ ...row, developerId: randomUUID() })
    .mockResolvedValueOnce(null);
  for (const status of [403, 404, 409, 204]) {
    await remove().set('Authorization', bearer).expect(status);
  }
});
