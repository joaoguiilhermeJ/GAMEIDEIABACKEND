import 'reflect-metadata';
import { INestApplication, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { configureApp } from '../src/configure-app';
import { PrismaService } from '../src/database/prisma.service';

const path = '/api/v1/auth/me';
const user = {
  id: randomUUID(),
  name: 'Ana',
  email: 'ana@example.org',
  role: 'DEVELOPER',
};
const secret = randomBytes(32).toString('hex');
const jwt = new JwtService({ secret, signOptions: { expiresIn: 900 } });
const claims = { sub: user.id };
const token = jwt.sign(claims);
const bearer = 'Bearer ' + token;
const findUnique = jest.fn();

describe('GET /api/v1/auth/me', () => {
  let app: INestApplication;
  const previousEnv = process.env;
  beforeAll(async () => {
    process.env = {
      ...previousEnv,
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://127.0.0.1:1/spaw_unused',
      JWT_SECRET: secret,
    };
    const { AppModule } = await import('../src/app.module.js');
    const fixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue({ user: { findUnique } })
      .compile();
    app = fixture.createNestApplication();
    configureApp(app);
    await app.init();
  });
  afterEach(() => {
    findUnique.mockReset();
    jest.restoreAllMocks();
  });
  afterAll(async () => {
    await app?.close();
    process.env = previousEnv;
  });

  it('consulta a sessão assinada e retorna somente os quatro campos públicos', async () => {
    findUnique.mockResolvedValueOnce({ ...user, sessionVersion: 0 });
    const other = randomUUID();
    await request(app.getHttpServer())
      .get(path)
      .set('Authorization', bearer)
      .set('X-User-Id', other)
      .query({ id: other })
      .send({ sub: other })
      .expect('Cache-Control', 'no-store')
      .expect(200, user);
    expect(findUnique).toHaveBeenCalledTimes(1);
    expect(findUnique).toHaveBeenCalledWith({
      where: { id: user.id },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        sessionVersion: true,
      },
    });
  });

  it.each([
    ['ausente', undefined],
    ['sem token', 'Bearer'],
    ['esquema incorreto', 'Basic ' + token],
    ['token malformado', 'Bearer abc'],
    ['tokens concatenados', bearer + ', ' + bearer],
    ['campos Authorization duplicados', [bearer, bearer]],
    [
      'assinatura alterada',
      bearer.slice(0, bearer.lastIndexOf('.') + 1) + 'abc',
    ],
    [
      'segredo diferente',
      'Bearer ' + jwt.sign(claims, { secret: randomBytes(32) }),
    ],
    [
      'expirado',
      'Bearer ' +
        jwt.sign({ ...claims, iat: Math.floor(Date.now() / 1000) - 901 }),
    ],
    ['sem assinatura', 'Bearer ' + jwt.sign(claims, { algorithm: 'none' })],
    ['HS384', 'Bearer ' + jwt.sign(claims, { algorithm: 'HS384' })],
    ['sub ausente', 'Bearer ' + jwt.sign({})],
    ['sub inválido', 'Bearer ' + jwt.sign({ sub: 'invalido' })],
  ] satisfies [string, string | string[] | undefined][])(
    'retorna 401 antes de consultar o banco para %s',
    async (_, authorization) => {
      const query = request(app.getHttpServer()).get(path);
      if (authorization) query.set({ Authorization: authorization });
      await query.expect(401, { statusCode: 401, message: 'Unauthorized' });
      expect(findUnique).not.toHaveBeenCalled();
    },
  );

  it('rejeita um token válido sem conta correspondente', async () => {
    findUnique.mockResolvedValueOnce(null);
    await request(app.getHttpServer())
      .get(path)
      .set('Authorization', bearer)
      .expect(401, { statusCode: 401, message: 'Unauthorized' });
    expect(findUnique).toHaveBeenCalledTimes(1);
  });

  it('preserva o erro 500 sem expor token ou detalhes da falha', async () => {
    const log = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => {});
    findUnique.mockRejectedValueOnce(new Error('falha privada'));
    await request(app.getHttpServer())
      .get(path)
      .set('Authorization', bearer)
      .expect(500, { statusCode: 500, message: 'Internal Server Error' });
    expect(log.mock.calls).toEqual([['Falha HTTP 500']]);
  });
});
