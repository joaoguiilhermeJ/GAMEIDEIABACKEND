import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/database/prisma.service';

const developerProfile = {
  findMany: jest.fn().mockResolvedValue([]),
  count: jest.fn().mockResolvedValue(0),
  findUnique: jest.fn(),
};
const id = randomUUID();
const user = {
  id,
  name: 'Public',
  avatarUrl: null,
  createdAt: new Date('2026-01-01'),
};
const profile = {
  user,
  bio: null,
  websiteUrl: null,
  avatarUrl: null,
  _count: { followers: 0, games: 0 },
};
const previousEnv = process.env;
let app: INestApplication;
beforeAll(async () => {
  process.env = {
    ...previousEnv,
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://127.0.0.1:1/spaw_unused',
    JWT_SECRET: 'test-secret-with-at-least-thirty-two-bytes',
  };
  const { AppModule } = await import('../src/app.module.js');
  const fixture = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue({
      developerProfile,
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

it('lista e consulta publicamente sem autenticação e mantém rotas privadas protegidas', async () => {
  await request(app.getHttpServer())
    .get('/api/v1/developers')
    .expect(200, {
      items: [],
      pagination: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 },
    });
  developerProfile.findUnique.mockResolvedValueOnce(profile);
  const result = await request(app.getHttpServer())
    .get('/api/v1/developers/' + id)
    .expect(200);
  expect(result.body).toEqual({
    ...user,
    createdAt: user.createdAt.toISOString(),
    bio: null,
    websiteUrl: null,
    studioLogoUrl: null,
    followers: 0,
    games: 0,
  });
  await request(app.getHttpServer()).get('/api/v1/developers/me').expect(401);
  await request(app.getHttpServer())
    .get('/api/v1/developers/me/following')
    .expect(401);
  await request(app.getHttpServer())
    .get('/api/v1/developers/' + id + '/followers')
    .expect(401);
});

it.each([
  '?page=0',
  '?pageSize=51',
  '?sort=name',
  '?q=',
  '?email=x',
  '?q=a&q=b',
])('rejeita consulta inválida %s', async (query) => {
  await request(app.getHttpServer())
    .get('/api/v1/developers' + query)
    .expect(400);
});

it('distingue UUID inválido de perfil ausente', async () => {
  await request(app.getHttpServer())
    .get('/api/v1/developers/invalid')
    .expect(400);
  developerProfile.findUnique.mockResolvedValueOnce(null);
  await request(app.getHttpServer())
    .get('/api/v1/developers/' + id)
    .expect(404);
});
