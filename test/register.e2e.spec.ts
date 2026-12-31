import 'reflect-metadata';
import {
  INestApplication,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/database/prisma.service';
import { Prisma } from '../src/generated/prisma/client';
import { PasswordService } from '../src/modules/auth/password.service';

const path = '/api/v1/auth/register';
const input = {
  name: ' Ana ',
  email: ' ANA@EXAMPLE.ORG ',
  password: 'uma frase de teste',
};
const create = jest.fn();
const hash = jest.fn().mockResolvedValue('resultado sintético');

describe('POST /api/v1/auth/register', () => {
  let app: INestApplication;
  const previousEnv = process.env;
  beforeAll(async () => {
    process.env = {
      ...previousEnv,
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://127.0.0.1:1/spaw_unused',
      JWT_SECRET: 'http-test-secret-with-at-least-32-bytes',
    };
  });
  beforeEach(async () => {
    const { AppModule } = await import('../src/app.module.js');
    const fixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({ user: { create } })
      .overrideProvider(PasswordService)
      .useValue({ hash })
      .compile();
    app = fixture.createNestApplication();
    configureApp(app);
    await app.init();
    // A inicialização de login prepara seu hash sintético antes de cada caso.
    hash.mockClear();
  });
  afterAll(async () => {
    process.env = previousEnv;
  });
  afterEach(async () => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
    await app?.close();
  });

  it('cria PLAYER sem expor senha, hash ou token e aplica a cota de cadastro', async () => {
    const user = {
      id: 'id',
      name: 'Ana',
      email: 'ana@example.org',
      role: 'PLAYER',
    };
    create.mockResolvedValueOnce({ ...user, passwordHash: 'privado' });
    await request(app.getHttpServer())
      .post(path)
      .send(input)
      .expect('X-RateLimit-Limit', '10')
      .expect(201, user);
  });

  it('limita cadastros por IP sem processar hashes de entradas inválidas', async () => {
    for (let attempt = 0; attempt < 10; attempt++) {
      await request(app.getHttpServer()).post(path).send({}).expect(400);
    }
    await request(app.getHttpServer()).post(path).send(input).expect(429);
    expect(hash).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
  });

  it('retorna 503 sanitizado quando a capacidade de Argon2 está ocupada', async () => {
    const log = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    hash.mockRejectedValueOnce(
      new ServiceUnavailableException('private capacity details'),
    );
    await request(app.getHttpServer())
      .post(path)
      .send(input)
      .expect(503, { statusCode: 503, message: 'Service Unavailable' });
    expect(create).not.toHaveBeenCalled();
    expect(log.mock.calls).toEqual([['Falha HTTP 503']]);
  });

  it.each([
    ['name', undefined],
    ['name', '   '],
    ['name', 123],
    ['name', 'a'.repeat(101)],
    ['email', undefined],
    ['email', 'inválido'],
    ['email', 'a\ud800@example.org'],
    ['email', ['ana@example.org']],
    ['password', undefined],
    ['password', 'a'.repeat(14)],
    ['password', 'uma frase de teste\ud800'],
    ['password', ' '.repeat(15)],
    ['password', 'a'.repeat(129)],
    ['password', null],
    ['role', 'DEVELOPER'],
    ['passwordHash', 'indevido'],
  ] as const)(
    'rejeita campo %s inválido ou proibido (caso %#)',
    async (field, value) => {
      const response = await request(app.getHttpServer())
        .post(path)
        .send({ ...input, [field]: value })
        .expect(400);
      expect(response.body.details[field]).toBeDefined();
      expect(hash).not.toHaveBeenCalled();
      expect(create).not.toHaveBeenCalled();
    },
  );

  it('converte violação de unicidade em conflito', async () => {
    create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('privado', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    await request(app.getHttpServer())
      .post(path)
      .send(input)
      .expect(409, { statusCode: 409, message: 'Conflict' });
  });

  it('omite detalhes de falha de persistência na resposta e nos logs', async () => {
    const log = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    create.mockRejectedValueOnce(new Error('falha privada de persistência'));
    await request(app.getHttpServer())
      .post(path)
      .send(input)
      .expect(500, { statusCode: 500, message: 'Internal Server Error' });
    expect(log.mock.calls).toEqual([['Falha HTTP 500']]);
  });
});
