import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../src/configure-app';

describe('API HTTP', () => {
  let app: INestApplication;
  const previousEnv = process.env;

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
    }).compile();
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

  it('autoriza apenas origens configuradas', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'https://app.example')
      .expect('Access-Control-Allow-Origin', 'https://app.example');
    const response = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'https://other.example');
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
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
});
