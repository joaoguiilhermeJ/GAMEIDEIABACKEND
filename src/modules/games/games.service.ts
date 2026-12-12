import { Injectable } from '@nestjs/common';
import { PaginatedResponse } from '../../common/paginated-response';
import { RawgClient, PAGE_SIZE } from './rawg.client';

export interface ExternalGame {
  externalId: string;
  name: string;
  genre: string | null;
  imageUrl: string | null;
  source: 'RAWG';
  attributionUrl: string;
}

@Injectable()
export class GamesService {
  constructor(private readonly rawg: RawgClient) {}

  async search(term: string): Promise<PaginatedResponse<ExternalGame>> {
    const { count, results } = await this.rawg.search(term);
    return {
      items: results.map((game) => ({
        externalId: String(game.id),
        name: game.name,
        genre: game.genre,
        imageUrl: game.background_image,
        source: 'RAWG',
        attributionUrl: 'https://rawg.io/',
      })),
      pagination: {
        page: 1,
        pageSize: PAGE_SIZE,
        totalItems: count,
        totalPages: Math.ceil(count / PAGE_SIZE),
      },
    };
  }
}
