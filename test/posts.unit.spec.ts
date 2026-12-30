import { PrismaService } from '../src/database/prisma.service';
import { Prisma } from '../src/generated/prisma/client';
import { RawgResolver } from '../src/modules/games/rawg.resolver';
import { PostsService } from '../src/modules/posts/posts.service';

const row = { game: null, _count: { likes: 1, comments: 2 } };
const post = {
  create: jest.fn().mockResolvedValue(row),
  update: jest.fn().mockResolvedValue(row),
  findUnique: jest.fn(),
  deleteMany: jest.fn(),
  findMany: jest.fn().mockResolvedValue([]),
  count: jest.fn().mockResolvedValue(2),
};
const rawg = { resolve: jest.fn().mockResolvedValue({ id: 'external' }) };
const db = {
  post,
  game: { findUnique: jest.fn() },
  $transaction: (queries: unknown[]) => Promise.all(queries),
};
const service = new PostsService(
  db as unknown as PrismaService,
  rawg as unknown as RawgResolver,
);
const base = { title: 'Title', content: 'Text', category: 'IDEA' as const };
beforeEach(() => jest.clearAllMocks());
it('exige gênero para ideia isolada e jogo para atualização ou reclamação', async () => {
  for (const category of ['IDEA', 'UPDATE', 'COMPLAINT'] as const)
    await expect(
      service.create('a', { ...base, category }),
    ).rejects.toMatchObject({ status: 400 });
  await expect(
    service.create('a', { ...base, genre: 'RPG' }),
  ).resolves.toMatchObject({ likes: 1, commentsCount: 2 });
});
it('resolve apenas o identificador e deriva gênero do jogo', async () => {
  const externalGame = { source: 'RAWG' as const, externalId: '1' };
  await expect(
    service.create('a', { ...base, externalGame, genre: 'falso' }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    service.create('a', { ...base, externalGame, gameId: 'b' }),
  ).rejects.toMatchObject({ status: 400 });
  expect(rawg.resolve).not.toHaveBeenCalled();
  await service.create('a', { ...base, category: 'COMPLAINT', externalGame });
  expect(rawg.resolve).toHaveBeenCalledWith('1');
  expect(post.create).toHaveBeenCalledWith(
    expect.objectContaining({
      data: expect.objectContaining({ gameId: 'external', genre: null }),
    }),
  );
});
it('nega edição alheia antes de acessar RAWG e restringe exclusão ao autor', async () => {
  post.findUnique.mockResolvedValue({ authorId: 'b' });
  post.deleteMany.mockResolvedValue({ count: 0 });
  await expect(
    service.update('id', 'a', {
      externalGame: { source: 'RAWG', externalId: '5' },
    }),
  ).rejects.toMatchObject({ status: 403 });
  expect(rawg.resolve).not.toHaveBeenCalled();
  await expect(service.remove('id', 'a')).rejects.toMatchObject({
    status: 403,
  });
  expect(post.deleteMany).toHaveBeenCalledWith({
    where: { id: 'id', authorId: 'a' },
  });
});
it('muda jogo para ideia com gênero e protege o estado observado', async () => {
  const previous = {
    category: 'UPDATE',
    gameId: 'game',
    genre: null,
    authorId: 'a',
  };
  post.findUnique.mockResolvedValue(previous);
  await service.update('id', 'a', {
    category: 'IDEA',
    gameId: null,
    genre: 'Puzzle',
  });
  expect(post.update).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { ...previous, id: 'id' },
      data: expect.objectContaining({
        category: 'IDEA',
        gameId: null,
        genre: 'Puzzle',
      }),
    }),
  );
});
it('filtra o feed por autor, categoria, jogo e gênero efetivo com desempate', async () => {
  await service.list(
    {
      page: 2,
      pageSize: 4,
      category: 'UPDATE',
      gameId: 'id',
      genre: 'RPG',
      sort: 'popular',
    },
    'a',
  );
  expect(post.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      skip: 4,
      take: 4,
      orderBy: [
        { likes: { _count: 'desc' } },
        { createdAt: 'desc' },
        { id: 'desc' },
      ],
      where: {
        category: 'UPDATE',
        gameId: 'id',
        authorId: 'a',
        OR: [
          { genre: { equals: 'RPG', mode: 'insensitive' } },
          { game: { genre: { equals: 'RPG', mode: 'insensitive' } } },
        ],
      },
    }),
  );
});

