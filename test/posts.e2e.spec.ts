import 'reflect-metadata';
import { INestApplication, ServiceUnavailableException } from '@nestjs/common';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/database/prisma.service';
import { Prisma } from '../src/generated/prisma/client';
import { RawgResolver } from '../src/modules/games/rawg.resolver';

const path = '/api/v1/posts';
const id = randomUUID();
const user = {
  id: randomUUID(),
  name: 'Ana',
  sessionVersion: 0,
  role: 'PLAYER',
};
const secret = randomBytes(32).toString('hex');
const bearer =
  'Bearer ' +
  new JwtService({ secret }).sign({ sub: user.id }, { expiresIn: 900 });
const expired =
  'Bearer ' +
  new JwtService({ secret }).sign(
    { sub: user.id, iat: Math.floor(Date.now() / 1000) - 1000 },
    { expiresIn: 900 },
  );
const row = {
  id,
  category: 'IDEA',
  genre: 'RPG',
  title: 'Title',
  content: 'Text',
  author: { id: user.id, name: user.name, avatarUrl: null },
  createdAt: new Date('2026-12-30T12:00:00Z'),
  gameId: null,
  game: null,
  _count: { likes: 0, comments: 0 },
};
const account = { findUnique: jest.fn().mockResolvedValue(user) };
const game = { findUnique: jest.fn().mockResolvedValue({ id }) };
const rawg = { resolve: jest.fn().mockResolvedValue({ id }) };
const post = {
  create: jest.fn().mockResolvedValue(row),
  update: jest.fn().mockResolvedValue({ ...row, title: 'Outro' }),
  deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
  findUnique: jest.fn().mockResolvedValue(row),
  findMany: jest.fn().mockResolvedValue([row]),
  count: jest.fn().mockResolvedValue(1),
};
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
      post,
      $transaction: (queries: unknown[]) => Promise.all(queries),
    })
    .overrideProvider(RawgResolver)
    .useValue(rawg)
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
beforeEach(() => jest.clearAllMocks());

it('protege todas as rotas privadas contra JWT ausente, inválido, expirado e conta removida', async () => {
  for (const operation of [
    () => api().post(path).send({}),
    () =>
      api()
        .patch(path + '/' + id)
        .send({ title: 'Outro' }),
    () => api().delete(path + '/' + id),
    () => api().get(path + '/mine'),
  ]) {
    await operation().expect(401);
    await operation().set('Authorization', 'Bearer invalid').expect(401);
    await operation().set('Authorization', expired).expect(401);
    account.findUnique.mockResolvedValueOnce(null);
    await operation().set('Authorization', bearer).expect(401);
  }
  expect(post.create).not.toHaveBeenCalled();
  expect(post.update).not.toHaveBeenCalled();
  expect(post.deleteMany).not.toHaveBeenCalled();
});
it('valida autoria, categoria, campos da referência e paginação', async () => {
  await api().post(path).send({}).expect(401);
  await api()
    .get(path + '/mine')
    .expect(401);
  const base = { category: 'IDEA', title: 'Teste', content: 'Texto' };
  for (const extra of [
    { category: 'idea' },
    { authorId: id },
    { category: 'UPDATE' },
    { externalGame: { source: 'RAWG', externalId: '1', name: 'fraude' } },
    { title: null },
  ])
    await api()
      .post(path)
      .set('Authorization', bearer)
      .send({ ...base, ...extra })
      .expect(400);
  await api()
    .get(path + '?page=0')
    .expect(400);
});
it('rejeita externalGame nulo antes de criar ou editar', async () => {
  await api()
    .post(path)
    .set('Authorization', bearer)
    .send({
      category: 'IDEA',
      title: 'Teste',
      content: 'Texto',
      genre: 'RPG',
      externalGame: null,
    })
    .expect(400)
    .expect(({ body }) => expect(body.details).toHaveProperty('externalGame'));
  await api()
    .patch(path + '/' + id)
    .set('Authorization', bearer)
    .send({ externalGame: null })
    .expect(400)
    .expect(({ body }) => expect(body.details).toHaveProperty('externalGame'));
});
it('cria, consulta, filtra, edita e exclui publicação', async () => {
  await api()
    .post(path)
    .set('Authorization', bearer)
    .send({
      title: row.title,
      content: row.content,
      category: row.category,
      genre: row.genre,
    })
    .expect(201);
  await api()
    .get(path + '/' + id)
    .expect(200)
    .expect(({ body }) =>
      expect(body).toEqual({
        id,
        category: 'IDEA',
        genre: 'RPG',
        title: row.title,
        content: row.content,
        author: row.author,
        gameId: null,
        game: null,
        createdAt: row.createdAt.toISOString(),
        likes: 0,
        commentsCount: 0,
      }),
    );
  await api()
    .get(path + '?sort=popular&category=IDEA&genre=RPG')
    .expect(200)
    .expect(({ body }) => expect(body.pagination.totalItems).toBe(1));
  await api()
    .get(path + '/mine')
    .set('Authorization', bearer)
    .expect('Cache-Control', 'no-store')
    .expect(200);
  expect(post.findMany.mock.calls.at(-1)[0].where.authorId).toBe(user.id);
  post.findUnique.mockResolvedValueOnce({ ...row, authorId: user.id });
  await api()
    .patch(path + '/' + id)
    .set('Authorization', bearer)
    .send({ title: 'Outro' })
    .expect(200);
  await api()
    .delete(path + '/' + id)
    .set('Authorization', bearer)
    .expect(204);
});

