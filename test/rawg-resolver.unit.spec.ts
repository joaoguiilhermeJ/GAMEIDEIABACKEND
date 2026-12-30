import { ConfigService } from '@nestjs/config';
import { Environment } from '../src/config/environment';
import { PrismaService } from '../src/database/prisma.service';
import { RawgClient } from '../src/modules/games/rawg.client';
import { RawgResolver } from '../src/modules/games/rawg.resolver';

const game = {
  findUnique: jest.fn(),
  createMany: jest.fn(),
  findUniqueOrThrow: jest.fn(),
};
const client = new RawgClient(
  new ConfigService<Environment, true>({
    RAWG_API_KEY: 'synthetic-rawg-secret',
  }),
);
const resolver = new RawgResolver({ game } as unknown as PrismaService, client);
const row = {
  id: 'uuid',
  genre: 'Não informado',
  name: 'Game',
  imageUrl: null,
};

beforeEach(() => {
  jest.resetAllMocks();
  jest.spyOn(global, 'fetch').mockRejectedValue(new Error('sem rede'));
});
afterEach(() => {
  jest.restoreAllMocks();
});

it.each([
  '',
  '-1',
  '0',
  '01',
  '1e3',
  '2?key=a',
  ' 2',
  '1.2',
  '9007199254740992',
])('rejeita ID inválido %s', async (id) => {
  await expect(resolver.resolve(id)).rejects.toMatchObject({ status: 400 });
  expect(game.findUnique).not.toHaveBeenCalled();
  expect(fetch).not.toHaveBeenCalled();
});

it('reutiliza a referência sem depender da rede', async () => {
  game.findUnique.mockResolvedValue(row);
  await expect(resolver.resolve('12')).resolves.toEqual({
    ...row,
    externalId: '12',
    externalSource: 'RAWG',
    attributionUrl: 'https://rawg.io/',
  });
  expect(fetch).not.toHaveBeenCalled();
});

it('compartilha consultas simultâneas e atribui gênero antes de gravar', async () => {
  jest
    .mocked(fetch)
    .mockResolvedValue(Response.json({ id: 12, name: ' Game ', genres: null }));
  game.findUniqueOrThrow.mockResolvedValue(row);
  const values = await Promise.all([
    resolver.resolve('12'),
    resolver.resolve('12'),
  ]);
  expect(values[0]).toEqual(values[1]);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(String(jest.mocked(fetch).mock.calls[0][0])).toMatch(
    /^https:\/\/api\.rawg\.io\/api\/games\/12\?/,
  );
  expect(game.createMany).toHaveBeenCalledWith({
    data: {
      externalId: '12',
      externalSource: 'RAWG',
      name: 'Game',
      genre: 'Não informado',
      imageUrl: null,
    },
    skipDuplicates: true,
  });
});

it.each([
  [404, new Response(null, { status: 404 })],
  [502, Response.json({ id: 13, name: 'Outro' })],
  [503, new Response(null, { status: 429 })],
  [503, new Response(null, { status: 500 })],
] as const)(
  'rejeita com %i sem persistir e permite nova tentativa',
  async (status, response) => {
    jest.mocked(fetch).mockResolvedValueOnce(response);
    await expect(resolver.resolve('12')).rejects.toMatchObject({ status });
    expect(game.createMany).not.toHaveBeenCalled();
    await expect(resolver.resolve('12')).rejects.toMatchObject({ status: 502 });
    expect(fetch).toHaveBeenCalledTimes(2);
  },
);

it.each([{ name: 'a\u0000b' }, { genres: [{ name: 'x\ud800' }] }])(
  'rejeita texto impróprio para persistência',
  async (fields) => {
    jest
      .mocked(fetch)
      .mockResolvedValue(Response.json({ id: 12, name: 'Game', ...fields }));
    await expect(resolver.resolve('12')).rejects.toMatchObject({ status: 502 });
    expect(game.createMany).not.toHaveBeenCalled();
  },
);
