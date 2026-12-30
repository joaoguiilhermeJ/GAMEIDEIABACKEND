import { ConflictException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../src/database/prisma.service';
import { StorageService } from '../src/infrastructure/storage/storage.service';
import { AvatarsService } from '../src/modules/avatars/avatars.service';
const user = { findUnique: jest.fn(), updateMany: jest.fn() };
const storage = { upload: jest.fn(), deleteOwned: jest.fn() };
const service = new AvatarsService(
  { user } as unknown as PrismaService,
  storage as unknown as StorageService,
);
const input = { buffer: Buffer.from('file'), mimeType: 'image/png' };
const previous = { avatarUrl: 'old', avatarPublicId: 'old-id' };
beforeEach(() => {
  jest.resetAllMocks();
  user.findUnique.mockResolvedValue(previous);
  storage.upload.mockResolvedValue({ url: 'new', publicId: 'new-id' });
});
it('substitui a referência observada e limpa o arquivo anterior após confirmação', async () => {
  user.updateMany.mockResolvedValue({ count: 1 });
  await expect(service.replace('actor', input)).resolves.toEqual({
    avatarUrl: 'new',
  });
  expect(user.updateMany).toHaveBeenCalledWith({
    where: { id: 'actor', ...previous },
    data: { avatarUrl: 'new', avatarPublicId: 'new-id' },
  });
  expect(storage.deleteOwned).toHaveBeenCalledWith('avatar', 'old-id');
});
it('remove somente o novo arquivo quando perde uma troca concorrente', async () => {
  user.updateMany.mockResolvedValue({ count: 0 });
  await expect(service.replace('actor', input)).rejects.toThrow(
    ConflictException,
  );
  expect(storage.deleteOwned.mock.calls).toEqual([['avatar', 'new-id']]);
});
it('preserva os arquivos quando a confirmação de escrita é incerta', async () => {
  user.updateMany.mockRejectedValue(new Error('Falha'));
  await expect(service.replace('actor', input)).rejects.toThrow();
  expect(storage.deleteOwned).not.toHaveBeenCalled();
});
it('remove referência externa e preserva o arquivo fora do Cloudinary gerenciado', async () => {
  user.findUnique.mockResolvedValue({ ...previous, avatarPublicId: null });
  user.updateMany.mockResolvedValue({ count: 1 });
  await expect(service.replace('actor', null)).resolves.toEqual({
    avatarUrl: null,
  });
  expect(storage.upload).not.toHaveBeenCalled();
  expect(storage.deleteOwned).not.toHaveBeenCalled();
});

it('retorna somente a URL e rejeita conta removida antes do upload', async () => {
  await expect(service.get('actor')).resolves.toEqual({ avatarUrl: 'old' });
  user.findUnique.mockResolvedValue(null);
  await expect(service.replace('actor', input)).rejects.toThrow(
    NotFoundException,
  );
  expect(storage.upload).not.toHaveBeenCalled();
  expect(user.updateMany).not.toHaveBeenCalled();
});

it('mantém a referência anterior quando o upload falha', async () => {
  storage.upload.mockRejectedValue(new Error('Upload indisponível'));
  await expect(service.replace('actor', input)).rejects.toThrow();
  expect(user.updateMany).not.toHaveBeenCalled();
  expect(storage.deleteOwned).not.toHaveBeenCalled();
});

it('preserva a nova referência quando a limpeza posterior falha', async () => {
  user.updateMany.mockResolvedValue({ count: 1 });
  storage.deleteOwned.mockResolvedValue(false);
  await expect(service.replace('actor', input)).resolves.toEqual({
    avatarUrl: 'new',
  });
});
