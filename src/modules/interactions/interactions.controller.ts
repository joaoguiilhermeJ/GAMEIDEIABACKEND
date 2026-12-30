import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  UseGuards,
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
import {
  CommentsQueryDto,
  CreateCommentDto,
  LikeDto,
} from './interactions.dto';
import { InteractionsService } from './interactions.service';
import {
  CommentPageDto,
  CommentResponseDto,
  LikeStateDto,
} from './interactions-response.dto';
import { OptionalJwtGuard, type ViewerRequest } from './optional-jwt.guard';

const privateRoute = () =>
  applyDecorators(UseGuards(JwtAuthGuard), ApiBearerAuth());
const publicState = () =>
  applyDecorators(
    UseGuards(OptionalJwtGuard),
    Header('Cache-Control', 'no-store'),
  );
const uuid = new ParseUUIDPipe({ version: '4' });
@ApiTags('interactions')
@ApiResponse({ status: 400, description: 'Entrada inválida ou campo extra.' })
@ApiResponse({
  status: 401,
  description: 'JWT informado inválido/expirado ou JWT obrigatório ausente.',
})
@ApiResponse({
  status: 404,
  description: 'Alvo não encontrado ou removido durante a operação.',
})
@ApiResponse({ status: 429, description: 'Limite de requisições excedido.' })
@Controller()
export class InteractionsController {
  constructor(private readonly interactions: InteractionsService) {}

  @Get('posts/:id/comments')
  @publicState()
  @ApiOperation({
    summary: 'Lista comentários por recentes ou curtidas',
    description:
      'JWT opcional personaliza liked. Sem JWT, liked é false. Data e UUID decrescentes desempatam a ordenação.',
    security: [{}, { bearer: [] }],
  })
  @ApiOkResponse({ type: CommentPageDto })
  list(
    @Param('id', uuid) id: string,
    @Query() query: CommentsQueryDto,
    @Req() req: ViewerRequest,
  ) {
    return this.interactions.list(id, query, req.user?.id);
  }

  @Post('posts/:id/comments')
  @privateRoute()
  @ApiOperation({ summary: 'Cria comentário como a conta autenticada' })
  @ApiCreatedResponse({ type: CommentResponseDto })
  create(
    @Param('id', uuid) id: string,
    @Body() input: CreateCommentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.interactions.comment(id, req.user.id, input.content);
  }

  @Get('posts/:id/like')
  @publicState()
  @ApiOperation({
    summary: 'Consulta contagem e curtida atual da publicação',
    security: [{}, { bearer: [] }],
  })
  @ApiOkResponse({ type: LikeStateDto })
  postState(
    @Param('id', uuid) id: string,
    @Req() req: ViewerRequest,
    @Query() query: LikeDto,
  ) {
    void query;
    return this.interactions.postState(id, req.user?.id);
  }

  @Get('comments/:id/like')
  @publicState()
  @ApiOperation({
    summary: 'Consulta contagem e curtida atual do comentário',
    security: [{}, { bearer: [] }],
  })
  @ApiOkResponse({ type: LikeStateDto })
  commentState(
    @Param('id', uuid) id: string,
    @Req() req: ViewerRequest,
    @Query() query: LikeDto,
  ) {
    void query;
    return this.interactions.commentState(id, req.user?.id);
  }

  @Put('posts/:id/like')
  @privateRoute()
  @ApiOperation({ summary: 'Curte publicação de forma idempotente' })
  @ApiOkResponse({ type: LikeStateDto })
  likePost(
    @Param('id', uuid) id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: LikeDto,
  ) {
    void body;
    return this.interactions.postLike(id, req.user.id, true);
  }

  @Delete('posts/:id/like')
  @privateRoute()
  @ApiOperation({ summary: 'Remove somente a curtida da conta autenticada' })
  @ApiOkResponse({ type: LikeStateDto })
  unlikePost(
    @Param('id', uuid) id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: LikeDto,
  ) {
    void body;
    return this.interactions.postLike(id, req.user.id, false);
  }

  @Put('comments/:id/like')
  @privateRoute()
  @ApiOperation({ summary: 'Curte comentário de forma idempotente' })
  @ApiOkResponse({ type: LikeStateDto })
  likeComment(
    @Param('id', uuid) id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: LikeDto,
  ) {
    void body;
    return this.interactions.commentLike(id, req.user.id, true);
  }

  @Delete('comments/:id/like')
  @privateRoute()
  @ApiOperation({ summary: 'Remove somente a própria curtida do comentário' })
  @ApiOkResponse({ type: LikeStateDto })
  unlikeComment(
    @Param('id', uuid) id: string,
    @Req() req: AuthenticatedRequest,
    @Body() body: LikeDto,
  ) {
    void body;
    return this.interactions.commentLike(id, req.user.id, false);
  }
}
