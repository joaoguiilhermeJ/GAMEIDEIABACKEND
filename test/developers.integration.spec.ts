import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import testDatabaseUrl from '../scripts/test-database-url.cjs';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/database/prisma.service';

const me = '/api/v1/developers/me';
const create = '/api/v1/developers/profile';

it('promove uma única vez, isola perfis e reverte a promoção se a criação falhar', async () => {
  const database = testDatabaseUrl(process.env.TEST_DATABASE_URL);
  const previousEnv = process.env;
  const emails = [randomUUID() + '@example.org', randomUUID() + '@example.org'];
  const ids: string[] = [];
  try {
    process.env = {
      ...previousEnv,
      NODE_ENV: 'test',
      DATABASE_URL: database,
      JWT_SECRET: randomBytes(32).toString('hex'),
    };
    const { AppModule } = await import('../src/app.module.js');
    const fixture = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const app = fixture.createNestApplication();
    try {
      configureApp(app);
      await app.init();
      const prisma = app.get(PrismaService);
      const api = request(app.getHttpServer());
      async function register(email: string) {
        const password = randomBytes(24).toString('hex');
        const { body: user } = await api
          .post('/api/v1/auth/register')
          .send({ name: 'Ana', email, password })
          .expect(201);
        ids.push(user.id);
        expect(user.role).toBe('PLAYER');
        const { body: login } = await api
          .post('/api/v1/auth/login')
          .send({ email, password })
          .expect(200);
        return {
          id: user.id as string,
          Authorization: 'Bearer ' + login.accessToken,
        };
      }
      try {
        const owner = await register(emails[0]);
        const other = await register(emails[1]);
        const post = () =>
          api
            .post(create)
            .set('Authorization', owner.Authorization)
            .send({ bio: 'Estúdio' });
        const responses = await Promise.all([post(), post()]);
        expect(responses.map(({ status }) => status).sort()).toEqual([
          201, 409,
        ]);
        const profile = { bio: 'Estúdio', websiteUrl: null, avatarUrl: null };
        expect(
          await prisma.developerProfile.findMany({
            where: { userId: owner.id },
          }),
        ).toEqual([{ userId: owner.id, ...profile }]);
        expect(
          await prisma.user.findUniqueOrThrow({
            where: { id: owner.id },
            select: { role: true },
          }),
        ).toEqual({ role: 'DEVELOPER' });
        await api
          .get('/api/v1/auth/me')
          .set('Authorization', owner.Authorization)
          .expect(200, {
            id: owner.id,
            email: emails[0],
            name: 'Ana',
            role: 'DEVELOPER',
          });
        await api
          .get(me)
          .set('Authorization', owner.Authorization)
          .expect(200, profile);
        const websiteUrl = 'https://example.org';
        await api
          .patch(me)
          .set('Authorization', owner.Authorization)
          .send({ websiteUrl })
          .expect(200, { ...profile, websiteUrl });
        await post().expect(409);

        const editAsOther = () =>
          api
            .patch(me)
            .query({ userId: owner.id })
            .set('Authorization', other.Authorization)
            .send({ bio: 'Outro' });
        await api
          .get(me)
          .query({ userId: owner.id })
          .set('Authorization', other.Authorization)
          .expect(404);
        await editAsOther().expect(404);

        // Força P2002 após o UPDATE da conta PLAYER para provar o rollback no banco.
        const where = { userId: other.id };
        await prisma.developerProfile.create({ data: where });
        const promoteOther = () =>
          api.post(create).set('Authorization', other.Authorization).send({});
        await promoteOther().expect(409);
        expect(
          await prisma.user.findUniqueOrThrow({
            where: { id: other.id },
            select: { role: true },
          }),
        ).toEqual({ role: 'PLAYER' });
        await prisma.developerProfile.delete({ where });
        await promoteOther().expect(201, {
          bio: null,
          websiteUrl: null,
          avatarUrl: null,
        });
        await editAsOther().expect(200, {
          bio: 'Outro',
          websiteUrl: null,
          avatarUrl: null,
        });
        await api
          .get(me)
          .set('Authorization', owner.Authorization)
          .expect(200, { ...profile, websiteUrl });
      } finally {
        const where = { email: { in: emails } };
        await prisma.user.deleteMany({ where });
        expect(await prisma.user.count({ where })).toBe(0);
        expect(
          await prisma.developerProfile.count({
            where: { userId: { in: ids } },
          }),
        ).toBe(0);
      }
    } finally {
      await app.close();
    }
  } finally {
    process.env = previousEnv;
  }
}, 20000);
