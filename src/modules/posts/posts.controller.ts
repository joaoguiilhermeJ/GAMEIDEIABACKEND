import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  UseGuards,
  HttpCode,
  Header,
  applyDecorators,
} from '@nestjs/common';
import {
  ApiTags,
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiOkResponse,
  ApiCreatedResponse,
} from '@nestjs/swagger';
import {
  JwtAuthGuard,
  type AuthenticatedRequest,
} from '../auth/jwt-auth.guard';
import { CreatePostDto, FeedQueryDto, UpdatePostDto } from './posts.dto';
import { PostsService } from './posts.service';
import { PostPageDto, PostResponseDto } from './posts-response.dto';
const privateRoute = () =>
  applyDecorators(
    UseGuards(JwtAuthGuard),
    ApiBearerAuth(),
    ApiResponse({
      status: 401,
      description: 'JWT ausente, inválido ou expirado.',
    }),
  );
const rawgErrors = () =>
  applyDecorators(
    ApiResponse({
      status: 502,
      description: 'Falha de comunicação ou resposta RAWG inválida.',
    }),
    ApiResponse({
      status: 503,
      description: 'RAWG indisponível, cota excedida ou chave ausente.',
    }),
    ApiResponse({ status: 504, description: 'Tempo limite da RAWG.' }),
  );
const uuid = new ParseUUIDPipe({ version: '4' });
@ApiTags('posts')
@ApiResponse({
  status: 400,
  description:
    'Entrada inválida ou combinação de categoria, jogo e gênero inválida.',
})
@ApiResponse({ status: 429, description: 'Limite de requisições excedido.' })
@Controller('posts')
export class PostsController {
  constructor(private readonly posts: PostsService) {}
  @Get()
  @ApiOperation({
    summary: 'Lista o feed público com filtros e paginação',
    description:
      'Filtra por categoria, gênero efetivo e UUID de jogo interno ou referência externa já resolvida. Ordena por data ou curtidas.',
  })
  @ApiOkResponse({ type: PostPageDto })
  list(@Query() query: FeedQueryDto) {
    return this.posts.list(query);
  }
  @Get('mine')
  @privateRoute()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Lista publicações da conta autenticada' })
  @ApiOkResponse({ type: PostPageDto })
  mine(@Query() query: FeedQueryDto, @Req() req: AuthenticatedRequest) {
    return this.posts.list(query, req.user.id);
  }
  @Get(':id')
  @ApiOperation({ summary: 'Consulta publicação pública pelo UUID' })
  @ApiOkResponse({ type: PostResponseDto })
  @ApiResponse({ status: 404, description: 'Publicação não encontrada.' })
  find(@Param('id', uuid) id: string) {
    return this.posts.find(id);
  }
  @Post()
  @privateRoute()
  @rawgErrors()
  @ApiOperation({
    summary: 'Cria IDEA, UPDATE ou COMPLAINT',
    description:
      'UPDATE e COMPLAINT exigem gameId ou externalGame. IDEA sem jogo exige genre. Com jogo, omita genre: ele é derivado do catálogo. gameId e externalGame são mutuamente exclusivos.',
  })
  @ApiCreatedResponse({ type: PostResponseDto })
  @ApiResponse({
    status: 404,
    description: 'Jogo interno ou referência RAWG não encontrado.',
  })
  @ApiResponse({
    status: 409,
    description: 'Autor ou jogo removido durante a operação.',
  })
  create(@Body() input: CreatePostDto, @Req() req: AuthenticatedRequest) {
    return this.posts.create(req.user.id, input);
  }
  @Patch(':id')
  @privateRoute()
  @rawgErrors()
  @ApiOperation({
    summary: 'Edita somente publicação própria',
    description:
      'Exige ao menos um campo. Valida o estado final. Para desvincular jogo, envie gameId: null, categoria IDEA e gênero. Mudança concorrente de categoria ou vínculo gera 409.',
  })
  @ApiOkResponse({ type: PostResponseDto })
  @ApiResponse({ status: 403, description: 'Publicação de outro autor.' })
  @ApiResponse({
    status: 404,
    description: 'Publicação ou jogo não encontrado.',
  })
  @ApiResponse({
    status: 409,
    description:
      'Publicação alterada/removida ou jogo removido durante a operação.',
  })
  update(
    @Param('id', uuid) id: string,
    @Body() input: UpdatePostDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.posts.update(id, req.user.id, input);
  }
  @Delete(':id')
  @privateRoute()
  @HttpCode(204)
  @ApiOperation({
    summary: 'Exclui publicação própria',
    description:
      'Comentários, curtidas da publicação e curtidas dos comentários são removidos em cascata. O jogo é preservado.',
  })
  @ApiResponse({ status: 204, description: 'Publicação excluída.' })
  @ApiResponse({ status: 403, description: 'Publicação de outro autor.' })
  @ApiResponse({ status: 404, description: 'Publicação não encontrada.' })
  @ApiResponse({
    status: 409,
    description: 'Estado alterado durante a operação.',
  })
  remove(@Param('id', uuid) id: string, @Req() req: AuthenticatedRequest) {
    return this.posts.remove(id, req.user.id);
  }
}
