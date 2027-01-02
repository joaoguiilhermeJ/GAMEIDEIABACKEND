import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/database/prisma.service';
import { FollowsService } from '../src/modules/follows/follows.service';
const actor = randomUUID(),
  id = randomUUID(),
  path = '/api/v1/developers/';
const secret = randomBytes(32).toString('hex');
const bearer =
  'Bearer ' +
  new JwtService({ secret }).sign({ sub: actor }, { expiresIn: 900 });
const actions = {
  following: jest.fn().mockResolvedValue({ items: [] }),
  followers: jest.fn().mockResolvedValue({ items: [] }),
  change: jest.fn().mockResolvedValue({ following: true, followers: 1 }),
};
const currentUser = jest
  .fn()
  .mockResolvedValue({ id: actor, role: 'PLAYER', sessionVersion: 0 });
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
      user: {
        findUnique: currentUser,
      },
    })
    .overrideProvider(FollowsService)
    .useValue(actions)
    .compile();
  app = fixture.createNestApplication();
  configureApp(app);
  await app.init();
});

it('rejeita JWT inválido/expirado, conta removida, UUID e paginação inválidos', async () => {
  const api = request(app.getHttpServer());
  const following = path + 'me/following';
  const expired = new JwtService({ secret }).sign(
    { sub: actor, iat: Math.floor(Date.now() / 1000) - 901 },
    { expiresIn: 900 },
  );
  for (const token of ['inválido', expired])
    await api
      .get(following)
      .set('Authorization', 'Bearer ' + token)
      .expect(401);
  currentUser.mockResolvedValueOnce(null);
  await api.get(following).set('Authorization', bearer).expect(401);
  await api
    .put(path + 'invalid/follow')
    .set('Authorization', bearer)
    .expect(400);
  for (const query of [
    'page=0',
    'page=10001',
    'pageSize=0',
    'followerId=' + id,
  ])
    await api
      .get(following + '?' + query)
      .set('Authorization', bearer)
      .expect(400);
});
afterAll(async () => {
  await app?.close();
  process.env = previous;
});

it('exige JWT, valida entrada e usa identidade autenticada nas quatro rotas', async () => {
  const api = request(app.getHttpServer());
  const follow = path + id + '/follow';
  for (const call of [
    api.put(follow),
    api.delete(follow),
    api.get(path + id + '/followers'),
    api.get(path + 'me/following'),
  ])
    await call.expect(401);
  await api
    .put(follow)
    .set('Authorization', bearer)
    .send({ followerId: id })
    .expect(400);
  await api.put(follow).set('Authorization', bearer).expect(200);
  expect(actions.change).toHaveBeenCalledWith(actor, id, true);
  await api.delete(follow).set('Authorization', bearer).expect(200);
  expect(actions.change).toHaveBeenCalledWith(actor, id, false);
  await api
    .get(path + id + '/followers?pageSize=51')
    .set('Authorization', bearer)
    .expect(400);
  await api
    .get(path + id + '/followers')
    .set('Authorization', bearer)
    .expect(200);
  await api
    .get(path + 'me/following?page=2')
    .set('Authorization', bearer)
    .expect(200);
  expect(actions.following).toHaveBeenCalledWith(
    actor,
    expect.objectContaining({ page: 2, pageSize: 10 }),
  );
});
