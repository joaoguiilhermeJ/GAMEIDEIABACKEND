import { InteractionsService } from '../src/modules/interactions/interactions.service';
import { PrismaService } from '../src/database/prisma.service';
import { Prisma } from '../src/generated/prisma/client';
const row = { id: 'comment', likes: [], _count: { likes: 2 } };
const model = () => ({
  create: jest.fn().mockResolvedValue(row),
  findUniqueOrThrow: jest.fn().mockResolvedValue(row),
  findUnique: jest.fn().mockResolvedValue({ id: 'post' }),
  findMany: jest.fn().mockResolvedValue([row]),
  count: jest.fn().mockResolvedValue(1),
  createMany: jest.fn(),
  deleteMany: jest.fn(),
});
const db = {
  post: model(),
  comment: model(),
  postLike: model(),
  commentLike: model(),
  $queryRaw: jest.fn().mockResolvedValue([{ id: 'id' }]),
  $transaction: jest.fn(),
};
const service = new InteractionsService(db as unknown as PrismaService);
beforeEach(() => {
  jest.clearAllMocks();
  db.$transaction.mockImplementation(
    (queries: unknown[] | ((tx: typeof db) => unknown)) =>
      typeof queries === 'function' ? queries(db) : Promise.all(queries),
  );
});
const query = { page: 1, pageSize: 5, sort: 'recent' as const };
const error = (code: string) =>
  new Prisma.PrismaClientKnownRequestError('private', {
    code,
    clientVersion: '7',
  });

it.each(['post', 'comment'] as const)(
  'curtidas de %s serializam a escrita e usam somente o par da sessão',
  async (target) => {
    const mutate =
      target === 'post'
        ? service.postLike.bind(service)
        : service.commentLike.bind(service);
    const likes = target === 'post' ? db.postLike : db.commentLike;
    const parent = target === 'post' ? db.post : db.comment;
    const pair = { userId: 'a', [target + 'Id']: 'id' };
    parent.findUniqueOrThrow.mockResolvedValueOnce({
      ...row,
      likes: [{ userId: 'a' }],
    });
    expect(await mutate('id', 'a', true)).toEqual({ liked: true, likes: 2 });
    expect(likes.createMany).toHaveBeenCalledWith({
      data: pair,
      skipDuplicates: true,
    });
    expect(db.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
      likes.createMany.mock.invocationCallOrder[0],
    );
    expect(await mutate('id', 'a', false)).toEqual({ liked: false, likes: 2 });
    expect(likes.deleteMany).toHaveBeenCalledWith({ where: pair });
    expect(db.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'ReadCommitted',
    });
  },
);

it.each(['post', 'comment'] as const)(
  'consulta estado de %s sem expor a relação de usuários',
  async (target) => {
    const state =
      target === 'post'
        ? service.postState.bind(service)
        : service.commentState.bind(service);
    const parent = target === 'post' ? db.post : db.comment;
    parent.findUniqueOrThrow.mockResolvedValueOnce({
      ...row,
      likes: [{ userId: 'a' }],
    });
    expect(await state('id', 'a')).toEqual({ likes: 2, liked: true });
    expect(await state('id')).toEqual({ likes: 2, liked: false });
    expect(
      parent.findUniqueOrThrow.mock.calls.at(-1)[0].select.likes.where,
    ).toEqual({ userId: { in: [] } });
    expect(db.$transaction).toHaveBeenLastCalledWith(expect.any(Function), {
      isolationLevel: 'RepeatableRead',
    });
  },
);

it.each(['recent', 'popular'] as const)(
  'lista comentários por %s com desempate e curtida do observador',
  async (sort) => {
    db.comment.findMany.mockResolvedValueOnce([
      { ...row, likes: [{ userId: 'a' }] },
    ]);
    expect(
      await service.list('post', { ...query, page: 2, sort }, 'a'),
    ).toEqual({
      items: [{ id: 'comment', liked: true, likes: 2 }],
      pagination: { page: 2, pageSize: 5, totalItems: 1, totalPages: 1 },
    });
    const orderBy = [{ createdAt: 'desc' }, { id: 'desc' }];
    expect(db.comment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { postId: 'post' },
        skip: 5,
        take: 5,
        orderBy:
          sort === 'popular'
            ? [{ likes: { _count: 'desc' } }, ...orderBy]
            : orderBy,
        select: expect.objectContaining({
          likes: { where: { userId: 'a' }, select: { userId: true } },
        }),
      }),
    );
  },
);

it('retorna página vazia e autor público do comentário criado', async () => {
  db.comment.findMany.mockResolvedValueOnce([]);
  db.comment.count.mockResolvedValueOnce(0);
  expect(await service.list('post', query)).toEqual({
    items: [],
    pagination: { page: 1, pageSize: 5, totalItems: 0, totalPages: 0 },
  });
  expect(await service.comment('post', 'a', 'Texto')).toEqual({
    id: 'comment',
    likes: 2,
    liked: false,
  });
  expect(db.comment.create).toHaveBeenCalledWith(
    expect.objectContaining({
      data: { postId: 'post', authorId: 'a', content: 'Texto' },
    }),
  );
});

it('retorna 404 para publicação inexistente ou FK removida', async () => {
  db.post.findUnique.mockResolvedValueOnce(null);
  await expect(service.list('id', query)).rejects.toMatchObject({
    status: 404,
  });
  db.comment.create.mockRejectedValueOnce(error('P2003'));
  await expect(service.comment('id', 'a', 'Texto')).rejects.toMatchObject({
    status: 404,
  });
});

it.each(['post', 'comment'] as const)(
  'não escreve curtida de %s quando o alvo não existe',
  async (target) => {
    db.$queryRaw.mockResolvedValueOnce([]);
    const mutate =
      target === 'post'
        ? service.postLike.bind(service)
        : service.commentLike.bind(service);
    await expect(mutate('id', 'a', false)).rejects.toMatchObject({
      status: 404,
    });
    expect(db.postLike.deleteMany).not.toHaveBeenCalled();
    expect(db.commentLike.deleteMany).not.toHaveBeenCalled();
  },
);

it.each(['P2003', 'P2025'])(
  'traduz %s sem expor persistência',
  async (code) => {
    db.$transaction.mockRejectedValueOnce(error(code));
    await expect(service.postLike('id', 'a', true)).rejects.toMatchObject({
      status: 404,
    });
  },
);

it('propaga erros inesperados', async () => {
  const failure = new Error('interna');
  db.$transaction.mockRejectedValueOnce(failure);
  await expect(service.commentState('id')).rejects.toBe(failure);
});
