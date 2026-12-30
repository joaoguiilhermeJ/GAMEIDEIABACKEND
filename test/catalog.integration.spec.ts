import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import testDatabaseUrl from '../scripts/test-database-url.cjs';
import { Environment } from '../src/config/environment';
import { PrismaService } from '../src/database/prisma.service';
import { CatalogService } from '../src/modules/games/catalog.service';

const prisma = new PrismaService(
  new ConfigService<Environment, true>({
    DATABASE_URL: testDatabaseUrl(process.env.TEST_DATABASE_URL),
  }),
);
const catalog = new CatalogService(prisma);
afterAll(async () => prisma.$disconnect());

it('isola proprietários e referências externas, filtra termos literais e preserva os demais campos', async () => {
  const owner = randomUUID();
  const other = randomUUID();
  const external = randomUUID();
  const name = 'Game%_' + randomUUID();
  const genre = 'R%_G';
  try {
    for (const id of [owner, other]) {
      await prisma.user.create({
        data: {
          id,
          name: 'Ana',
          email: id + '@example.org',
          passwordHash: 'test',
          role: 'DEVELOPER',
          developerProfile: { create: {} },
        },
      });
    }
    const first = await catalog.create(owner, {
      name,
      genre,
      description: 'Texto',
    });
    expect(first).toMatchObject({
      developerId: owner,
      developer: 'Ana',
      posts: 0,
    });
    await catalog.create(other, { name, genre: 'RPG' });
    await catalog.create(other, { name: name.replace('%_', 'ab'), genre });
    await prisma.game.create({
      data: {
        id: external,
        name,
        genre,
        externalSource: 'RAWG',
        externalId: randomUUID(),
      },
    });
    const query = { q: name.toLowerCase(), page: 1, pageSize: 10 };
    expect((await catalog.list(query, owner)).items).toEqual([first]);
    expect((await catalog.list(query)).pagination.totalItems).toBe(2);
    expect(
      (await catalog.list({ ...query, genre: genre.toLowerCase() })).items,
    ).toEqual([first]);
    await expect(catalog.find(external)).rejects.toThrow(NotFoundException);
    await expect(
      catalog.update(external, owner, { name: 'Outro' }),
    ).rejects.toThrow(NotFoundException);
    await expect(
      catalog.update(first.id, other, { name: 'Outro' }),
    ).rejects.toThrow(ForbiddenException);
    expect(
      await catalog.update(first.id, owner, { description: null }),
    ).toEqual({ ...first, description: null });

    await expect(catalog.remove(first.id, other)).rejects.toThrow(
      ForbiddenException,
    );
    await expect(catalog.remove(external, owner)).rejects.toThrow(
      NotFoundException,
    );
    const post = await prisma.post.create({
      data: {
        authorId: owner,
        gameId: first.id,
        title: 'Teste',
        content: 'Texto',
        category: 'UPDATE',
      },
    });
    await expect(catalog.remove(first.id, owner)).rejects.toThrow(
      ConflictException,
    );
    expect(
      (await prisma.post.findUniqueOrThrow({ where: { id: post.id } })).gameId,
    ).toBe(first.id);
    await prisma.post.delete({ where: { id: post.id } });
    await catalog.remove(first.id, owner);
    await expect(catalog.find(first.id)).rejects.toThrow(NotFoundException);
  } finally {
    await prisma.post.deleteMany({ where: { authorId: owner } });
    await prisma.game.deleteMany({
      where: {
        OR: [{ developerId: { in: [owner, other] } }, { id: external }],
      },
    });
    await prisma.user.deleteMany({ where: { id: { in: [owner, other] } } });
  }
});

it('pagina jogos em ordem estável, incluindo páginas vazias', async () => {
  const owner = randomUUID();
  const prefix = randomUUID();
  try {
    await prisma.user.create({
      data: {
        id: owner,
        name: 'Dev',
        email: owner + '@example.org',
        passwordHash: 'test',
        role: 'DEVELOPER',
        developerProfile: { create: {} },
      },
    });
    const first = await catalog.create(owner, {
      name: prefix + ' A',
      genre: 'RPG',
    });
    const second = await catalog.create(owner, {
      name: prefix + ' B',
      genre: 'RPG',
    });
    const query = { q: prefix, page: 1, pageSize: 1 };
    expect(await catalog.list(query)).toEqual({
      items: [first],
      pagination: { page: 1, pageSize: 1, totalItems: 2, totalPages: 2 },
    });
    expect((await catalog.list({ ...query, page: 2 })).items).toEqual([second]);
    expect(await catalog.list({ ...query, page: 3 })).toEqual({
      items: [],
      pagination: { page: 3, pageSize: 1, totalItems: 2, totalPages: 2 },
    });
  } finally {
    await prisma.game.deleteMany({ where: { developerId: owner } });
    await prisma.user.deleteMany({ where: { id: owner } });
  }
});

it('arbitra exclusão concorrente com publicação sem deixar referência órfã', async () => {
  const owner = randomUUID();
  try {
    await prisma.user.create({
      data: {
        id: owner,
        name: 'Dev',
        email: owner + '@example.org',
        passwordHash: 'test',
        role: 'DEVELOPER',
        developerProfile: { create: {} },
      },
    });
    const game = await catalog.create(owner, {
      name: 'Concorrência',
      genre: 'RPG',
    });
    const [removed, published] = await Promise.allSettled([
      catalog.remove(game.id, owner),
      prisma.post.create({
        data: {
          authorId: owner,
          gameId: game.id,
          category: 'UPDATE',
          title: 'Teste',
          content: 'Texto',
        },
      }),
    ]);
    if (removed.status === 'fulfilled') {
      expect(published.status).toBe('rejected');
      if (published.status === 'rejected')
        expect(published.reason).toMatchObject({ code: 'P2003' });
      expect(
        await prisma.game.findUnique({ where: { id: game.id } }),
      ).toBeNull();
      expect(await prisma.post.count({ where: { gameId: game.id } })).toBe(0);
    } else {
      expect(removed.reason).toBeInstanceOf(ConflictException);
      expect(published.status).toBe('fulfilled');
      expect(await catalog.find(game.id)).toMatchObject({ posts: 1 });
      expect(await prisma.post.count({ where: { gameId: game.id } })).toBe(1);
    }
  } finally {
    await prisma.post.deleteMany({ where: { authorId: owner } });
    await prisma.game.deleteMany({ where: { developerId: owner } });
    await prisma.user.deleteMany({ where: { id: owner } });
  }
});
