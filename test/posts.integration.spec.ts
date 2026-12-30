import { randomUUID, randomInt } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import testDatabaseUrl from '../scripts/test-database-url.cjs';
import { Environment } from '../src/config/environment';
import { PrismaService } from '../src/database/prisma.service';
import { RawgResolver } from '../src/modules/games/rawg.resolver';
import { RawgClient } from '../src/modules/games/rawg.client';
import { PostsService } from '../src/modules/posts/posts.service';
const db = new PrismaService(
  new ConfigService<Environment, true>({
    DATABASE_URL: testDatabaseUrl(process.env.TEST_DATABASE_URL),
  }),
);
const service = new PostsService(db, {
  resolve: jest.fn(),
} as unknown as RawgResolver);
afterAll(() => db.$disconnect());
it('deriva gênero do jogo e ordena por curtidas no PostgreSQL', async () => {
  const id = randomUUID(),
    gameId = randomUUID(),
    genre = randomUUID();
  try {
    await db.user.create({
      data: {
        id,
        email: id + '@example.test',
        name: 'Teste',
        role: 'PLAYER',
        passwordHash: 'dummy',
      },
    });
    await db.game.create({ data: { id: gameId, name: 'Teste', genre } });
    const base = { title: 'Título', content: 'Texto' };
    const first = await service.create(id, {
      ...base,
      category: 'UPDATE',
      gameId,
    });
    await service.create(id, { ...base, category: 'IDEA', genre });
    await db.postLike.create({ data: { userId: id, postId: first.id } });
    const feed = await service.list(
      { page: 1, pageSize: 5, sort: 'popular', genre },
      id,
    );
    expect(feed.items.map((p) => p.genre)).toEqual([genre, genre]);
    expect(feed.items[0]).toMatchObject({ id: first.id, likes: 1 });
    await expect(
      service.update(first.id, id, { gameId: null }),
    ).rejects.toMatchObject({ status: 400 });
    await service.update(first.id, id, { title: 'Outro' });
    await service.update(first.id, id, { category: 'COMPLAINT' });
    await expect(
      service.update(first.id, id, { category: 'IDEA', gameId: null }),
    ).rejects.toMatchObject({ status: 400 });
    expect(
      await service.update(first.id, id, {
        category: 'IDEA',
        gameId: null,
        genre: 'Puzzle',
      }),
    ).toMatchObject({ category: 'IDEA', gameId: null, genre: 'Puzzle' });
    expect(
      await service.update(first.id, id, { category: 'UPDATE', gameId }),
    ).toMatchObject({ category: 'UPDATE', gameId, genre });
    expect(await db.post.findUnique({ where: { id: first.id } })).toMatchObject(
      { genre: null },
    );
    await service.remove(first.id, id);
    expect(await db.postLike.count({ where: { postId: first.id } })).toBe(0);
  } finally {
    await db.post.deleteMany({ where: { authorId: id } });
    await db.game.deleteMany({ where: { id: gameId } });
    await db.user.deleteMany({ where: { id } });
  }
});

