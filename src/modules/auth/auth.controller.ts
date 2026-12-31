import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { JwtAuthGuard, type AuthenticatedRequest } from './jwt-auth.guard';
import { LoginDto, LoginResponseDto } from './login.dto';
import { LoginService } from './login.service';
import { RegisterDto, RegisteredUserDto } from './register.dto';
import { RegisterService } from './register.service';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly registration: RegisterService,
    private readonly authentication: LoginService,
  ) {}

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @Header('Cache-Control', 'no-store')
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Consulta os dados atuais do usuário autenticado',
    description:
      'Use o accessToken do login. Exemplo: GET /api/v1/auth/me com Authorization: Bearer <accessToken>. No Swagger, informe apenas o token em Authorize.',
  })
  @ApiOkResponse({
    description: 'Conta correspondente ao JWT.',
    headers: {
      'Cache-Control': { schema: { type: 'string', enum: ['no-store'] } },
    },
    schema: {
      type: 'object',
      required: ['id', 'name', 'email', 'role'],
      additionalProperties: false,
      properties: {
        id: { type: 'string', format: 'uuid' },
        name: { type: 'string', example: 'Ana' },
        email: { type: 'string', format: 'email', example: 'ana@example.org' },
        role: { type: 'string', enum: ['PLAYER', 'DEVELOPER'] },
      },
    },
  })
  @ApiResponse({
    status: 401,
    description:
      'Credencial ausente, ambígua, inválida ou expirada, ou conta inexistente.',
    example: { statusCode: 401, message: 'Unauthorized' },
  })
  me(@Req() request: AuthenticatedRequest) {
    return request.user;
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Autentica um usuário',
    description:
      'Rota pública. Aceita somente email e password. O JWT identifica o usuário pelo campo sub e expira em 15 minutos.',
  })
  @ApiOkResponse({
    description: 'Login efetuado.',
    type: LoginResponseDto,
    headers: {
      'Cache-Control': { schema: { type: 'string', enum: ['no-store'] } },
    },
  })
  @ApiResponse({
    status: 400,
    description: 'Campo ausente, inválido ou extra, inclusive role.',
  })
  @ApiResponse({ status: 401, description: 'Credenciais inválidas.' })
  @ApiResponse({
    status: 429,
    description:
      'Limite de 10 requisições de login por minuto por IP e instância excedido.',
  })
  @ApiResponse({
    status: 503,
    description:
      'Capacidade temporária de verificação de senha excedida. Tente novamente depois.',
  })
  @ApiResponse({
    status: 500,
    description: 'Falha interna ao autenticar o usuário.',
  })
  login(@Body() input: LoginDto): Promise<LoginResponseDto> {
    return this.authentication.login(input);
  }

  @Post('register')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({
    summary: 'Cadastra um jogador',
    description:
      'Rota pública. Aceita somente name, email e password. O servidor define o papel PLAYER e não emite token.',
  })
  @ApiCreatedResponse({
    description: 'Jogador cadastrado.',
    type: RegisteredUserDto,
  })
  @ApiResponse({
    status: 400,
    description:
      'Campo ausente, inválido ou extra, inclusive role. Os códigos de validação ficam em details por campo.',
  })
  @ApiResponse({
    status: 409,
    description: 'E-mail já cadastrado após normalização.',
  })
  @ApiResponse({
    status: 429,
    description:
      'Limite de 10 cadastros por minuto por IP e instância excedido.',
  })
  @ApiResponse({
    status: 503,
    description:
      'Capacidade temporária de geração de hash excedida. Tente novamente depois.',
  })
  @ApiResponse({
    status: 500,
    description: 'Falha interna ao cadastrar o jogador.',
  })
  register(@Body() input: RegisterDto): Promise<RegisteredUserDto> {
    return this.registration.register(input);
  }
}
