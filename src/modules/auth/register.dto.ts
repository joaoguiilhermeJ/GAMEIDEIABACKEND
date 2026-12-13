import { ApiProperty } from '@nestjs/swagger';
import type { UserRole } from '../../generated/prisma/enums';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  NotContains,
  IsString,
  Length,
  Matches,
} from 'class-validator';

export class RegisterDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 100,
    description:
      'Nome não vazio. Espaços nas extremidades são removidos antes de salvar.',
  })
  @IsString()
  @Length(1, 100)
  @Matches(/\S/)
  @NotContains('\0')
  @Matches(/^[^\p{Cs}]+$/u)
  name!: string;

  @ApiProperty({
    format: 'email',
    description:
      'Endereço único, salvo em minúsculas e sem espaços nas extremidades.',
  })
  @Transform(({ value }) =>
    typeof value === 'string' && !/\p{Cs}/u.test(value) ? value.trim() : '',
  )
  @IsEmail()
  email!: string;

  @ApiProperty({
    minLength: 15,
    maxLength: 128,
    format: 'password',
    writeOnly: true,
    description:
      'Deve conter pelo menos um caractere que não seja espaço em branco. Espaços são preservados.',
  })
  @IsString()
  @Length(15, 128)
  @Matches(/\S/)
  @Matches(/^[^\p{Cs}]+$/u)
  password!: string;
}

export class RegisteredUserDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ format: 'email' })
  email!: string;

  @ApiProperty({ enum: ['PLAYER'] })
  role!: UserRole;
}
