import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Put,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { imageSizeLimits } from '../../infrastructure/storage/image-policy';
import {
  JwtAuthGuard,
  type AuthenticatedRequest,
} from '../auth/jwt-auth.guard';
import { AvatarsService } from './avatars.service';

class EmptyAvatarInput {}
class AvatarResponse {
  @ApiProperty({ type: String, nullable: true }) avatarUrl!: string | null;
}
@ApiTags('users')
@ApiBearerAuth()
@ApiOkResponse({ type: AvatarResponse })
@ApiResponse({
  status: 401,
  description: 'JWT inválido/ausente ou conta removida.',
})
@ApiResponse({
  status: 404,
  description: 'Conta removida após a autenticação.',
})
@ApiResponse({ status: 429, description: 'Limite de requisições excedido.' })
@UseGuards(JwtAuthGuard)
@Controller('users/me/avatar')
export class AvatarsController {
  constructor(private readonly avatars: AvatarsService) {}
  @Get()
  @ApiOperation({ summary: 'Consulta a foto pessoal da conta autenticada' })
  @ApiOkResponse({
    type: AvatarResponse,
    headers: {
      'Cache-Control': { schema: { type: 'string', enum: ['no-store'] } },
    },
  })
  @Header('Cache-Control', 'no-store')
  get(@Req() req: AuthenticatedRequest) {
    return this.avatars.get(req.user.id);
  }
  @Put()
  @ApiOperation({
    summary: 'Substitui a foto pessoal da conta autenticada',
    description:
      'PLAYER e DEVELOPER. Exatamente um arquivo photo, JPEG/PNG/WebP até 2 MiB (2.097.152 bytes), sem campos extras. Normaliza para WebP. Limite de dez uploads por minuto por IP. Não altera a logo do perfil de desenvolvedor.',
  })
  @ApiResponse({
    status: 400,
    description: 'Arquivo ausente ou multipart inválido.',
  })
  @ApiResponse({
    status: 409,
    description: 'A referência mudou durante o upload.',
  })
  @ApiResponse({ status: 413, description: 'Imagem excede 2 MiB.' })
  @ApiResponse({
    status: 415,
    description: 'MIME, formato ou conteúdo inválido.',
  })
  @ApiResponse({ status: 502, description: 'Falha no envio ao armazenamento.' })
  @ApiResponse({ status: 503, description: 'Armazenamento desabilitado.' })
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['photo'],
      additionalProperties: false,
      properties: {
        photo: {
          type: 'string',
          format: 'binary',
          description: 'JPEG, PNG ou WebP de até 2 MiB.',
        },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('photo', {
      limits: {
        files: 1,
        fields: 0,
        parts: 2,
        fileSize: imageSizeLimits.avatar + 1,
      },
    }),
  )
  replace(
    @Req() req: AuthenticatedRequest,
    @UploadedFile() file?: { buffer: Buffer; mimetype: string },
  ) {
    if (!file) throw new BadRequestException();
    return this.avatars.replace(req.user.id, {
      buffer: file.buffer,
      mimeType: file.mimetype,
    });
  }
  @Delete()
  @ApiOperation({ summary: 'Remove a foto pessoal da conta autenticada' })
  @ApiBody({
    required: false,
    schema: { type: 'object', additionalProperties: false },
  })
  @ApiResponse({ status: 400, description: 'Corpo contém campos extras.' })
  @ApiResponse({
    status: 409,
    description: 'A referência mudou durante a remoção.',
  })
  remove(@Req() req: AuthenticatedRequest, @Body() _body: EmptyAvatarInput) {
    void _body;
    return this.avatars.replace(req.user.id, null);
  }
}
