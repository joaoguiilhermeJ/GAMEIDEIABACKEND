import 'reflect-metadata';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../src/database/prisma.service';
import { Prisma } from '../src/generated/prisma/client';
import { CatalogService } from '../src/modules/games/catalog.service';

const game = {
  findMany: jest.fn(),
  count: jest.fn(),
  findUnique: jest.fn(),
  update: jest.fn(),
  delete: jest.fn(),
};
const service = new CatalogService({
  game,
  $transaction: (calls: unknown[]) => Promise.all(calls),
} as unknown as PrismaService);

it('escapa curingas, pagina em ordem estável e restringe a conta e a origem', async () => {
  game.findMany.mockResolvedValueOnce([
    { id: 'a', developer: null, _count: { posts: 2 } },
  ]);
  game.count.mockResolvedValueOnce(11);
  expect(
    await service.list(
      { page: 2, pageSize: 10, q: 'a%_\\', genre: 'R%_G' },
      'owner',
    ),
  ).toEqual({
    items: [{ id: 'a', developer: null, posts: 2 }],
    pagination: { page: 2, pageSize: 10, totalItems: 11, totalPages: 2 },
  });
  const where = {
    developerId: 'owner',
    externalId: null,
    externalSource: null,
    name: { contains: 'a\\%\\_\\\\', mode: 'insensitive' },
    genre: { equals: 'R\\%\\_G', mode: 'insensitive' },
  };
  expect(game.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where,
      take: 10,
      skip: 10,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    }),
  );
  expect(game.count).toHaveBeenCalledWith({ where });
});

it('inclui proprietário e origem no predicado de escrita e distingue 403 de 404', async () => {
  game.update.mockRejectedValue(
    new Prisma.PrismaClientKnownRequestError('privado', {
      code: 'P2025',
      clientVersion: 'test',
    }),
  );
  game.findUnique
    .mockResolvedValueOnce({ developer: null, _count: { posts: 0 } })
    .mockResolvedValueOnce(null);
  const update = () => service.update('id', 'owner', { description: null });
  await expect(update()).rejects.toThrow(ForbiddenException);
  expect(game.update).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        id: 'id',
        developerId: 'owner',
        externalId: null,
        externalSource: null,
      },
    }),
  );
  await expect(update()).rejects.toThrow(NotFoundException);
});

it('exclui somente jogo interno próprio e traduz a restrição de publicações', async () => {
  game.delete.mockRejectedValueOnce(
    new Prisma.PrismaClientKnownRequestError('privado', {
      code: 'P2003',
      clientVersion: 'test',
    }),
  );
  await expect(service.remove('id', 'owner')).rejects.toMatchObject({
    status: 409,
  });
  expect(game.delete).toHaveBeenCalledWith({
    where: {
      id: 'id',
      developerId: 'owner',
      externalId: null,
      externalSource: null,
    },
    select: { id: true },
  });
  await expect(service.remove('id', 'owner')).resolves.toBeUndefined();
});

it('filtra catálogo público pelo desenvolvedor e preserva precedência da conta privada', async () => {
  game.findMany.mockResolvedValue([]);
  game.count.mockResolvedValue(0);
  await service.list({ page: 1, pageSize: 10, developerId: 'public-id' });
  expect(game.findMany).toHaveBeenLastCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ developerId: 'public-id' }),
    }),
  );
  await service.list(
    { page: 1, pageSize: 10, developerId: 'forged-id' },
    'authenticated-id',
  );
  expect(game.findMany).toHaveBeenLastCalledWith(
    expect.objectContaining({
      where: expect.objectContaining({ developerId: 'authenticated-id' }),
    }),
  );
});
