import {
  Body,
  CanActivate,
  Controller,
  Delete,
  HttpCode,
  ExecutionContext,
  Get,
  Header,
  Injectable,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  applyDecorators,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  JwtAuthGuard,
  type AuthenticatedRequest,
} from '../auth/jwt-auth.guard';
import {
  CatalogGameDto,
  CatalogPageDto,
  CatalogQueryDto,
  PublicCatalogQueryDto,
  CreateGameDto,
  UpdateGameDto,
} from './catalog.dto';
import { CatalogService } from './catalog.service';

@Injectable()
class DeveloperGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    return (
      context.switchToHttp().getRequest<AuthenticatedRequest>().user.role ===
      'DEVELOPER'
    );
  }
}

function DeveloperOnly() {
  return applyDecorators(
    UseGuards(JwtAuthGuard, DeveloperGuard),
    ApiBearerAuth(),
    ApiResponse({ status: 401, description: 'JWT ausente ou inválido.' }),
    ApiResponse({
      status: 403,
      description: 'Papel insuficiente ou jogo de outro proprietário.',
    }),
  );
}

@ApiTags('games')
@ApiResponse({ status: 400, description: 'Entrada inválida.' })
@ApiResponse({ status: 429, description: 'Limite de requisições excedido.' })
@Controller('games')
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista jogos internos por trecho do nome e gênero exato',
    description:
      'Busca local sem importar resultados RAWG. page inicia em 1; pageSize aceita de 1 a 50 (padrão 10).',
  })
  @ApiOkResponse({ type: CatalogPageDto })
  list(@Query() query: PublicCatalogQueryDto) {
    return this.catalog.list(query);
  }

  @Get('mine')
  @DeveloperOnly()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Lista os jogos da conta desenvolvedora' })
  @ApiOkResponse({ type: CatalogPageDto })
  mine(@Req() req: AuthenticatedRequest, @Query() query: CatalogQueryDto) {
    return this.catalog.list(query, req.user.id);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Consulta um jogo interno' })
  @ApiOkResponse({ type: CatalogGameDto })
  @ApiResponse({ status: 404, description: 'Jogo interno não encontrado.' })
  find(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string) {
    return this.catalog.find(id);
  }

  @Post()
  @DeveloperOnly()
  @ApiOperation({ summary: 'Cadastra jogo próprio' })
  @ApiCreatedResponse({ type: CatalogGameDto })
  @ApiResponse({
    status: 409,
    description: 'Perfil de desenvolvedor indisponível.',
  })
  create(@Req() req: AuthenticatedRequest, @Body() input: CreateGameDto) {
    return this.catalog.create(req.user.id, input);
  }

  @Patch(':id')
  @DeveloperOnly()
  @ApiOperation({
    summary: 'Edita jogo próprio',
    description: 'Envie ao menos um campo. null limpa description e linkUrl.',
  })
  @ApiOkResponse({ type: CatalogGameDto })
  @ApiResponse({ status: 404, description: 'Jogo interno não encontrado.' })
  update(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: AuthenticatedRequest,
    @Body() input: UpdateGameDto,
  ) {
    return this.catalog.update(id, req.user.id, input);
  }

  @Delete(':id')
  @DeveloperOnly()
  @HttpCode(204)
  @ApiOperation({
    summary: 'Exclui jogo próprio sem publicações',
    description:
      'Publicações vinculadas impedem a exclusão com 409, inclusive sob concorrência. O jogo e suas publicações são preservados.',
  })
  @ApiResponse({ status: 204, description: 'Jogo excluído.' })
  @ApiResponse({ status: 404, description: 'Jogo interno não encontrado.' })
  @ApiResponse({ status: 409, description: 'Jogo com publicações associadas.' })
  remove(
    @Param('id', new ParseUUIDPipe({ version: '4' })) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.catalog.remove(id, req.user.id);
  }
}
