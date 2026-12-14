import {
  Body,
  Controller,
  Header,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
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
    status: 500,
    description: 'Falha interna ao autenticar o usuário.',
  })
  login(@Body() input: LoginDto): Promise<LoginResponseDto> {
    return this.authentication.login(input);
  }

  @Post('register')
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
      'Limite de 120 requisições por minuto por cliente e rota excedido.',
  })
  @ApiResponse({
    status: 500,
    description: 'Falha interna ao cadastrar o jogador.',
  })
  register(@Body() input: RegisterDto): Promise<RegisteredUserDto> {
    return this.registration.register(input);
  }
}
