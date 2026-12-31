import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import testDatabaseUrl from '../scripts/test-database-url.cjs';
import { Environment } from '../src/config/environment';
import { PrismaService } from '../src/database/prisma.service';
import { PublicDevelopersService } from '../src/modules/developers/public-developers.service';
import { CatalogService } from '../src/modules/games/catalog.service';
const db = new PrismaService(
  new ConfigService<Environment, true>({
    DATABASE_URL: testDatabaseUrl(process.env.TEST_DATABASE_URL),
  }),
);
const service = new PublicDevelopersService(db);
afterAll(() => db.$disconnect());
it('ordena perfis públicos, filtra literalmente, pagina e deriva contagens reais sem dados privados', async () => {
  const ids = [randomUUID(), randomUUID(), randomUUID()].sort().reverse();
  const prefix = randomUUID();
  const date = new Date('2026-01-01');
  try {
    for (const id of ids)
      await db.user.create({
        data: {
          id,
          name: prefix + (id === ids[0] ? '%_Studio' : 'Studio'),
          email: id + '@example.test',
          passwordHash: 'private',
          createdAt: date,
          role: id === ids[2] ? 'PLAYER' : 'DEVELOPER',
          developerProfile:
            id === ids[2]
              ? undefined
              : {
                  create: {
                    bio: 'Public bio',
                    avatarUrl: 'https://example.org/studio.png',
                  },
                },
        },
      });
    await db.developerFollow.create({
      data: { followerId: ids[2], developerId: ids[1] },
    });
    const game = await db.game.create({
      data: { name: 'Own game', genre: 'RPG', developerId: ids[1] },
    });
    const popular = await service.list({
      q: prefix,
      sort: 'popular',
      page: 1,
      pageSize: 1,
    });
    expect(popular.items.map(({ id }) => id)).toEqual([ids[1]]);
    expect(popular.items[0]).toEqual({
      id: ids[1],
      name: prefix + 'Studio',
      avatarUrl: null,
      studioLogoUrl: 'https://example.org/studio.png',
      bio: 'Public bio',
      websiteUrl: null,
      createdAt: date,
      followers: 1,
      games: 1,
    });
    expect(popular.pagination).toEqual({
      page: 1,
      pageSize: 1,
      totalItems: 2,
      totalPages: 2,
    });
    const recent = await service.list({
      q: prefix,
      sort: 'recent',
      page: 1,
      pageSize: 10,
    });
    expect(recent.items.map(({ id }) => id)).toEqual(ids.slice(0, 2));
    const literal = await service.list({
      q: prefix + '%_',
      sort: 'recent',
      page: 1,
      pageSize: 10,
    });
    expect(literal.items.map(({ id }) => id)).toEqual([ids[0]]);
    expect(
      (await service.list({ q: prefix, sort: 'recent', page: 3, pageSize: 1 }))
        .items,
    ).toEqual([]);
    await expect(service.find(ids[2])).rejects.toMatchObject({ status: 404 });
    const games = await new CatalogService(db).list({
      developerId: ids[1],
      page: 1,
      pageSize: 10,
    });
    expect(games.items.map(({ id }) => id)).toEqual([game.id]);
  } finally {
    await db.game.deleteMany({ where: { developerId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
  }
});
