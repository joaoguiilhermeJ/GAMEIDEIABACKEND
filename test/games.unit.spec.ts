import { ConfigService } from '@nestjs/config';
import { Environment, validateEnvironment } from '../src/config/environment';
import { GamesService } from '../src/modules/games/games.service';
import { RawgClient } from '../src/modules/games/rawg.client';

describe('Pesquisa RAWG', () => {
  const config = validateEnvironment({
    DATABASE_URL: 'postgresql://localhost/spaw_unused',
    JWT_SECRET: 'games-test-secret-with-at-least-32-bytes',
    RAWG_API_KEY: 'synthetic-rawg-secret',
  });
  const service = new GamesService(
    new RawgClient(new ConfigService<Environment, true>(config)),
  );
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('limita a primeira página a dez itens e mantém campos opcionais nulos', async () => {
    const results = Array.from({ length: 11 }, (_, i) => ({
      id: i + 1,
      name: 'Game',
    }));
    jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(Response.json({ count: 11, results }));
    const page = await service.search('Game');
    expect(page.items).toHaveLength(10);
    expect(page.items[0]).toMatchObject({ genre: null, imageUrl: null });
    expect(page.pagination.totalPages).toBe(2);
  });

  it.each([
    'https://media.rawg.io.example.org/img',
    'http://media.rawg.io/a',
    'javascript:alert(1)',
    'blob:https://media.rawg.io/test',
    'https://user@media.rawg.io/a',
  ])('descarta imagem inválida %s', async (background_image) => {
    jest.spyOn(global, 'fetch').mockResolvedValue(
      Response.json({
        count: 1,
        results: [{ id: 1, name: 'Game', genres: [], background_image }],
      }),
    );
    expect((await service.search('Game')).items[0].imageUrl).toBeNull();
  });
});
