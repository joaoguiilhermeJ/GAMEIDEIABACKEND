import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  PublicDeveloperDto,
  PublicDevelopersPageDto,
  PublicDevelopersQueryDto,
} from './public-developers.dto';
import { PublicDevelopersService } from './public-developers.service';

@ApiTags('developers')
@ApiResponse({
  status: 400,
  description: 'UUID, busca, ordenação ou paginação inválida.',
})
@ApiResponse({ status: 429, description: 'Limite de requisições excedido.' })
@Controller('developers')
export class PublicDevelopersController {
  constructor(private readonly developers: PublicDevelopersService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista perfis públicos de desenvolvedores',
    description:
      'Ordenação popular por seguidores ou recent pela criação da conta, com desempate por ID. q pesquisa literalmente trecho do nome.',
  })
  @ApiOkResponse({ type: PublicDevelopersPageDto })
  list(@Query() query: PublicDevelopersQueryDto) {
    return this.developers.list(query);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Consulta perfil público sem dados privados da conta',
  })
  @ApiOkResponse({ type: PublicDeveloperDto })
  @ApiResponse({
    status: 404,
    description: 'Perfil de desenvolvedor inexistente.',
  })
  find(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.developers.find(id);
  }
}
