import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, Length, Matches } from 'class-validator';

export class ForgotPasswordDto {
  @ApiProperty({ format: 'email' })
  @Transform(({ value }) =>
    typeof value === 'string' && !/\p{Cs}/u.test(value) ? value.trim() : '',
  )
  @IsEmail()
  email!: string;
}

export class ResetPasswordDto {
  @ApiProperty({
    writeOnly: true,
    minLength: 43,
    maxLength: 43,
    description: 'Token de recuperação recebido por e-mail, sem alterações.',
  })
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/)
  token!: string;

  @ApiProperty({
    format: 'password',
    writeOnly: true,
    minLength: 15,
    maxLength: 128,
    description:
      'Espaços são preservados; exige ao menos um caractere não branco.',
  })
  @IsString()
  @Length(15, 128)
  @Matches(/\S/)
  @Matches(/^[^\p{Cs}]+$/u)
  newPassword!: string;
}

export class ForgotPasswordResponseDto {
  @ApiProperty({
    example:
      'Se houver uma conta com esse e-mail, você receberá instruções de recuperação.',
  })
  message!: string;
}
