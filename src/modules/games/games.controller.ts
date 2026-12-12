import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiQuery,
  ApiOkResponse,
  ApiResponse,
} from '@nestjs/swagger';
import { GamesService } from './games.service';
import { SearchGamesDto } from './search-games.dto';

@ApiTags('games')
@Controller('games')
export class GamesController {
  constructor(private readonly games: GamesService) {}

  @Get('search')
  @ApiOperation({
    summary: 'Pesquisa jogos por nome na RAWG',
    description:
      'Primeira página, sem persistência. Exiba crédito e link ativo para a RAWG em cada página que usar dados ou imagens.',
  })
  @ApiQuery({
    name: 'q',
    required: true,
    description: 'Nome do jogo, sem espaços nas extremidades.',
    schema: {
      type: 'string',
      minLength: 1,
      maxLength: 100,
      example: 'minecraft',
    },
  })
  @ApiOkResponse({
    description: 'Até dez jogos. A lista pode estar vazia.',
    schema: {
      type: 'object',
      required: ['items', 'pagination'],
      properties: {
        items: {
          type: 'array',
          maxItems: 10,
          items: {
            type: 'object',
            required: [
              'externalId',
              'name',
              'genre',
              'imageUrl',
              'source',
              'attributionUrl',
            ],
            properties: {
              externalId: { type: 'string', example: '22511' },
              name: { type: 'string', example: 'Minecraft' },
              genre: {
                type: 'string',
                nullable: true,
                description: 'Primeiro gênero informado pela RAWG.',
              },
              imageUrl: { type: 'string', format: 'uri', nullable: true },
              source: { type: 'string', enum: ['RAWG'] },
              attributionUrl: {
                type: 'string',
                format: 'uri',
                enum: ['https://rawg.io/'],
              },
            },
          },
        },
        pagination: {
          type: 'object',
          required: ['page', 'pageSize', 'totalItems', 'totalPages'],
          properties: {
            page: { type: 'integer', enum: [1] },
            pageSize: { type: 'integer', enum: [10] },
            totalItems: { type: 'integer', minimum: 0 },
            totalPages: { type: 'integer', minimum: 0 },
          },
        },
      },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Termo ausente, inválido ou parâmetro extra.',
  })
  @ApiResponse({
    status: 429,
    description: 'Limite local de requisições atingido.',
  })
  @ApiResponse({
    status: 502,
    description: 'Falha de comunicação ou resposta inválida da RAWG.',
  })
  @ApiResponse({
    status: 503,
    description: 'Chave ausente, cota excedida ou RAWG indisponível.',
  })
  @ApiResponse({
    status: 504,
    description: 'A consulta atingiu o limite de cinco segundos.',
  })
  search(@Query() query: SearchGamesDto) {
    return this.games.search(query.q);
  }
}
