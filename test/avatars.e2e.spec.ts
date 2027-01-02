import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { randomBytes, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/database/prisma.service';
import { CLOUDINARY_STORAGE } from '../src/infrastructure/storage/cloudinary.provider';
const actor = randomUUID(),
  path = '/api/v1/users/me/avatar',
  secret = randomBytes(32).toString('hex');
const bearer =
  'Bearer ' +
  new JwtService({ secret }).sign({ sub: actor }, { expiresIn: 900 });
const user = {
  id: actor,
  sessionVersion: 0,
  role: 'PLAYER',
  avatarUrl: null,
  avatarPublicId: null,
};
const db = {
  user: {
    findUnique: jest.fn(async () => user),
    updateMany: jest.fn(async ({ data }) => {
      Object.assign(user, data);
      return { count: 1 };
    }),
  },
};
const cloud = {
  upload: jest.fn().mockResolvedValue('https://example.test/avatar.webp'),
  delete: jest.fn(),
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
    .useValue(db)
    .overrideProvider(CLOUDINARY_STORAGE)
    .useValue(cloud)
    .compile();
  app = fixture.createNestApplication();
  configureApp(app);
  await app.init();
});
afterAll(async () => {
  await app?.close();
  process.env = previous;
});
const api = () => request(app.getHttpServer());
it.each(['PLAYER', 'DEVELOPER'])(
  'permite carregar e remover foto da conta %s',
  async (role) => {
    user.role = role;
    const png = await sharp({
      create: { width: 5, height: 5, channels: 3, background: 'blue' },
    })
      .png()
      .toBuffer();
    await api()
      .put(path)
      .set('Authorization', bearer)
      .attach('photo', png, 'foto.png')
      .expect(200, { avatarUrl: 'https://example.test/avatar.webp' });
    await api()
      .get(path)
      .set('Authorization', bearer)
      .expect(200, { avatarUrl: 'https://example.test/avatar.webp' });
    await api()
      .delete(path)
      .set('Authorization', bearer)
      .expect(200, { avatarUrl: null });
  },
);
it('exige JWT e rejeita campos extras, conteúdo inválido e excesso de tamanho', async () => {
  await api().put(path).expect(401);
  await api().delete(path).expect(401);
  await api().get(path).expect(401);
  await api()
    .put(path)
    .set('Authorization', bearer)
    .send({ avatarPublicId: 'alheio' })
    .expect(400);
  await api()
    .delete(path)
    .set('Authorization', bearer)
    .send({ avatarPublicId: 'alheio' })
    .expect(400);
  await api()
    .put(path)
    .set('Authorization', bearer)
    .field('publicId', 'alheio')
    .expect(400);
  await api()
    .put(path)
    .set('Authorization', bearer)
    .attach('photo', Buffer.from('bad'), 'falso.png')
    .expect(415);
  await api()
    .put(path)
    .set('Authorization', bearer)
    .attach('photo', Buffer.alloc(2 * 1024 * 1024 + 1), 'grande.png')
    .expect(413);
});

it('não armazena em cache e rejeita JWT inválido ou expirado', async () => {
  await api()
    .get(path)
    .set('Authorization', bearer)
    .expect('Cache-Control', 'no-store')
    .expect(200, { avatarUrl: null });
  const expired = new JwtService({ secret }).sign(
    { sub: actor, iat: Math.floor(Date.now() / 1000) - 901 },
    { expiresIn: 900 },
  );
  for (const token of ['inválido', expired])
    await api()
      .get(path)
      .set('Authorization', 'Bearer ' + token)
      .expect(401);
  db.user.findUnique.mockResolvedValueOnce(null as unknown as typeof user);
  await api().get(path).set('Authorization', bearer).expect(401);
});

it('limita uploads antes de processar a imagem', async () => {
  const uploads = cloud.upload.mock.calls.length;
  let blocked = false;
  for (let attempt = 0; attempt < 11; attempt++) {
    const response = await api().put(path).set('Authorization', bearer);
    if (response.status === 429) {
      blocked = true;
      break;
    }
    expect(response.status).toBe(400);
  }
  expect(blocked).toBe(true);
  expect(cloud.upload).toHaveBeenCalledTimes(uploads);
});
