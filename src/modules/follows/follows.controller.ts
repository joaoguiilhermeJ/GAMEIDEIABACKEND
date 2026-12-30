import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProperty,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  JwtAuthGuard,
  type AuthenticatedRequest,
} from '../auth/jwt-auth.guard';
import { FollowInputDto, FollowPageDto } from './follows.dto';
import { FollowsService } from './follows.service';

class FollowStateResponse {
  @ApiProperty() following!: boolean;
  @ApiProperty({ minimum: 0 }) followers!: number;
}
class FollowPaginationResponse {
  @ApiProperty({ minimum: 1, maximum: 10000 }) page!: number;
  @ApiProperty({ minimum: 1, maximum: 50 }) pageSize!: number;
  @ApiProperty({ minimum: 0 }) totalItems!: number;
  @ApiProperty({ minimum: 0 }) totalPages!: number;
}
class FollowIdentityResponse {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) avatarUrl!: string | null;
  @ApiProperty({ format: 'date-time' }) since!: string;
}
class FollowerResponse extends FollowIdentityResponse {
  @ApiProperty({ enum: ['PLAYER', 'DEVELOPER'] }) role!: string;
}
class FollowingResponse extends FollowIdentityResponse {
  @ApiProperty({ type: String, nullable: true }) studioLogoUrl!: string | null;
  @ApiProperty({ minimum: 0 }) followers!: number;
}
class FollowersPageResponse {
  @ApiProperty({ type: [FollowerResponse] }) items!: FollowerResponse[];
  @ApiProperty({ type: FollowPaginationResponse })
  pagination!: FollowPaginationResponse;
}
class FollowingPageResponse {
  @ApiProperty({ type: [FollowingResponse] }) items!: FollowingResponse[];
  @ApiProperty({ type: FollowPaginationResponse })
  pagination!: FollowPaginationResponse;
}

const uuid = new ParseUUIDPipe({ version: '4' });
@ApiTags('developers')
@ApiBearerAuth()
@ApiResponse({ status: 400, description: 'UUID, paginação ou corpo inválido.' })
@ApiResponse({
  status: 401,
  description: 'JWT inválido/ausente ou conta removida.',
})
@ApiResponse({ status: 429, description: 'Limite de requisições excedido.' })
@Controller('developers')
@UseGuards(JwtAuthGuard)
export class FollowsController {
  constructor(private readonly follows: FollowsService) {}
  @Get('me/following')
  @ApiOperation({
    summary: 'Lista desenvolvedores seguidos pela conta autenticada',
    description:
      'PLAYER e DEVELOPER. Ordenação por data decrescente, com desempate por ID decrescente. page padrão 1 e pageSize padrão 10.',
  })
  @ApiOkResponse({ type: FollowingPageResponse })
  following(@Req() req: AuthenticatedRequest, @Query() query: FollowPageDto) {
    return this.follows.following(req.user.id, query);
  }
  @Get(':id/followers')
  @ApiOperation({
    summary: 'Lista seguidores do perfil de desenvolvedor',
    description:
      'Exige JWT de qualquer papel. Ordenação por data decrescente, com desempate por ID decrescente.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID v4 do desenvolvedor.',
  })
  @ApiOkResponse({ type: FollowersPageResponse })
  @ApiResponse({
    status: 404,
    description: 'Perfil de desenvolvedor inexistente.',
  })
  followers(@Param('id', uuid) id: string, @Query() query: FollowPageDto) {
    return this.follows.followers(id, query);
  }
  @Put(':id/follow')
  @ApiOperation({
    summary: 'Segue um desenvolvedor',
    description:
      'Operação idempotente para PLAYER e DEVELOPER. Usa somente a identidade autenticada. Seguir a própria conta gera 400.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID v4 do desenvolvedor.',
  })
  @ApiBody({
    required: false,
    schema: { type: 'object', additionalProperties: false },
  })
  @ApiOkResponse({ type: FollowStateResponse })
  @ApiResponse({
    status: 404,
    description: 'Perfil de desenvolvedor inexistente.',
  })
  follow(
    @Req() req: AuthenticatedRequest,
    @Param('id', uuid) id: string,
    @Body() _body: FollowInputDto,
  ) {
    void _body;
    return this.follows.change(req.user.id, id, true);
  }
  @Delete(':id/follow')
  @ApiOperation({
    summary: 'Deixa de seguir um desenvolvedor',
    description:
      'Operação idempotente para PLAYER e DEVELOPER. Usa somente a identidade autenticada. A própria conta como alvo gera 400.',
  })
  @ApiParam({
    name: 'id',
    format: 'uuid',
    description: 'UUID v4 do desenvolvedor.',
  })
  @ApiBody({
    required: false,
    schema: { type: 'object', additionalProperties: false },
  })
  @ApiOkResponse({ type: FollowStateResponse })
  @ApiResponse({
    status: 404,
    description: 'Perfil de desenvolvedor inexistente.',
  })
  unfollow(
    @Req() req: AuthenticatedRequest,
    @Param('id', uuid) id: string,
    @Body() _body: FollowInputDto,
  ) {
    void _body;
    return this.follows.change(req.user.id, id, false);
  }
}
