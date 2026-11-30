import sharp from 'sharp';
import type { CloudinaryStorage } from '../src/infrastructure/storage/cloudinary.provider';
import { imageSizeLimits } from '../src/infrastructure/storage/image-policy';
import { StorageService } from '../src/infrastructure/storage/storage.service';

const source = {
  create: { width: 10, height: 10, channels: 3, background: '#00aa00' },
} as const;

describe('StorageService', () => {
  const remote: jest.Mocked<CloudinaryStorage> = {
    upload: jest.fn(),
    delete: jest.fn(),
  };
  const service = new StorageService(remote);
  const url = 'https://res.cloudinary.com/spaw-test/image/upload/test.webp';

  beforeEach(() => {
    jest.resetAllMocks();
    remote.upload.mockResolvedValue(url);
    remote.delete.mockResolvedValue(undefined);
  });

  it.each([
    ['avatar', 'jpeg'],
    ['cover', 'png'],
    ['cover', 'webp'],
  ] as const)('normaliza %s recebido como %s', async (purpose, format) => {
    const buffer = await sharp(source)
      .toFormat(format)
      .withMetadata()
      .toBuffer();
    const result = await service.upload(purpose, {
      buffer,
      mimeType: `image/${format}`,
    });

    expect(result).toEqual({
      url,
      publicId: expect.stringMatching(
        new RegExp(`^spaw-ideias/${purpose}/[0-9a-f-]{36}$`),
      ),
    });
    expect(remote.upload).toHaveBeenCalledTimes(1);
    const [[processed, publicId]] = remote.upload.mock.calls;
    expect(publicId).toBe(result.publicId);
    const metadata = await sharp(processed).metadata();
    expect(metadata.format).toBe('webp');
    expect(metadata.exif).toBeUndefined();
    expect(metadata.icc).toBeUndefined();
  });

  it.each(['avatar', 'cover'] as const)(
    'rejeita %s acima do limite',
    async (purpose) => {
      await expect(
        service.upload(purpose, {
          buffer: Buffer.alloc(imageSizeLimits[purpose] + 1),
          mimeType: 'image/png',
        }),
      ).rejects.toMatchObject({ status: 413 });
      expect(remote.upload).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['SVG declarado como PNG', Buffer.from('<svg/>'), 'image/png'],
    ['SVG declarado como SVG', Buffer.from('<svg/>'), 'image/svg+xml'],
    [
      'assinatura PNG sem pixels',
      Buffer.from('89504e470d0a1a0a', 'hex'),
      'image/png',
    ],
  ] as const)(
    'rejeita %s antes do upload',
    async (_label, buffer, mimeType) => {
      await expect(
        service.upload('avatar', { buffer, mimeType }),
      ).rejects.toMatchObject({ status: 415 });
      expect(remote.upload).not.toHaveBeenCalled();
    },
  );

  it('rejeita PNG íntegro declarado como JPEG', async () => {
    const buffer = await sharp(source).png().toBuffer();
    await expect(
      service.upload('avatar', { buffer, mimeType: 'image/jpeg' }),
    ).rejects.toMatchObject({ status: 415 });
    expect(remote.upload).not.toHaveBeenCalled();
  });

  it('rejeita imagens que excedem o limite de pixels', async () => {
    const buffer = await sharp({
      create: { ...source.create, width: 4000, height: 3001 },
    })
      .png()
      .toBuffer();
    await expect(
      service.upload('cover', { buffer, mimeType: 'image/png' }),
    ).rejects.toMatchObject({ status: 415 });
    expect(remote.upload).not.toHaveBeenCalled();
  });

  it('expõe erro genérico e tenta limpar um upload de resultado incerto', async () => {
    remote.upload.mockRejectedValue(new Error('detalhe privado'));
    const buffer = await sharp(source).png().toBuffer();
    await expect(
      service.upload('avatar', { buffer, mimeType: 'image/png' }),
    ).rejects.toMatchObject({ status: 502, message: 'Bad Gateway' });
    expect(remote.delete).toHaveBeenCalledWith(remote.upload.mock.calls[0][1]);
  });

  it('permite apagar ID do namespace e da finalidade corretos', async () => {
    const publicId = 'spaw-ideias/avatar/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

    await expect(service.deleteOwned('avatar', publicId)).resolves.toBe(true);
    await expect(service.deleteOwned('cover', publicId)).resolves.toBe(false);
    await expect(service.deleteOwned('avatar', 'external/photo')).resolves.toBe(
      false,
    );
    await expect(service.deleteOwned('avatar', null)).resolves.toBe(false);
    expect(remote.delete).toHaveBeenCalledTimes(1);
    expect(remote.delete).toHaveBeenCalledWith(publicId);
  });

  it('reporta falha de exclusão sem propagar detalhes do serviço remoto', async () => {
    remote.delete.mockRejectedValue(new Error('detalhe privado'));
    await expect(
      service.deleteOwned(
        'cover',
        'spaw-ideias/cover/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      ),
    ).resolves.toBe(false);
  });

  it('retorna indisponibilidade sem credenciais', async () => {
    await expect(
      new StorageService(null).upload('avatar', {
        buffer: Buffer.alloc(0),
        mimeType: 'image/png',
      }),
    ).rejects.toMatchObject({ status: 503 });
  });
});
