import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/database/prisma.service';
import { validateEnvironment } from '../src/config/environment';

it('ignora IPs forjados sem proxy confiável e usa o salto não confiável mais próximo', async () => {
  const previousEnv = process.env;
  try {
    for (const trusted of ['', '127.0.0.1/32,::1/128']) {
      process.env = {
        ...previousEnv,
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://127.0.0.1:1/spaw_unused',
        JWT_SECRET: 'test-secret-with-at-least-thirty-two-bytes',
        TRUST_PROXY_CIDRS: trusted,
      };
      const { AppModule } = await import('../src/app.module.js');
      const fixture = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(ConfigService)
        .useValue(new ConfigService(validateEnvironment(process.env)))
        .overrideProvider(PrismaService)
        .useValue({})
        .compile();
      const app: INestApplication = fixture.createNestApplication();
      try {
        configureApp(app);
        await app.init();
        for (let n = 1; n <= 10; n++) {
          await request(app.getHttpServer())
            .post('/api/v1/auth/login')
            .set('X-Forwarded-For', `203.0.113.${n}, 198.51.100.10`)
            .send({})
            .expect(400);
        }
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .set('X-Forwarded-For', '203.0.113.100, 198.51.100.10')
          .send({})
          .expect(429);
        await request(app.getHttpServer())
          .post('/api/v1/auth/login')
          .set('X-Forwarded-For', '203.0.113.100, 198.51.100.11')
          .send({})
          .expect(trusted ? 400 : 429);
      } finally {
        await app.close();
      }
    }
  } finally {
    process.env = previousEnv;
  }
});