const base = { title: 'Título', content: 'Texto' };
async function createUser(id: string) {
  await db.user.create({
    data: {
      id,
      email: id + '@example.test',
      name: 'Teste',
      role: 'PLAYER',
      passwordHash: 'dummy',
    },
  });
}
async function cleanupUsers(ids: string[]) {
  await db.post.deleteMany({ where: { authorId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
}

it('criações concorrentes em instâncias diferentes vinculam um único jogo RAWG', async () => {
  const author = randomUUID();
  const externalId = String(randomInt(1_000_000_000, 2 ** 46));
  const config = new ConfigService<Environment, true>({
    RAWG_API_KEY: 'synthetic-test-key',
  });
  const makeService = () =>
    new PostsService(db, new RawgResolver(db, new RawgClient(config)));
  const fetchMock = jest.spyOn(global, 'fetch').mockImplementation(async () =>
    Response.json({
      id: Number(externalId),
      name: 'Jogo externo',
      genres: [{ name: 'Adventure' }],
      background_image: 'https://media.rawg.io/media/games/test.jpg',
    }),
  );
  const where = { externalSource: 'RAWG', externalId };
  try {
    await createUser(author);
    const input = {
      ...base,
      externalGame: { source: 'RAWG' as const, externalId },
    };
    const posts = await Promise.all([
      makeService().create(author, { ...input, category: 'UPDATE' }),
      makeService().create(author, { ...input, category: 'COMPLAINT' }),
    ]);
    expect(posts[0].gameId).toBe(posts[1].gameId);
    expect(await db.game.count({ where })).toBe(1);
    expect(await db.post.count({ where: { gameId: posts[0].gameId } })).toBe(2);
    for (const post of posts) {
      expect(post).toMatchObject({
        genre: 'Adventure',
        game: {
          ...where,
          developerId: null,
          attributionUrl: 'https://rawg.io/',
        },
      });
      expect(post.author).toEqual({
        id: author,
        name: 'Teste',
        avatarUrl: null,
      });
      expect(
        await db.post.findUnique({ where: { id: post.id } }),
      ).toMatchObject({ genre: null });
    }
    fetchMock.mockClear();
    fetchMock.mockRejectedValue(new Error('sem rede'));
    const reused = await makeService().create(author, {
      ...input,
      category: 'IDEA',
    });
    expect(reused.gameId).toBe(posts[0].gameId);
    expect(fetchMock).not.toHaveBeenCalled();
    const feed = await service.list(
      { page: 1, pageSize: 10, sort: 'recent', gameId: reused.gameId! },
      author,
    );
    expect(feed.pagination.totalItems).toBe(3);
  } finally {
    fetchMock.mockRestore();
    await cleanupUsers([author]);
    await db.game.deleteMany({ where });
  }
});

it('isola autores, pagina com desempate e filtra gênero literal e categoria', async () => {
  const owner = randomUUID(),
    other = randomUUID();
  const genre = 'R%_\\' + randomUUID();
  try {
    await createUser(owner);
    await createUser(other);
    const first = await service.create(owner, {
      ...base,
      category: 'IDEA',
      genre,
    });
    const second = await service.create(owner, {
      ...base,
      category: 'IDEA',
      genre,
    });
    const foreign = await service.create(other, {
      ...base,
      category: 'IDEA',
      genre,
    });
    await service.create(other, {
      ...base,
      category: 'IDEA',
      genre: genre.replace('%_', 'ab'),
    });
    const stamp = new Date('2026-12-30T10:00:00Z');
    await db.post.updateMany({
      where: { id: { in: [first.id, second.id] } },
      data: { createdAt: stamp },
    });
    const query = {
      page: 1,
      pageSize: 1,
      sort: 'recent' as const,
      genre: genre.toLowerCase(),
      category: 'IDEA' as const,
    };
    const expected = [first.id, second.id].sort().reverse();
    const page1 = await service.list(query, owner);
    const page2 = await service.list({ ...query, page: 2 }, owner);
    expect([page1.items[0].id, page2.items[0].id]).toEqual(expected);
    expect(page1.pagination).toEqual({
      page: 1,
      pageSize: 1,
      totalItems: 2,
      totalPages: 2,
    });
    expect((await service.list({ ...query, page: 3 }, owner)).items).toEqual(
      [],
    );
    expect((await service.list(query)).pagination.totalItems).toBe(3);
    await expect(
      service.update(foreign.id, owner, { title: 'Invasão' }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(service.remove(foreign.id, owner)).rejects.toMatchObject({
      status: 403,
    });
    expect((await service.find(foreign.id)).title).toBe(base.title);
    await expect(service.find(randomUUID())).rejects.toMatchObject({
      status: 404,
    });
  } finally {
    await cleanupUsers([owner, other]);
  }
});

it('exclui relacionamentos em cascata preservando jogo e outras publicações', async () => {
  const author = randomUUID(),
    commenter = randomUUID(),
    gameId = randomUUID();
  try {
    await createUser(author);
    await createUser(commenter);
    await db.game.create({
      data: { id: gameId, name: 'Interno', genre: 'RPG' },
    });
    const first = await service.create(author, {
      ...base,
      category: 'UPDATE',
      gameId,
    });
    const second = await service.create(author, {
      ...base,
      category: 'COMPLAINT',
      gameId,
    });
    const comment = await db.comment.create({
      data: { authorId: commenter, postId: first.id, content: 'Comentário' },
    });
    await db.postLike.create({ data: { postId: first.id, userId: commenter } });
    await db.commentLike.create({
      data: { commentId: comment.id, userId: author },
    });
    expect(await service.find(first.id)).toMatchObject({
      likes: 1,
      commentsCount: 1,
    });
    await service.remove(first.id, author);
    expect(await db.comment.count({ where: { postId: first.id } })).toBe(0);
    expect(
      await db.commentLike.count({ where: { commentId: comment.id } }),
    ).toBe(0);
    expect(await db.postLike.count({ where: { postId: first.id } })).toBe(0);
    expect(await service.find(second.id)).toMatchObject({ gameId });
    expect(await db.game.findUnique({ where: { id: gameId } })).not.toBeNull();
    await expect(service.remove(first.id, author)).rejects.toMatchObject({
      status: 404,
    });
  } finally {
    await cleanupUsers([author, commenter]);
    await db.game.deleteMany({ where: { id: gameId } });
  }
});

it('rejeita edição com associação obsoleta após atualização concorrente', async () => {
  const author = randomUUID(),
    gameId = randomUUID();
  let release!: (value: { id: string }) => void;
  let started!: () => void;
  const waiting = new Promise<void>((resolve) => {
    started = resolve;
  });
  const reference = new Promise<{ id: string }>((resolve) => {
    release = resolve;
  });
  const delayed = new PostsService(db, {
    resolve: () => {
      started();
      return reference;
    },
  } as unknown as RawgResolver);
  let pending: Promise<unknown> | undefined;
  try {
    await createUser(author);
    await db.game.create({
      data: {
        id: gameId,
        name: 'Externo',
        genre: 'RPG',
        externalSource: 'RAWG',
        externalId: randomUUID(),
      },
    });
    const post = await service.create(author, {
      ...base,
      category: 'IDEA',
      genre: 'Puzzle',
    });
    pending = delayed.update(post.id, author, {
      externalGame: { source: 'RAWG', externalId: '1' },
    });
    const outcome = expect(pending).rejects.toMatchObject({ status: 409 });
    await waiting;
    await service.update(post.id, author, { genre: 'Strategy' });
    release({ id: gameId });
    await outcome;
    expect(await service.find(post.id)).toMatchObject({
      genre: 'Strategy',
      gameId: null,
    });
  } finally {
    release?.({ id: gameId });
    await pending?.catch(() => {});
    await cleanupUsers([author]);
    await db.game.deleteMany({ where: { id: gameId } });
  }
});

it.each(['IDEA', 'UPDATE', 'COMPLAINT'] as const)(
  'mantém o CHECK SQL para %s sem jogo nem gênero',
  async (category) => {
    const author = randomUUID();
    try {
      await createUser(author);
      await expect(db.$executeRaw`
      INSERT INTO posts (author_id, category, title, content)
      VALUES (${author}::uuid, ${category}::"PostCategory", 'Título', 'Texto')
    `).rejects.toMatchObject({
        code: 'P2010',
        meta: { driverAdapterError: { cause: { originalCode: '23514' } } },
      });
      expect(await db.post.count({ where: { authorId: author } })).toBe(0);
    } finally {
      await cleanupUsers([author]);
    }
  },
);
