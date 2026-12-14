import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomBytes, randomUUID } from 'node:crypto';
import { PrismaService } from '../src/database/prisma.service';
import { JwtAuthGuard } from '../src/modules/auth/jwt-auth.guard';

const jwt = new JwtService({ secret: randomBytes(32) });
const sub = randomUUID();
const iat = Math.floor(Date.now() / 1000);
const claims = { sub, iat, exp: iat + 900 };
const bearer = 'Bearer ' + jwt.sign(claims);

function setup(...authorization: string[]) {
  const request = { headersDistinct: { authorization } };
  const context = {
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  const findUnique = jest.fn();
  const guard = new JwtAuthGuard(jwt, {
    user: { findUnique },
  } as unknown as PrismaService);
  return {
    request,
    findUnique,
    authenticate: () => guard.canActivate(context),
  };
}

it('atribui a identidade atual do banco após verificar o Bearer', async () => {
  const { request, findUnique, authenticate } = setup(bearer);
  const user = {
    id: sub,
    name: 'Ana',
    email: 'ana@example.org',
    role: 'DEVELOPER',
  };
  findUnique.mockResolvedValue({ ...user, passwordHash: 'privado' });
  await expect(authenticate()).resolves.toBe(true);
  expect(findUnique).toHaveBeenCalledWith({
    where: { id: sub },
    select: { id: true, name: true, email: true, role: true },
  });
  expect(request).toHaveProperty('user', user);
});

it('rejeita credenciais ausentes, ambíguas ou inválidas antes da consulta', async () => {
  for (const headers of [
    [],
    [bearer, bearer],
    ['Bearer inválido'],
    ['Basic abc'],
  ]) {
    const { authenticate, findUnique } = setup(...headers);
    await expect(authenticate()).rejects.toBeInstanceOf(UnauthorizedException);
    expect(findUnique).not.toHaveBeenCalled();
  }
});

it.each([
  { ...claims, sub: undefined },
  { ...claims, sub: 'inválido' },
  { ...claims, role: 'DEVELOPER' },
  { sub, iat },
  { ...claims, exp: claims.exp + 1 },
  { ...claims, iat: iat + 60, exp: claims.exp + 60 },
  { ...claims, iat: iat - 900, exp: iat },
  { ...claims, iat: iat + 0.5, exp: claims.exp + 0.5 },
])('rejeita claims inválidas ou expiradas (caso %#)', async (payload) => {
  const { authenticate, findUnique } = setup('Bearer ' + jwt.sign(payload));
  await expect(authenticate()).rejects.toBeInstanceOf(UnauthorizedException);
  expect(findUnique).not.toHaveBeenCalled();
});

it('distingue conta ausente de falha de persistência', async () => {
  const { authenticate, findUnique } = setup(bearer);
  const error = new Error('Falha interna');
  findUnique.mockResolvedValueOnce(null).mockRejectedValueOnce(error);
  await expect(authenticate()).rejects.toBeInstanceOf(UnauthorizedException);
  await expect(authenticate()).rejects.toBe(error);
});