it('preserva associação omitida e rejeita PATCH vazio ou desvínculo inválido', async () => {
  post.findUnique.mockResolvedValue({
    authorId: 'a',
    category: 'UPDATE',
    gameId: 'game',
    genre: null,
  });
  await expect(service.update('id', 'a', {})).rejects.toMatchObject({
    status: 400,
  });
  await expect(
    service.update('id', 'a', { gameId: null }),
  ).rejects.toMatchObject({ status: 400 });
  await expect(
    service.update('id', 'a', { genre: 'Falso' }),
  ).rejects.toMatchObject({ status: 400 });
  await service.update('id', 'a', { title: 'Novo' });
  expect(db.game.findUnique).not.toHaveBeenCalled();
  expect(post.update).toHaveBeenCalledWith(
    expect.objectContaining({
      data: {
        title: 'Novo',
        content: undefined,
        category: 'UPDATE',
        gameId: 'game',
        genre: null,
      },
    }),
  );
});

it('rejeita jogo inexistente e publicação ausente', async () => {
  db.game.findUnique.mockResolvedValue(null);
  await expect(
    service.create('a', { ...base, gameId: 'missing' }),
  ).rejects.toMatchObject({ status: 404 });
  post.findUnique.mockResolvedValue(null);
  await expect(service.find('missing')).rejects.toMatchObject({ status: 404 });
  await expect(
    service.update('missing', 'a', { title: 'Novo' }),
  ).rejects.toMatchObject({ status: 404 });
  post.deleteMany.mockResolvedValue({ count: 0 });
  await expect(service.remove('missing', 'a')).rejects.toMatchObject({
    status: 404,
  });
  expect(post.create).not.toHaveBeenCalled();
});

const dbError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('privado', {
    code,
    clientVersion: 'test',
  });

it.each(['P2003', 'P2025'])(
  'traduz %s em conflito de edição concorrente',
  async (code) => {
    post.findUnique.mockResolvedValue({
      authorId: 'a',
      category: 'IDEA',
      gameId: null,
      genre: 'RPG',
    });
    post.update.mockRejectedValueOnce(dbError(code));
    await expect(
      service.update('id', 'a', { title: 'Novo' }),
    ).rejects.toMatchObject({ status: 409 });
  },
);

it('traduz FK ausente na criação e propaga falhas inesperadas', async () => {
  post.create.mockRejectedValueOnce(dbError('P2003'));
  await expect(
    service.create('a', { ...base, genre: 'RPG' }),
  ).rejects.toMatchObject({ status: 409 });
  const failure = new Error('falha interna');
  post.create.mockRejectedValueOnce(failure);
  await expect(service.create('a', { ...base, genre: 'RPG' })).rejects.toBe(
    failure,
  );
});

it('apresenta gênero efetivo, atribuição RAWG e contagens sem relações internas', async () => {
  post.findUnique.mockResolvedValueOnce({
    id: 'post',
    genre: null,
    game: { genre: 'Adventure', externalSource: 'RAWG' },
    _count: { likes: 3, comments: 4 },
  });
  expect(await service.find('post')).toEqual({
    id: 'post',
    genre: 'Adventure',
    game: {
      genre: 'Adventure',
      externalSource: 'RAWG',
      attributionUrl: 'https://rawg.io/',
    },
    likes: 3,
    commentsCount: 4,
  });
});

it('escapa gênero literal e ordena o feed recente de forma estável', async () => {
  post.count.mockResolvedValueOnce(0);
  expect(
    await service.list({
      page: 1,
      pageSize: 10,
      sort: 'recent',
      genre: 'R%_\\',
    }),
  ).toEqual({
    items: [],
    pagination: { page: 1, pageSize: 10, totalItems: 0, totalPages: 0 },
  });
  expect(post.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      where: expect.objectContaining({
        OR: [
          { genre: { equals: 'R\\%\\_\\\\', mode: 'insensitive' } },
          { game: { genre: { equals: 'R\\%\\_\\\\', mode: 'insensitive' } } },
        ],
      }),
    }),
  );
});
