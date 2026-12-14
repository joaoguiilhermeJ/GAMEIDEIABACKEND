import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length, Matches } from 'class-validator';

export class LoginDto {
  @ApiProperty({
    format: 'email',
    description:
      'E-mail consultado em minúsculas e sem espaços nas extremidades.',
  })
  @Transform(({ value }) =>
    typeof value === 'string' && !/\p{Cs}/u.test(value) ? value.trim() : '',
  )
  @IsEmail()
  email!: string;

  @ApiProperty({
    format: 'password',
    writeOnly: true,
    minLength: 1,
    maxLength: 128,
    description:
      'Senha com pelo menos um caractere que não seja espaço em branco. Espaços são preservados.',
  })
  @IsString()
  @Length(1, 128)
  @Matches(/\S/)
  @Matches(/^[^\p{Cs}]+$/u)
  password!: string;
}

export class LoginResponseDto {
  @ApiProperty({ description: 'JWT de acesso assinado com HS256.' })
  accessToken!: string;
  @ApiProperty({ enum: ['Bearer'] })
  tokenType!: 'Bearer';
  @ApiProperty({
    type: 'integer',
    enum: [900],
    description: 'Validade do token em segundos.',
  })
  expiresIn!: number;
}
