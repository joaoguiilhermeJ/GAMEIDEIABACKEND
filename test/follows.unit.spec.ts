import { BadRequestException, NotFoundException } from '@nestjs/common';
import { FollowsService } from '../src/modules/follows/follows.service';
import { PrismaService } from '../src/database/prisma.service';
const mock = {
  developerFollow: {
    createMany: jest.fn(),
    deleteMany: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
  },
  developerProfile: { findUniqueOrThrow: jest.fn(), findUnique: jest.fn() },
  $transaction: jest.fn(),
};
const service = new FollowsService(mock as unknown as PrismaService);
it('rejeita a própria conta inclusive com capitalização alternativa', async () => {
  await expect(service.change('a', 'A', true)).rejects.toThrow(
    BadRequestException,
  );
  expect(mock.$transaction).not.toHaveBeenCalled();
});
it('usa o par autenticado e a contagem da relação persistida', async () => {
  mock.$transaction.mockResolvedValue([{}, { _count: { followers: 1 } }]);
  expect(await service.change('a', 'b', true)).toEqual({
    following: true,
    followers: 1,
  });
  expect(mock.developerFollow.createMany).toHaveBeenCalledWith({
    data: { followerId: 'a', developerId: 'b' },
    skipDuplicates: true,
  });
  await service.change('a', 'b', false);
  expect(mock.developerFollow.deleteMany).toHaveBeenCalledWith({
    where: { followerId: 'a', developerId: 'b' },
  });
});
it('distingue desenvolvedor inexistente de lista vazia', async () => {
  mock.$transaction.mockResolvedValue([null, []]);
  await expect(
    service.followers('b', { page: 1, pageSize: 10 }),
  ).rejects.toThrow(NotFoundException);
});
