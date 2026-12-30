import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import testDatabaseUrl from '../scripts/test-database-url.cjs';
import { Environment } from '../src/config/environment';
import { PrismaService } from '../src/database/prisma.service';
import { FollowsService } from '../src/modules/follows/follows.service';
const db = new PrismaService(
  new ConfigService<Environment, true>({
    DATABASE_URL: testDatabaseUrl(process.env.TEST_DATABASE_URL),
  }),
);
const service = new FollowsService(db);
afterAll(() => db.$disconnect());
it('garante integridade e idempotência nas operações concorrentes', async () => {
  const a = randomUUID(),
    b = randomUUID();
  try {
    for (const [id, developer] of [
      [a, false],
      [b, true],
    ] as const)
      await db.user.create({
        data: {
          id,
          email: id + '@example.test',
          name: 'Teste',
          role: developer ? 'DEVELOPER' : 'PLAYER',
          passwordHash: 'test',
          developerProfile: developer ? { create: {} } : undefined,
        },
      });
    await Promise.all([service.change(a, b, true), service.change(a, b, true)]);
    await expect(
      service.following(a, { page: 1, pageSize: 10 }),
    ).resolves.toMatchObject({ items: [{ id: b, followers: 1 }] });
    await expect(
      service.followers(b, { page: 1, pageSize: 10 }),
    ).resolves.toMatchObject({
      items: [{ id: a }],
      pagination: { totalItems: 1 },
    });
    await expect(
      db.developerFollow.create({ data: { followerId: b, developerId: b } }),
    ).rejects.toThrow();
    await expect(service.change(b, a, true)).rejects.toMatchObject({
      status: 404,
    });
    for (let n = 0; n < 2; n++)
      await expect(service.change(a, b, false)).resolves.toEqual({
        following: false,
        followers: 0,
      });
  } finally {
    await db.user.deleteMany({ where: { id: { in: [a, b] } } });
  }
});

it('pagina com desempate estável, seleciona dados públicos e aplica cascatas', async () => {
  const actor = randomUUID();
  const developers = [randomUUID(), randomUUID()].sort().reverse();
  const ids = [actor, ...developers];
  const since = new Date('2026-01-01T00:00:00Z');
  try {
    for (const id of ids)
      await db.user.create({
        data: {
          id,
          name: 'Público',
          email: id + '@example.test',
          passwordHash: 'privado',
          role: id === actor ? 'PLAYER' : 'DEVELOPER',
          avatarUrl: 'https://example.test/personal.png',
          developerProfile:
            id === actor
              ? undefined
              : { create: { avatarUrl: 'https://example.test/studio.png' } },
        },
      });
    await db.developerFollow.createMany({
      data: developers.map((developerId) => ({
        followerId: actor,
        developerId,
        createdAt: since,
      })),
    });
    const first = await service.following(actor, { page: 1, pageSize: 1 });
    const second = await service.following(actor, { page: 2, pageSize: 1 });
    expect(first.items).toEqual([
      {
        id: developers[0],
        name: 'Público',
        avatarUrl: 'https://example.test/personal.png',
        studioLogoUrl: 'https://example.test/studio.png',
        followers: 1,
        since,
      },
    ]);
    expect(second.items.map(({ id }) => id)).toEqual([developers[1]]);
    expect(first.pagination).toEqual({
      page: 1,
      pageSize: 1,
      totalItems: 2,
      totalPages: 2,
    });
    await expect(
      service.following(actor, { page: 3, pageSize: 1 }),
    ).resolves.toMatchObject({ items: [], pagination: { totalItems: 2 } });
    const followers = await service.followers(developers[0], {
      page: 1,
      pageSize: 10,
    });
    expect(followers.items).toEqual([
      {
        id: actor,
        name: 'Público',
        avatarUrl: 'https://example.test/personal.png',
        role: 'PLAYER',
        since,
      },
    ]);
    await db.developerProfile.delete({ where: { userId: developers[0] } });
    expect(
      await db.developerFollow.count({ where: { followerId: actor } }),
    ).toBe(1);
    await db.user.delete({ where: { id: actor } });
    expect(
      await db.developerFollow.count({
        where: { developerId: { in: developers } },
      }),
    ).toBe(0);
  } finally {
    await db.user.deleteMany({ where: { id: { in: ids } } });
  }
});
