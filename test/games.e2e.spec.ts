import 'reflect-metadata';
import { INestApplication, Logger } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { validateEnvironment } from '../src/config/environment';
import { configureApp } from '../src/configure-app';
import { GamesModule } from '../src/modules/games/games.module';

const key = 'synthetic-rawg-secret';
const path = '/api/v1/games/search';
const game = { id: 22511, name: 'Minecraft' };

async function createApp(apiKey?: string) {
  const fixture = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        skipProcessEnv: true,
        validate: () =>
          validateEnvironment({
            NODE_ENV: 'test',
            DATABASE_URL: 'postgresql://localhost/spaw_unused',
            JWT_SECRET: 'http-test-secret-with-at-least-32-bytes',
            RAWG_API_KEY: apiKey,
          }),
      }),
      GamesModule,
    ],
  }).compile();
  const app = fixture.createNestApplication();
  configureApp(app);
  return app.init();
}

describe('GET /api/v1/games/search', () => {
  let app: INestApplication;
  beforeAll(async () => {
    app = await createApp(key);
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => {
    jest.spyOn(global, 'fetch').mockRejectedValue(new Error('network ' + key));
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    '',
    '?q=',
    '?q=%20',
    '?q=' + 'x'.repeat(101),
    '?q=a&q=b',
    '?q=x&url=https://example.org',
  ])('rejeita consulta inválida %s', async (query) => {
    await request(app.getHttpServer())
      .get(path + query)
      .expect(400);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('consulta destino fixo, codifica o termo e expõe somente o contrato público', async () => {
    const image = 'https://media.rawg.io/media/games/test.jpg';
    jest.mocked(fetch).mockResolvedValue(
      Response.json({
        count: 21,
        next: 'https://api.rawg.io/?key=' + key,
        results: [
          {
            ...game,
            background_image: image,
            genres: [{ name: 'Adventure' }, { name: 'Action' }],
            extra: true,
          },
        ],
      }),
    );
    await request(app.getHttpServer())
      .get(path)
      .query({ q: ' Minecraft &key=abc ' })
      .expect(200, {
        items: [
          {
            externalId: '22511',
            name: 'Minecraft',
            genre: 'Adventure',
            imageUrl: image,
            source: 'RAWG',
            attributionUrl: 'https://rawg.io/',
          },
        ],
        pagination: { page: 1, pageSize: 10, totalItems: 21, totalPages: 3 },
      });
    const [input, options] = jest.mocked(fetch).mock.calls[0];
    const url = new URL(String(input));
    expect(url.origin + url.pathname).toBe('https://api.rawg.io/api/games');
    expect(url.searchParams.getAll('key')).toEqual([key]);
    expect(url.searchParams.get('search')).toBe('Minecraft &key=abc');
    expect(url.searchParams.get('page_size')).toBe('10');
    expect(options?.redirect).toBe('error');
    expect(options?.signal).toBeDefined();
  });

  it('aceita resultado vazio', async () => {
    jest
      .mocked(fetch)
      .mockResolvedValue(Response.json({ count: 0, results: [] }));
    await request(app.getHttpServer())
      .get(path + '?q=x')
      .expect(200, {
        items: [],
        pagination: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 },
      });
  });

  it.each([
    [502, () => Promise.reject(new Error('network ' + key))],
    [504, () => Promise.reject(new DOMException(key, 'TimeoutError'))],
    [503, () => Promise.resolve(new Response(key, { status: 429 }))],
    [503, () => Promise.resolve(new Response(key, { status: 503 }))],
    [502, () => Promise.resolve(new Response(key, { status: 401 }))],
    [502, () => Promise.resolve(new Response('invalid ' + key))],
    [502, () => Promise.resolve(Response.json({ results: [game] }))],
    [
      502,
      () => Promise.resolve(Response.json({ count: 1, results: [{ id: 1 }] })),
    ],
    [
      502,
      () =>
        Promise.resolve(
          Response.json({ count: 1, results: [{ ...game, name: key }] }),
        ),
    ],
  ] as const)(
    'isola falha externa com HTTP %i sem vazar segredos',
    async (status, response) => {
      jest.mocked(fetch).mockImplementation(response);
      const result = await request(app.getHttpServer())
        .get(path + '?q=x')
        .expect(status);
      expect(result.text).not.toContain(key);
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        'Falha HTTP ' + status,
      );
      expect(
        JSON.stringify(jest.mocked(Logger.prototype.error).mock.calls),
      ).not.toContain(key);
    },
  );

  it('inicia sem chave e recusa a pesquisa sem usar a rede', async () => {
    const disabled = await createApp();
    try {
      await request(disabled.getHttpServer())
        .get(path + '?q=x')
        .expect(503);
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      await disabled.close();
    }
  });
});
