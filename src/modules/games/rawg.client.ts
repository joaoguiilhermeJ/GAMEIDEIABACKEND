import {
  BadGatewayException,
  GatewayTimeoutException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Environment } from '../../config/environment';

export const PAGE_SIZE = 10;

interface RawgGame {
  id: number;
  name: string;
  genre: string | null;
  background_image: string | null;
}

interface RawgResponse {
  count: number;
  results: RawgGame[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function imageUrl(value: unknown): string | null {
  if (typeof value !== 'string' || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (
    url.protocol !== 'https:' ||
    url.origin !== 'https://media.rawg.io' ||
    url.username ||
    url.password
  )
    return null;
  return url.origin + url.pathname;
}

function firstGenre(genres: unknown): string | null {
  if (genres == null) return null;
  if (!Array.isArray(genres)) throw new BadGatewayException();
  if (!genres.length) return null;
  const first: unknown = genres[0];
  if (
    !isRecord(first) ||
    typeof first.name !== 'string' ||
    !first.name.trim()
  ) {
    throw new BadGatewayException();
  }
  return first.name.trim();
}

function parseGame(value: unknown, key: string): RawgGame {
  if (!isRecord(value)) throw new BadGatewayException();
  const { id, name, genres, background_image } = value;
  if (
    typeof id !== 'number' ||
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    typeof name !== 'string' ||
    !name.trim()
  ) {
    throw new BadGatewayException();
  }
  const game = {
    id,
    name: name.trim(),
    genre: firstGenre(genres),
    background_image: imageUrl(background_image),
  };
  if (JSON.stringify(game).includes(key)) throw new BadGatewayException();
  return game;
}

function parseResponse(data: unknown, key: string): RawgResponse {
  if (
    !isRecord(data) ||
    typeof data.count !== 'number' ||
    !Number.isSafeInteger(data.count) ||
    !Array.isArray(data.results) ||
    data.count < data.results.length ||
    (data.count > 0 && data.results.length === 0)
  ) {
    throw new BadGatewayException();
  }
  return {
    count: data.count,
    results: data.results
      .slice(0, PAGE_SIZE)
      .map((game) => parseGame(game, key)),
  };
}

@Injectable()
export class RawgClient {
  constructor(private readonly config: ConfigService<Environment, true>) {}

  async search(term: string): Promise<RawgResponse> {
    const key = this.config.get('RAWG_API_KEY', { infer: true });
    if (!key) throw new ServiceUnavailableException();
    const url = new URL('https://api.rawg.io/api/games');
    url.searchParams.set('key', key);
    url.searchParams.set('search', term);
    url.searchParams.set('page_size', String(PAGE_SIZE));
    const signal = AbortSignal.timeout(5000);
    try {
      const response = await fetch(url, { signal, redirect: 'error' });
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        if (response.status === 429 || response.status >= 500)
          throw new ServiceUnavailableException();
        throw new BadGatewayException();
      }
      return parseResponse(await response.json(), key);
    } catch (error) {
      if (
        signal.aborted ||
        (error instanceof DOMException && error.name === 'TimeoutError')
      )
        throw new GatewayTimeoutException();
      if (error instanceof ServiceUnavailableException) throw error;
      throw new BadGatewayException();
    }
  }
}
