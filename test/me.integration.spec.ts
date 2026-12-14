import 'reflect-metadata';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import testDatabaseUrl from '../scripts/test-database-url.cjs';
import { Environment } from '../src/config/environment';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/database/prisma.service';

it('consulta o cadastro atual por HTTP e rejeita o mesmo JWT após a remoção da conta', async () => {
  const database = testDatabaseUrl(process.env.TEST_DATABASE_URL);
  const prisma = new PrismaService(
    new ConfigService<Environment, true>({ DATABASE_URL: database }),
  );
  const previousEnv = process.env;
  const email = randomUUID() + '@example.org';
  const password = randomBytes(24).toString('hex');
  const rollback = new Error('Fim do cenário de teste');
  try {
    process.env = {
      ...previousEnv,
      NODE_ENV: 'test',
      DATABASE_URL: database,
      JWT_SECRET: randomBytes(32).toString('hex'),
    };
    const { AppModule } = await import('../src/app.module.js');
    await expect(
      prisma.$transaction(async (tx) => {
        const fixture = await Test.createTestingModule({ imports: [AppModule] })
          .overrideProvider(PrismaService)
          .useValue({ user: tx.user })
          .compile();
        const app = fixture.createNestApplication();
        try {
          configureApp(app);
          await app.init();
          const api = request(app.getHttpServer());
          const { body: user } = await api
            .post('/api/v1/auth/register')
            .send({ name: 'Ana', email, password })
            .expect(201);
          const { body: login } = await api
            .post('/api/v1/auth/login')
            .send({ email, password })
            .expect(200);
          const me = () =>
            api
              .get('/api/v1/auth/me')
              .set('Authorization', 'Bearer ' + login.accessToken);
          await me().expect(200, {
            id: user.id,
            name: 'Ana',
            email,
            role: 'PLAYER',
          });
          await tx.user.delete({ where: { id: user.id, email } });
          await me().expect(401, { statusCode: 401, message: 'Unauthorized' });
        } finally {
          await app.close();
        }
        throw rollback;
      }),
    ).rejects.toBe(rollback);
    expect(await prisma.user.count({ where: { email } })).toBe(0);
  } finally {
    process.env = previousEnv;
    await prisma.$disconnect();
  }
});
