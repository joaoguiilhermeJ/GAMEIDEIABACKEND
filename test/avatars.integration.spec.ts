import { randomUUID } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import testDatabaseUrl from '../scripts/test-database-url.cjs';
import { Environment } from '../src/config/environment';
import { PrismaService } from '../src/database/prisma.service';
import { StorageService } from '../src/infrastructure/storage/storage.service';
import { AvatarsService } from '../src/modules/avatars/avatars.service';
const db = new PrismaService(
  new ConfigService<Environment, true>({
    DATABASE_URL: testDatabaseUrl(process.env.TEST_DATABASE_URL),
  }),
);
afterAll(() => db.$disconnect());
it('preserva a logo quando a conta altera e remove a sua foto', async () => {
  const id = randomUUID(),
    logo = 'https://example.test/logo.png',
    url = 'https://example.test/foto.webp';
  const storage = {
    upload: jest.fn().mockResolvedValue({ url, publicId: 'uploaded' }),
    deleteOwned: jest.fn(),
  };
  const avatars = new AvatarsService(db, storage as unknown as StorageService);
  try {
    await db.user.create({
      data: {
        id,
        name: 'Ana',
        email: id + '@test.invalid',
        passwordHash: 'dummy',
        role: 'DEVELOPER',
        developerProfile: { create: { avatarUrl: logo } },
      },
    });
    await avatars.replace(id, {
      buffer: Buffer.from('file'),
      mimeType: 'image/png',
    });
    await expect(avatars.get(id)).resolves.toEqual({ avatarUrl: url });
    await expect(avatars.replace(id, null)).resolves.toEqual({
      avatarUrl: null,
    });
    expect(
      (await db.developerProfile.findUniqueOrThrow({ where: { userId: id } }))
        .avatarUrl,
    ).toBe(logo);
  } finally {
    await db.user.deleteMany({ where: { id } });
  }
});

it('mantém somente a troca vencedora e limpa o upload que perdeu a disputa', async () => {
  const id = randomUUID();
  const references = [
    { url: 'https://example.test/a.webp', publicId: 'a' },
    { url: 'https://example.test/b.webp', publicId: 'b' },
  ];
  let arrivals = 0;
  let release!: () => void;
  const ready = new Promise<void>((resolve) => {
    release = resolve;
  });
  const storage = {
    upload: jest.fn(async () => {
      const reference = references[arrivals++];
      if (arrivals === 2) release();
      await ready;
      return reference;
    }),
    deleteOwned: jest.fn(),
  };
  try {
    await db.user.create({
      data: {
        id,
        name: 'Teste',
        email: id + '@example.test',
        passwordHash: 'test',
        role: 'PLAYER',
      },
    });
    const one = new AvatarsService(db, storage as unknown as StorageService);
    const two = new AvatarsService(db, storage as unknown as StorageService);
    const input = { buffer: Buffer.from('file'), mimeType: 'image/png' };
    const results = await Promise.allSettled([
      one.replace(id, input),
      two.replace(id, input),
    ]);
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(
      1,
    );
    expect(results.find(({ status }) => status === 'rejected')).toMatchObject({
      reason: { status: 409 },
    });
    const persisted = await db.user.findUniqueOrThrow({ where: { id } });
    const winner = references.find(
      ({ publicId }) => publicId === persisted.avatarPublicId,
    );
    expect(persisted.avatarUrl).toBe(winner?.url);
    const loser = references.find((reference) => reference !== winner);
    expect(storage.deleteOwned.mock.calls).toEqual([
      ['avatar', loser?.publicId],
    ]);
  } finally {
    await db.user.deleteMany({ where: { id } });
  }
});
