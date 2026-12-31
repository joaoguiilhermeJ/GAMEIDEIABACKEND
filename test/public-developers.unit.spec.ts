import 'reflect-metadata';
import { PrismaService } from '../src/database/prisma.service';
import { PublicDevelopersService } from '../src/modules/developers/public-developers.service';

const profile = {
  user: {
    id: 'developer',
    name: 'Public',
    avatarUrl: null,
    createdAt: new Date('2026-01-01'),
  },
  bio: 'Studio',
  websiteUrl: null,
  avatarUrl: 'https://example.org/logo.png',
  _count: { followers: 2, games: 3 },
};
const delegate = {
  findMany: jest.fn(),
  count: jest.fn(),
  findUnique: jest.fn(),
};
const service = new PublicDevelopersService({
  developerProfile: delegate,
  $transaction: (calls: unknown[]) => Promise.all(calls),
} as unknown as PrismaService);

it('pagina com filtros literais, contagens e seleção pública explícita', async () => {
  delegate.findMany.mockResolvedValueOnce([profile]);
  delegate.count.mockResolvedValueOnce(11);
  const result = await service.list({
    q: 'a%_\\',
    sort: 'popular',
    page: 2,
    pageSize: 10,
  });
  expect(result).toEqual({
    items: [
      {
        ...profile.user,
        bio: 'Studio',
        websiteUrl: null,
        studioLogoUrl: profile.avatarUrl,
        followers: 2,
        games: 3,
      },
    ],
    pagination: { page: 2, pageSize: 10, totalItems: 11, totalPages: 2 },
  });
  expect(delegate.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        user: { name: { contains: 'a\\%\\_\\\\', mode: 'insensitive' } },
      },
      skip: 10,
      take: 10,
      orderBy: [
        { followers: { _count: 'desc' } },
        { user: { createdAt: 'desc' } },
        { userId: 'desc' },
      ],
      select: expect.objectContaining({
        user: {
          select: { id: true, name: true, avatarUrl: true, createdAt: true },
        },
      }),
    }),
  );
});

it('retorna 404 para conta sem perfil', async () => {
  delegate.findUnique.mockResolvedValueOnce(null);
  await expect(service.find('missing')).rejects.toMatchObject({ status: 404 });
});
