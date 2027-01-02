import 'reflect-metadata';
import { INestApplication, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/database/prisma.service';
import { PasswordService } from '../src/modules/auth/password.service';

const path = '/api/v1/auth/login';
const secret = randomBytes(32).toString('hex');
const input = {
  email: ' ANA@EXAMPLE.ORG ',
  password: ' frase de teste com espaços ',
};
const findUnique = jest.fn();
const user = { id: randomUUID(), passwordHash: '', sessionVersion: 0 };

describe('POST /api/v1/auth/login', () => {
  let app: INestApplication;
  const previousEnv = process.env;
  beforeAll(async () => {
    user.passwordHash = await new PasswordService().hash(input.password);
    process.env = {
      ...previousEnv,
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://127.0.0.1:1/spaw_unused',
      JWT_SECRET: secret,
    };
  });
  // Cada aplicação recebe seu próprio contador de tentativas.
  beforeEach(async () => {
    const { AppModule } = await import('../src/app.module.js');
    const fixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({ user: { findUnique } })
      .compile();
    app = fixture.createNestApplication();
    configureApp(app);
    await app.init();
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    findUnique.mockReset();
    await app?.close();
  });
  afterAll(() => {
    process.env = previousEnv;
  });

  it('assina com HS256, usa sub e expira em 900 segundos sem expor outros dados', async () => {
    findUnique.mockResolvedValueOnce(user);
    const log = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => {});
    const start = Math.floor(Date.now() / 1000);
    const { body } = await request(app.getHttpServer())
      .post(path)
      .send(input)
      .expect('Cache-Control', 'no-store')
      .expect(200);
    expect(log).not.toHaveBeenCalled();
    expect(findUnique).toHaveBeenCalledWith({
      where: { email: 'ana@example.org' },
      select: { id: true, passwordHash: true, sessionVersion: true },
    });
    expect(Object.keys(body).sort()).toEqual([
      'accessToken',
      'expiresIn',
      'tokenType',
    ]);
    expect(body.tokenType).toBe('Bearer');
    expect(body.expiresIn).toBe(900);
    const jwt = new JwtService({
      secret,
      verifyOptions: { algorithms: ['HS256'] },
    });
    const claims = jwt.verify<{ sub: string; iat: number; exp: number }>(
      body.accessToken,
    );
    expect(Object.keys(claims).sort()).toEqual(['exp', 'iat', 'sub', 'sv']);
    expect(claims.sub).toBe(user.id);
    expect(claims.iat).toBeGreaterThanOrEqual(start);
    expect(claims.iat).toBeLessThanOrEqual(Math.floor(Date.now() / 1000));
    expect(claims.exp - claims.iat).toBe(900);
    expect(() =>
      jwt.verify(body.accessToken, { clockTimestamp: claims.exp }),
    ).toThrow('jwt expired');
    expect(() =>
      jwt.verify(body.accessToken, { secret: randomBytes(32) }),
    ).toThrow('invalid signature');
  });

  it('retorna o mesmo 401 para senha incorreta e conta inexistente', async () => {
    findUnique.mockResolvedValueOnce(user).mockResolvedValueOnce(null);
    const verify = jest.spyOn(app.get(PasswordService), 'verify');
    for (const email of [input.email, 'ausente@example.org']) {
      await request(app.getHttpServer())
        .post(path)
        .send({ email, password: 'errada' })
        .expect(401, { statusCode: 401, message: 'Unauthorized' });
    }
    expect(verify).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['email', undefined],
    ['email', 'inválido'],
    ['email', 'a\ud800@example.org'],
    ['email', ['ana@example.org']],
    ['password', undefined],
    ['password', ''],
    ['password', '   '],
    ['password', 'a'.repeat(129)],
    ['password', 'a\ud800'],
    ['password', 123],
    ['role', 'DEVELOPER'],
    ['passwordHash', 'indevido'],
  ] as const)(
    'rejeita %s inválido ou extra antes de consultar o banco (caso %#)',
    async (field, value) => {
      const { body } = await request(app.getHttpServer())
        .post(path)
        .send({ ...input, [field]: value })
        .expect(400);
      expect(body.details[field]).toBeDefined();
      expect(JSON.stringify(body).includes(input.password)).toBe(false);
      expect(findUnique).not.toHaveBeenCalled();
    },
  );

  it('omite detalhes de falha do banco na resposta e nos logs', async () => {
    const log = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    findUnique.mockRejectedValueOnce(new Error('erro privado do banco'));
    await request(app.getHttpServer())
      .post(path)
      .send(input)
      .expect(500, { statusCode: 500, message: 'Internal Server Error' });
    expect(log.mock.calls).toEqual([['Falha HTTP 500']]);
  });

  it('bloqueia a 11ª tentativa antes de consultar o banco', async () => {
    findUnique.mockResolvedValue(null);
    jest.spyOn(app.get(PasswordService), 'verify').mockResolvedValue(false);
    for (let i = 0; i < 10; i++) {
      await request(app.getHttpServer())
        .post(path)
        .send(input)
        .expect('X-RateLimit-Limit', '10')
        .expect(401);
    }
    await request(app.getHttpServer()).post(path).send(input).expect(429);
    expect(findUnique).toHaveBeenCalledTimes(10);
  });
});
