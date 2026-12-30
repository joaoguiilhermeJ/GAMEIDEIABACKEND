import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import testDatabaseUrl from '../scripts/test-database-url.cjs';
import { Environment } from '../src/config/environment';
import { PrismaService } from '../src/database/prisma.service';
import { InteractionsService } from '../src/modules/interactions/interactions.service';
const db = new PrismaService(
  new ConfigService<Environment, true>({
    DATABASE_URL: testDatabaseUrl(process.env.TEST_DATABASE_URL),
  }),
);
const service = new InteractionsService(db);
afterAll(() => db.$disconnect());
it('repetições concorrentes e remoções preservam as curtidas dos outros usuários', async () => {
  const ids = [randomUUID(), randomUUID()],
    postId = randomUUID();
  try {
    await db.user.createMany({
      data: ids.map((id) => ({
        id,
        email: id + '@example.test',
        name: 'Teste',
        role: 'PLAYER',
        passwordHash: 'dummy',
      })),
    });
    await db.post.create({
      data: {
        id: postId,
        authorId: ids[0],
        title: 'Title',
        content: 'Text',
        genre: 'RPG',
        category: 'IDEA',
      },
    });
    const c = await service.comment(postId, ids[1], 'Comentário');
    for (const f of [
      (user: string, liked: boolean) => service.postLike(postId, user, liked),
      (user: string, liked: boolean) => service.commentLike(c.id, user, liked),
    ]) {
      await Promise.all([f(ids[0], true), f(ids[0], true)]);
      expect(await f(ids[1], true)).toEqual({ liked: true, likes: 2 });
      expect(await f(ids[0], false)).toEqual({ liked: false, likes: 1 });
      expect(await f(ids[0], false)).toEqual({ liked: false, likes: 1 });
    }
    expect(
      (await service.list(postId, { page: 1, pageSize: 10, sort: 'recent' }))
        .items[0],
    ).toMatchObject({ id: c.id, likes: 1, author: { id: ids[1] } });
  } finally {
    await db.post.deleteMany({ where: { id: postId } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
  }
});

async function fixture(
  run: (data: { users: string[]; postId: string }) => Promise<void>,
) {
  const users = [randomUUID(), randomUUID(), randomUUID()],
    postId = randomUUID();
  try {
    await db.user.createMany({
      data: users.map((id) => ({
        id,
        name: 'Conta',
        email: id + '@example.test',
        role: 'PLAYER',
        passwordHash: 'dummy',
      })),
    });
    await db.post.create({
      data: {
        id: postId,
        authorId: users[0],
        category: 'IDEA',
        genre: 'Puzzle',
        title: 'Título',
        content: 'Texto',
      },
    });
    await run({ users, postId });
  } finally {
    await db.post.deleteMany({ where: { id: postId } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  }
}
const query = { page: 1, pageSize: 10, sort: 'recent' as const };

it('pagina comentários por recentes e curtidas, desempata e distingue observadores', async () =>
  fixture(async ({ users, postId }) => {
    const comments = [];
    for (const user of users)
      comments.push(await service.comment(postId, user, 'Comentário'));
    const stamp = new Date('2026-12-30T12:00:00Z');
    await db.comment.updateMany({
      where: { postId },
      data: { createdAt: stamp },
    });
    const expected = comments
      .map((c) => c.id)
      .sort()
      .reverse();
    const first = await service.list(postId, { ...query, pageSize: 1 });
    const second = await service.list(postId, {
      ...query,
      pageSize: 1,
      page: 2,
    });
    expect([first.items[0].id, second.items[0].id]).toEqual(
      expected.slice(0, 2),
    );
    expect(first.pagination).toEqual({
      page: 1,
      pageSize: 1,
      totalItems: 3,
      totalPages: 3,
    });
    expect(
      (await service.list(postId, { ...query, page: 4, pageSize: 1 })).items,
    ).toEqual([]);
    const popular = comments.find((c) => c.id === expected[2])!;
    await service.commentLike(popular.id, users[0], true);
    await service.commentLike(popular.id, users[1], true);
    const feed = await service.list(
      postId,
      { ...query, sort: 'popular' },
      users[0],
    );
    expect(feed.items[0]).toMatchObject({
      id: popular.id,
      likes: 2,
      liked: true,
    });
    expect(feed.items[0].author).toEqual({
      id: popular.author.id,
      name: 'Conta',
      avatarUrl: null,
    });
    expect(Object.keys(feed.items[0]).sort()).toEqual(
      [
        'id',
        'content',
        'postId',
        'createdAt',
        'author',
        'likes',
        'liked',
      ].sort(),
    );
    expect(
      (await service.list(postId, { ...query, sort: 'popular' }, users[2]))
        .items[0].liked,
    ).toBe(false);
    expect(
      (await service.list(postId, { ...query, sort: 'popular' })).items[0]
        .liked,
    ).toBe(false);
  }));

it('consulta estado real por conta e contagens da publicação', async () =>
  fixture(async ({ users, postId }) => {
    const c = await service.comment(postId, users[0], 'Primeiro');
    expect(c).toMatchObject({
      liked: false,
      likes: 0,
      author: { id: users[0] },
    });
    for (const [mutate, state] of [
      [
        (u: string) => service.postLike(postId, u, true),
        (u?: string) => service.postState(postId, u),
      ],
      [
        (u: string) => service.commentLike(c.id, u, true),
        (u?: string) => service.commentState(c.id, u),
      ],
    ] as const) {
      await mutate(users[0]);
      expect(await state(users[0])).toEqual({ liked: true, likes: 1 });
      expect(await state(users[1])).toEqual({ liked: false, likes: 1 });
      expect(await state()).toEqual({ liked: false, likes: 1 });
    }
    const post = await db.post.findUniqueOrThrow({
      where: { id: postId },
      select: { _count: { select: { comments: true, likes: true } } },
    });
    expect(post._count).toEqual({ comments: 1, likes: 1 });
  }));

it.each(['post', 'comment'] as const)(
  'serializa PUT/DELETE intercalados de %s, inclusive quando DELETE começa sem curtida',
  async (target) =>
    fixture(async ({ users, postId }) => {
      const c = await service.comment(postId, users[0], 'Teste');
      const id = target === 'post' ? postId : c.id;
      const mutate = (liked: boolean) =>
        target === 'post'
          ? service.postLike(id, users[0], liked)
          : service.commentLike(id, users[0], liked);
      for (let round = 0; round < 4; round++) {
        const desired = [false, true, false, true, true, false, true, false];
        const values = await Promise.all(desired.map(mutate));
        values.forEach((value, index) =>
          expect(value).toEqual({
            liked: desired[index],
            likes: desired[index] ? 1 : 0,
          }),
        );
        const count =
          target === 'post'
            ? await db.postLike.count({ where: { postId: id } })
            : await db.commentLike.count({ where: { commentId: id } });
        expect(count).toBeLessThanOrEqual(1);
        const state =
          target === 'post'
            ? await service.postState(id, users[0])
            : await service.commentState(id, users[0]);
        expect(state).toEqual({ liked: count === 1, likes: count });
      }
    }),
);

it.each(['post', 'comment'] as const)(
  'curtidas concorrentes de contas diferentes em %s têm contagens consistentes',
  async (target) =>
    fixture(async ({ users, postId }) => {
      const c = await service.comment(postId, users[0], 'Teste');
      const id = target === 'post' ? postId : c.id;
      const mutate = (user: string, liked: boolean) =>
        target === 'post'
          ? service.postLike(id, user, liked)
          : service.commentLike(id, user, liked);
      const values = await Promise.all(users.map((user) => mutate(user, true)));
      expect(values.map((v) => v.likes).sort()).toEqual([1, 2, 3]);
      const repeated = await Promise.all(
        Array.from({ length: 6 }, () => mutate(users[0], true)),
      );
      expect(repeated).toEqual(
        Array.from({ length: 6 }, () => ({ liked: true, likes: 3 })),
      );
      const removed = await Promise.all(
        Array.from({ length: 6 }, () => mutate(users[0], false)),
      );
      expect(removed).toEqual(
        Array.from({ length: 6 }, () => ({ liked: false, likes: 2 })),
      );
    }),
);

it('traduz alvos e autores ausentes para 404 e preserva cascatas', async () =>
  fixture(async ({ users, postId }) => {
    const missing = randomUUID();
    await expect(service.list(missing, query)).rejects.toMatchObject({
      status: 404,
    });
    await expect(service.postState(missing)).rejects.toMatchObject({
      status: 404,
    });
    await expect(service.commentState(missing)).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      service.comment(missing, users[0], 'Teste'),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      service.comment(postId, missing, 'Teste'),
    ).rejects.toMatchObject({ status: 404 });
    await expect(service.postLike(postId, missing, true)).rejects.toMatchObject(
      { status: 404 },
    );
    const c = await service.comment(postId, users[0], 'Teste');
    await service.postLike(postId, users[1], true);
    await service.commentLike(c.id, users[1], true);
    await db.post.delete({ where: { id: postId } });
    expect(await db.comment.count({ where: { postId } })).toBe(0);
    expect(await db.postLike.count({ where: { postId } })).toBe(0);
    expect(await db.commentLike.count({ where: { commentId: c.id } })).toBe(0);
    for (const liked of [true, false]) {
      await expect(
        service.postLike(postId, users[0], liked),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        service.commentLike(c.id, users[0], liked),
      ).rejects.toMatchObject({ status: 404 });
    }
  }));

it('exclusão concorrente de publicação com curtidas não deixa órfãos', async () =>
  fixture(async ({ users, postId }) => {
    const c = await service.comment(postId, users[0], 'Teste');
    const results = await Promise.allSettled([
      service.postLike(postId, users[1], true),
      service.commentLike(c.id, users[2], true),
      db.post.delete({ where: { id: postId } }),
    ]);
    for (const result of results.slice(0, 2))
      if (result.status === 'rejected')
        expect(result.reason).toMatchObject({ status: 404 });
    expect(results[2].status).toBe('fulfilled');
    expect(await db.postLike.count({ where: { postId } })).toBe(0);
    expect(await db.commentLike.count({ where: { commentId: c.id } })).toBe(0);
  }));