it.each([
  { title: '' },
  { title: ' '.repeat(5) },
  { title: 'a'.repeat(201) },
  { content: null },
  { content: '\n\t ' },
  { content: 'a'.repeat(10001) },
  { content: 'a\u0000b' },
  { genre: null },
  { gameId: 'bad-id' },
  { externalGame: [] },
  { externalGame: {} },
  { externalGame: { source: 'OTHER', externalId: '1' } },
  {
    genre: undefined,
    externalGame: { source: 'RAWG', externalId: '9007199254740992' },
  },
  { gameId: id, externalGame: { source: 'RAWG', externalId: '1' } },
  { gameId: id, genre: 'RPG' },
  { likes: 100 },
])('rejeita criação inválida %j', async (fields) => {
  await api()
    .post(path)
    .set('Authorization', bearer)
    .send({
      category: 'IDEA',
      title: 'Teste',
      content: 'Texto',
      genre: 'RPG',
      ...fields,
    })
    .expect(400);
  expect(post.create).not.toHaveBeenCalled();
});

it.each([
  'page=0',
  'pageSize=51',
  'page=1&page=2',
  'sort=oldest',
  'genre=',
  'category=idea',
  'gameId=bad',
  'authorId=x',
])('rejeita filtro inválido %s', async (query) => {
  await api()
    .get(path + '?' + query)
    .expect(400);
});

it('valida PATCH vazio, campos nulos obrigatórios e UUID inválido', async () => {
  for (const fields of [
    {},
    { title: null },
    { content: null },
    { category: null },
    { authorId: id },
  ])
    await api()
      .patch(path + '/' + id)
      .set('Authorization', bearer)
      .send(fields)
      .expect(400);
  await api()
    .get(path + '/invalid')
    .expect(400);
});

it('restringe edição e exclusão ao autor e distingue ausente de alheio', async () => {
  for (const [record, status] of [
    [{ ...row, authorId: randomUUID() }, 403],
    [null, 404],
  ] as const) {
    post.findUnique.mockResolvedValueOnce(record);
    await api()
      .patch(path + '/' + id)
      .set('Authorization', bearer)
      .send({ title: 'Outro' })
      .expect(status);
    post.findUnique.mockResolvedValueOnce(record);
    post.deleteMany.mockResolvedValueOnce({ count: 0 });
    await api()
      .delete(path + '/' + id)
      .set('Authorization', bearer)
      .expect(status);
  }
  expect(post.update).not.toHaveBeenCalled();
  expect(rawg.resolve).not.toHaveBeenCalled();
});

it.each(['IDEA', 'UPDATE', 'COMPLAINT'])(
  'cria %s com jogo interno',
  async (category) => {
    await api()
      .post(path)
      .set('Authorization', bearer)
      .send({
        category,
        title: ' Teste ',
        content: 'Texto\nmultilinha',
        gameId: id,
      })
      .expect(201);
    expect(post.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          authorId: user.id,
          title: 'Teste',
          content: 'Texto\nmultilinha',
          category,
          gameId: id,
          genre: null,
        },
      }),
    );
  },
);

it('resolve RAWG e isola falhas sem gravar publicação', async () => {
  const input = {
    category: 'UPDATE',
    title: 'Teste',
    content: 'Texto',
    externalGame: { source: 'RAWG', externalId: '22511' },
  };
  await api().post(path).set('Authorization', bearer).send(input).expect(201);
  expect(rawg.resolve).toHaveBeenCalledWith('22511');
  post.create.mockClear();
  rawg.resolve.mockRejectedValueOnce(
    new ServiceUnavailableException('segredo'),
  );
  await api()
    .post(path)
    .set('Authorization', bearer)
    .send(input)
    .expect(503, { statusCode: 503, message: 'Service Unavailable' });
  expect(post.create).not.toHaveBeenCalled();
});

it('retorna 409 quando o vínculo é alterado concorrentemente', async () => {
  post.findUnique.mockResolvedValueOnce({ ...row, authorId: user.id });
  post.update.mockRejectedValueOnce(
    new Prisma.PrismaClientKnownRequestError('privado', {
      code: 'P2025',
      clientVersion: 'test',
    }),
  );
  await api()
    .patch(path + '/' + id)
    .set('Authorization', bearer)
    .send({ title: 'Outro' })
    .expect(409, { statusCode: 409, message: 'Conflict' });
});

it('documenta respostas e autenticação no OpenAPI', () => {
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder().addBearerAuth().build(),
  );
  expect(document.paths[path].get?.responses['200']).toHaveProperty(
    'content.application/json.schema',
  );
  expect(document.paths[path].post?.security).toEqual([{ bearer: [] }]);
  expect(document.components?.schemas).toHaveProperty('PostResponseDto');
  expect(document.components?.schemas).toHaveProperty('PostPageDto');
});
