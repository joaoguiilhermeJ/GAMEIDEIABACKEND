import { Body, Controller, Post } from '@nestjs/common';
import {
  ApiCreatedResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { RegisterDto, RegisteredUserDto } from './register.dto';
import { RegisterService } from './register.service';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly registration: RegisterService) {}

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
