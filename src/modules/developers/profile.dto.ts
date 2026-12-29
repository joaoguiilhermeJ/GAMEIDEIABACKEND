import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
} from 'class-validator';

export class ProfileInputDto {
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    minLength: 1,
    maxLength: 1000,
    description:
      'Texto sem caracteres de controle e com pelo menos um caractere diferente de espaço.',
    example: 'Crio jogos de aventura.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @Matches(/\S/)
  @Matches(/^[^\p{Cc}\p{Cs}]+$/u)
  bio?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'uri',
    maxLength: 2048,
    description: 'Endereço HTTPS sem credenciais.',
    example: 'https://example.org',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2048)
  @Matches(/^[^\p{Cc}\p{Cs}\\]+$/u)
  @IsUrl({ protocols: ['https'], require_protocol: true, disallow_auth: true })
  websiteUrl?: string | null;
}

export class ProfileResponseDto {
  @ApiProperty({ type: String, nullable: true })
  bio!: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'uri' })
  websiteUrl!: string | null;
  @ApiProperty({
    type: String,
    nullable: true,
    format: 'uri',
    readOnly: true,
    description: 'Referência do avatar gerenciada pelo servidor.',
  })
  avatarUrl!: string | null;
}
