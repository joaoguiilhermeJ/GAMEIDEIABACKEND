import 'reflect-metadata';
import { INestApplication, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/database/prisma.service';
import { InteractionsService } from '../src/modules/interactions/interactions.service';
const actor = randomUUID(),
  id = randomUUID(),
  post = '/api/v1/posts/' + id,
  comment = '/api/v1/comments/' + id;
const secret = randomBytes(32).toString('hex');
const bearer =
  'Bearer ' +
  new JwtService({ secret }).sign({ sub: actor }, { expiresIn: 900 });
const account = {
  findUnique: jest
    .fn()
    .mockResolvedValue({ id: actor, role: 'PLAYER', sessionVersion: 0 }),
};
const expired =
  'Bearer ' +
  new JwtService({ secret }).sign(
    { sub: actor, iat: Math.floor(Date.now() / 1000) - 1000 },
    { expiresIn: 900 },
  );
const actions = {
  postState: jest.fn().mockResolvedValue({ likes: 1, liked: false }),
  commentState: jest.fn().mockResolvedValue({ likes: 1, liked: false }),
  list: jest.fn().mockResolvedValue({ items: [] }),
  comment: jest.fn().mockResolvedValue({ id }),
  postLike: jest.fn().mockResolvedValue({ likes: 1 }),
  commentLike: jest.fn().mockResolvedValue({ likes: 1 }),
};
let app: INestApplication;
const previous = process.env;
beforeAll(async () => {
  process.env = {
    ...previous,
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://127.0.0.1:1/spaw_unused',
    JWT_SECRET: secret,
  };
  const { AppModule } = await import('../src/app.module.js');
  const fixture = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({
      user: account,
    })
    .overrideProvider(InteractionsService)
    .useValue(actions)
    .compile();
  app = fixture.createNestApplication();
  configureApp(app);
  await app.init();
});
afterAll(async () => {
  await app?.close();
  process.env = previous;
});
beforeEach(() => jest.clearAllMocks());
it('lista publicamente e exige JWT e conteúdo válido para comentar', async () => {
  const api = request(app.getHttpServer());
  await api.get(post + '/comments?page=2').expect(200);
  await api.get(post + '/comments?pageSize=100').expect(400);
  await api
    .post(post + '/comments')
    .send({ content: 'Teste' })
    .expect(401);
  await api
    .post(post + '/comments')
    .set('Authorization', bearer)
    .send({ content: '  ' })
    .expect(400);
  await api
    .post(post + '/comments')
    .set('Authorization', bearer)
    .send({ authorId: id, content: 'Texto' })
    .expect(400);
  await api
    .post(post + '/comments')
    .set('Authorization', bearer)
    .send({ content: ' Texto ' })
    .expect(201);
  expect(actions.comment).toHaveBeenCalledWith(id, actor, 'Texto');
});
it.each([
  [post, actions.postLike],
  [comment, actions.commentLike],
] as const)('autoriza curtidas no alvo %s', async (path, fn) => {
  const api = request(app.getHttpServer());
  for (const method of ['put', 'delete'] as const) {
    await api[method](path + '/like').expect(401);
    await api[method](path + '/like')
      .set('Authorization', bearer)
      .send({ userId: id })
      .expect(400);
    await api[method](path + '/like')
      .set('Authorization', bearer)
      .expect(200);
    expect(fn).toHaveBeenCalledWith(id, actor, method === 'put');
  }
});

const api = () => request(app.getHttpServer());
it('personaliza comentários e estados com JWT opcional e evita cache entre contas', async () => {
  for (const path of [post + '/comments', post + '/like', comment + '/like']) {
    await api().get(path).expect(200).expect('Cache-Control', 'no-store');
    await api()
      .get(path)
      .set('Authorization', bearer)
      .expect(200)
      .expect('Cache-Control', 'no-store');
    await api().get(path).set('Authorization', 'Bearer invalid').expect(401);
    await api().get(path).set('Authorization', expired).expect(401);
    account.findUnique.mockResolvedValueOnce(null);
    await api().get(path).set('Authorization', bearer).expect(401);
  }
  expect(actions.list).toHaveBeenCalledWith(
    id,
    { page: 1, pageSize: 10, sort: 'recent' },
    actor,
  );
  expect(actions.postState).toHaveBeenCalledWith(id, actor);
  expect(actions.commentState).toHaveBeenCalledWith(id, actor);
  expect(actions.postState).toHaveBeenCalledWith(id, undefined);
});

it('protege todas as mutações contra JWT inválido/expirado e conta removida', async () => {
  for (const operation of [
    () =>
      api()
        .post(post + '/comments')
        .send({ content: 'Texto' }),
    () => api().put(post + '/like'),
    () => api().delete(post + '/like'),
    () => api().put(comment + '/like'),
    () => api().delete(comment + '/like'),
  ]) {
    await operation().expect(401);
    await operation().set('Authorization', 'Bearer invalid').expect(401);
    await operation().set('Authorization', expired).expect(401);
    account.findUnique.mockResolvedValueOnce(null);
    await operation().set('Authorization', bearer).expect(401);
  }
  expect(actions.comment).not.toHaveBeenCalled();
  expect(actions.postLike).not.toHaveBeenCalled();
  expect(actions.commentLike).not.toHaveBeenCalled();
});

it.each(['PLAYER', 'DEVELOPER'])('permite interações para %s', async (role) => {
  account.findUnique.mockResolvedValueOnce({
    id: actor,
    role,
    sessionVersion: 0,
  });
  await api()
    .put(post + '/like')
    .set('Authorization', bearer)
    .expect(200);
  expect(actions.postLike).toHaveBeenCalledWith(id, actor, true);
});

it.each([
  { content: '' },
  { content: null },
  { content: 123 },
  { content: [] },
  { content: 'a'.repeat(4001) },
  { content: 'a\u0000b' },
  { content: '\n\t ' },
  { content: 'Texto', postId: id },
  { content: 'Texto', likes: 10 },
])('rejeita comentário inválido %j', async (body) => {
  await api()
    .post(post + '/comments')
    .set('Authorization', bearer)
    .send(body)
    .expect(400);
  expect(actions.comment).not.toHaveBeenCalled();
});

it.each([
  'page=0',
  'pageSize=51',
  'page=1&page=2',
  'sort=oldest',
  'userId=x',
  'liked=true',
])('rejeita consulta inválida %s', async (query) => {
  await api()
    .get(post + '/comments?' + query)
    .expect(400);
});

it('aceita ordenação por popularidade e rejeita UUIDs e identidade por query', async () => {
  await api()
    .get(post + '/comments?sort=popular&page=2&pageSize=3')
    .expect(200);
  expect(actions.list).toHaveBeenCalledWith(
    id,
    { sort: 'popular', page: 2, pageSize: 3 },
    undefined,
  );
  await api().get('/api/v1/posts/invalid/comments').expect(400);
  await api()
    .put('/api/v1/comments/invalid/like')
    .set('Authorization', bearer)
    .expect(400);
  await api()
    .get(post + '/like?userId=' + actor)
    .expect(400);
  await api()
    .get(comment + '/like?userId=' + actor)
    .expect(400);
});

it('preserva 404 e não expõe detalhes internos', async () => {
  actions.postLike.mockRejectedValueOnce(new NotFoundException('privado'));
  await api()
    .put(post + '/like')
    .set('Authorization', bearer)
    .expect(404, { statusCode: 404, message: 'Not Found' });
});

it('rejeita Authorization vazio nas consultas opcionais', async () => {
  await api()
    .get(post + '/comments')
    .set('Authorization', '')
    .expect(401);
  await api()
    .get(post + '/like')
    .set('Authorization', '')
    .expect(401);
});

it('documenta os contratos de comentários e estado de curtida', () => {
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder().addBearerAuth().build(),
  );
  expect(document.paths['/api/v1/posts/{id}/comments'].get?.security).toEqual([
    {},
    { bearer: [] },
  ]);
  expect(document.paths['/api/v1/posts/{id}/like'].put?.security).toEqual([
    { bearer: [] },
  ]);
  expect(document.components?.schemas?.CommentResponseDto).toMatchObject({
    properties: { liked: { type: 'boolean' }, likes: { type: 'number' } },
  });
});
