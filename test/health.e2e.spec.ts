import 'reflect-metadata';
import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/database/prisma.service';

describe('API HTTP', () => {
  let app: INestApplication;
  const previousEnv = process.env;
  const query = jest.fn();

  beforeAll(async () => {
    process.env = {
      ...previousEnv,
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://127.0.0.1:1/spaw_unused',
      JWT_SECRET: 'http-test-secret-with-at-least-32-bytes',
      CORS_ORIGINS: 'https://app.example',
    };
    const { AppModule } = await import('../src/app.module.js');
    const fixture = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({ $queryRaw: query })
      .compile();
    app = fixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      process.env = previousEnv;
    }
  });

  it('expõe liveness sob o prefixo e aplica Helmet', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/health')
      .expect('X-Content-Type-Options', 'nosniff')
      .expect(200, { status: 'ok' });
  });

  it('formata 404 e mantém Swagger desabilitado em teste', async () => {
    for (const path of ['/health', '/api/v1/docs']) {
      await request(app.getHttpServer())
        .get(path)
        .expect(404, { statusCode: 404, message: 'Not Found' });
    }
  });

  it('readiness consulta o banco, não permite cache e sanitiza falhas', async () => {
    query.mockResolvedValueOnce([{ value: 1 }]);
    await request(app.getHttpServer())
      .get('/api/v1/health/ready')
      .expect('Cache-Control', 'no-store')
      .expect(200, { status: 'ok', database: 'up' });
    const log = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    try {
      query.mockRejectedValueOnce(new Error('private connection details'));
      await request(app.getHttpServer())
        .get('/api/v1/health/ready')
        .expect(503, { statusCode: 503, message: 'Service Unavailable' });
      expect(log.mock.calls).toEqual([['Falha HTTP 503']]);
    } finally {
      log.mockRestore();
    }
  });

  it('autoriza apenas origens configuradas', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'https://app.example')
      .expect('Access-Control-Allow-Origin', 'https://app.example');
    const response = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'https://other.example');
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
    await request(app.getHttpServer())
      .options('/api/v1/users/me/avatar')
      .set('Origin', 'https://app.example')
      .set('Access-Control-Request-Method', 'PUT')
      .set('Access-Control-Request-Headers', 'authorization,content-type')
      .expect(204)
      .expect('Access-Control-Allow-Origin', 'https://app.example')
      .expect('Access-Control-Allow-Headers', 'authorization,content-type');
  });

  it('limita requisições HTTP por cliente e rota', async () => {
    let response: request.Response | undefined;
    for (let attempt = 0; attempt <= 120; attempt++) {
      response = await request(app.getHttpServer()).get('/api/v1/health');
      if (response.status === 429) break;
    }
    expect(response?.body).toEqual({
      statusCode: 429,
      message: 'Too Many Requests',
    });
  });

  it('mantém readiness disponível após mais de 120 probes', async () => {
    query.mockResolvedValue([{ value: 1 }]);
    for (let attempt = 0; attempt < 125; attempt++) {
      await request(app.getHttpServer())
        .get('/api/v1/health/ready')
        .expect(200, { status: 'ok', database: 'up' });
    }
  });
});
