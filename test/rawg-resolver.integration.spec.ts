import { randomInt } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import testDatabaseUrl from '../scripts/test-database-url.cjs';
import { Environment } from '../src/config/environment';
import { PrismaService } from '../src/database/prisma.service';
import { RawgClient } from '../src/modules/games/rawg.client';
import { RawgResolver } from '../src/modules/games/rawg.resolver';

const config = new ConfigService<Environment, true>({
  DATABASE_URL: testDatabaseUrl(process.env.TEST_DATABASE_URL),
  RAWG_API_KEY: 'synthetic-rawg-secret',
});
const prisma = new PrismaService(config);
afterAll(async () => prisma.$disconnect());

it('instâncias concorrentes reutilizam a mesma referência RAWG', async () => {
  const id = randomInt(1_000_000_000, 2 ** 46);
  const externalId = String(id);
  const where = { externalSource: 'RAWG', externalId };
  const client = new RawgClient(config);
  const resolve = () => new RawgResolver(prisma, client).resolve(externalId);
  expect(await prisma.game.count({ where })).toBe(0);
  const fetchMock = jest
    .spyOn(global, 'fetch')
    .mockImplementation(async () =>
      Response.json({ id, name: 'Game', genres: [] }),
    );
  try {
    const [first, second] = await Promise.all([resolve(), resolve()]);
    expect(first.id).toEqual(second.id);
    expect(await prisma.game.findMany({ where })).toEqual([
      expect.objectContaining({
        ...where,
        id: first.id,
        genre: 'Não informado',
        developerId: null,
      }),
    ]);
    fetchMock.mockClear();
    await expect(resolve()).resolves.toEqual(first);
    expect(fetchMock).not.toHaveBeenCalled();
  } finally {
    fetchMock.mockRestore();
    await prisma.game.deleteMany({ where });
  }
});
