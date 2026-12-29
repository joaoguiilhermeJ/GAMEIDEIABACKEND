import {
  Body,
  Controller,
  Get,
  Header,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import {
  JwtAuthGuard,
  type AuthenticatedRequest,
} from '../auth/jwt-auth.guard';
import { DevelopersService } from './developers.service';
import { ProfileInputDto, ProfileResponseDto } from './profile.dto';

@ApiTags('developers')
@ApiBearerAuth()
@ApiResponse({
  status: 401,
  description: 'Token ausente, inválido ou expirado, ou conta inexistente.',
})
@ApiResponse({ status: 429, description: 'Limite de requisições excedido.' })
@ApiResponse({
  status: 500,
  description: 'Falha interna ao processar o perfil.',
})
@Controller('developers')
@UseGuards(JwtAuthGuard)
export class DevelopersController {
  constructor(private readonly developers: DevelopersService) {}

  @Post('profile')
  @ApiOperation({
    summary: 'Cria o perfil da conta autenticada',
    description:
      'Aceita {} ou os campos bio e websiteUrl. O servidor cria o perfil e atribui DEVELOPER na mesma transação. Consulte /api/v1/auth/me com o mesmo token para verificar o papel.',
  })
  @ApiCreatedResponse({
    type: ProfileResponseDto,
    description: 'Perfil criado e papel atualizado.',
  })
  @ApiResponse({
    status: 400,
    description:
      'Campo inválido ou extra, incluindo role, user_id e avatarUrl.',
  })
  @ApiResponse({ status: 409, description: 'Esta conta já possui um perfil.' })
  create(
    @Req() request: AuthenticatedRequest,
    @Body() input: ProfileInputDto,
  ): Promise<ProfileResponseDto> {
    return this.developers.create(request.user.id, input);
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Consulta o próprio perfil de desenvolvedor' })
  @ApiOkResponse({
    type: ProfileResponseDto,
    headers: {
      'Cache-Control': { schema: { type: 'string', enum: ['no-store'] } },
    },
  })
  @ApiResponse({ status: 404, description: 'A conta ainda não possui perfil.' })
  me(@Req() request: AuthenticatedRequest): Promise<ProfileResponseDto> {
    return this.developers.find(request.user.id);
  }

  @Patch('me')
  @ApiOperation({
    summary: 'Atualiza o próprio perfil de desenvolvedor',
    description:
      'Envie bio, websiteUrl ou ambos. Omitir um campo preserva o valor atual. Enviar null limpa o campo.',
  })
  @ApiBody({
    schema: {
      allOf: [{ $ref: getSchemaPath(ProfileInputDto) }],
      minProperties: 1,
    },
  })
  @ApiOkResponse({
    type: ProfileResponseDto,
    description: 'Perfil atualizado.',
  })
  @ApiResponse({
    status: 400,
    description: 'Corpo vazio ou campo inválido ou extra.',
  })
  @ApiResponse({ status: 404, description: 'A conta ainda não possui perfil.' })
  update(
    @Req() request: AuthenticatedRequest,
    @Body() input: ProfileInputDto,
  ): Promise<ProfileResponseDto> {
    return this.developers.update(request.user.id, input);
  }
}
