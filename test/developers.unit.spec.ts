import 'reflect-metadata';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { validate } from 'class-validator';
import { PrismaService } from '../src/database/prisma.service';
import { Prisma } from '../src/generated/prisma/client';
import { DevelopersService } from '../src/modules/developers/developers.service';
import { ProfileInputDto } from '../src/modules/developers/profile.dto';

const select = { bio: true, websiteUrl: true, avatarUrl: true };
const profile = { bio: 'Estúdio', websiteUrl: null, avatarUrl: null };
const userId = 'proprietário';
const input = {
  bio: profile.bio,
  websiteUrl: null,
  userId: 'outro',
  avatarUrl: 'privado',
  role: 'PLAYER',
};

function setup() {
  const user = { update: jest.fn() };
  const developerProfile = {
    create: jest.fn(),
    update: jest.fn(),
    findUnique: jest.fn(),
  };
  const tx = { user, developerProfile };
  const prisma = { developerProfile, $transaction: jest.fn((run) => run(tx)) };
  const service = new DevelopersService(prisma as unknown as PrismaService);
  return { service, user, developerProfile };
}

function error(code: string) {
  return new Prisma.PrismaClientKnownRequestError('privado', {
    code,
    clientVersion: 'test',
  });
}

it('promove e cria na mesma transação com o titular autenticado', async () => {
  const { service, user, developerProfile } = setup();
  developerProfile.create.mockResolvedValue(profile);
  await expect(service.create(userId, input)).resolves.toEqual(profile);
  expect(user.update).toHaveBeenCalledWith({
    where: { id: userId },
    data: { role: 'DEVELOPER' },
    select: { id: true },
  });
  expect(developerProfile.create).toHaveBeenCalledWith({
    data: { userId, bio: profile.bio, websiteUrl: null },
    select,
  });
});

it('converte violação da chave primária em conflito', async () => {
  const { service, developerProfile } = setup();
  developerProfile.create.mockRejectedValue(error('P2002'));
  await expect(service.create(userId, {})).rejects.toThrow(ConflictException);
});

it('interrompe a criação se a conta foi removida', async () => {
  const { service, user, developerProfile } = setup();
  user.update.mockRejectedValue(error('P2025'));
  await expect(service.create(userId, {})).rejects.toThrow(
    UnauthorizedException,
  );
  expect(developerProfile.create).not.toHaveBeenCalled();
});

it('propaga falhas inesperadas da transação', async () => {
  const { service, developerProfile } = setup();
  const failure = new Error('erro interno');
  developerProfile.create.mockRejectedValue(failure);
  await expect(service.create(userId, {})).rejects.toBe(failure);
});

it('consulta somente os dados públicos do titular', async () => {
  const { service, developerProfile } = setup();
  developerProfile.findUnique.mockResolvedValueOnce(profile);
  await expect(service.find(userId)).resolves.toEqual(profile);
  expect(developerProfile.findUnique).toHaveBeenCalledWith({
    where: { userId },
    select,
  });
  await expect(service.find(userId)).rejects.toThrow(NotFoundException);
});

it('atualiza somente os campos editáveis do titular', async () => {
  const { service, developerProfile } = setup();
  developerProfile.update
    .mockResolvedValueOnce(profile)
    .mockRejectedValueOnce(error('P2025'));
  await expect(service.update(userId, {})).rejects.toThrow(BadRequestException);
  expect(developerProfile.update).not.toHaveBeenCalled();
  await expect(service.update(userId, input)).resolves.toEqual(profile);
  expect(developerProfile.update).toHaveBeenCalledWith({
    where: { userId },
    data: { bio: profile.bio, websiteUrl: null },
    select,
  });
  await expect(service.update(userId, input)).rejects.toThrow(
    NotFoundException,
  );
});

it.each([
  [{}, true],
  [{ bio: '🚀'.repeat(1000), websiteUrl: 'https://example.org' }, true],
  [{ bio: null, websiteUrl: null }, true],
  [{ bio: 'a'.repeat(1001) }, false],
  [{ bio: 'a\0b' }, false],
  [{ bio: '\ud800' }, false],
  [{ websiteUrl: 'https://user:pass@example.org' }, false],
  [{ websiteUrl: 'https://example.org/' + 'x'.repeat(2048) }, false],
  [{ role: 'DEVELOPER' }, false],
] as const)('valida campos e limites do DTO (caso %#)', async (data, valid) => {
  const errors = await validate(Object.assign(new ProfileInputDto(), data), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
  expect(errors.length === 0).toBe(valid);
});
