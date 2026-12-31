import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, type TransformFnParams } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

function trim({ value }: TransformFnParams): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function decimal({ value }: TransformFnParams): unknown {
  return typeof value === 'string' && /^[1-9]\d*$/.test(value)
    ? Number(value)
    : value;
}

export class CreateGameDto {
  @ApiProperty({ minLength: 1, maxLength: 120 })
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  @Matches(/^[^\p{Cc}\p{Cs}]+$/u)
  name!: string;

  @ApiProperty({ minLength: 1, maxLength: 60 })
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  @Matches(/^[^\p{Cc}\p{Cs}]+$/u)
  genre!: string;

  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 4000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(4000)
  @Matches(/^(?:[^\p{Cc}\p{Cs}]|[\n\r\t])+$/u)
  description?: string | null;

  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'uri',
    maxLength: 2048,
    description: 'HTTPS sem credenciais.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2048)
  @Matches(/^[^\p{Cc}\p{Cs}\\]+$/u)
  @IsUrl({ protocols: ['https'], require_protocol: true, disallow_auth: true })
  linkUrl?: string | null;
}

export class UpdateGameDto extends PartialType(CreateGameDto, {
  skipNullProperties: false,
}) {}

export class CatalogQueryDto {
  @ApiPropertyOptional({ minLength: 1, maxLength: 120 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  @Matches(/^[^\p{Cc}\p{Cs}]+$/u)
  q?: string;

  @ApiPropertyOptional({ minLength: 1, maxLength: 60 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  @Matches(/^[^\p{Cc}\p{Cs}]+$/u)
  genre?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 10000, default: 1 })
  @Transform(decimal)
  @IsInt()
  @Min(1)
  @Max(10000)
  page = 1;

  @ApiPropertyOptional({ minimum: 1, maximum: 50, default: 10 })
  @Transform(decimal)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize = 10;
}

export class PublicCatalogQueryDto extends CatalogQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Filtra jogos de um desenvolvedor.',
  })
  @IsOptional()
  @IsUUID('4')
  developerId?: string;
}

export class CatalogGameDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;
  @ApiProperty()
  name!: string;
  @ApiProperty()
  genre!: string;
  @ApiProperty({ type: String, nullable: true })
  description!: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'uri' })
  imageUrl!: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'uri' })
  linkUrl!: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'uuid' })
  developerId!: string | null;
  @ApiProperty({ type: String, nullable: true })
  developer!: string | null;
  @ApiProperty({ minimum: 0 })
  posts!: number;
}

class PaginationDto {
  @ApiProperty()
  page!: number;
  @ApiProperty()
  pageSize!: number;
  @ApiProperty()
  totalItems!: number;
  @ApiProperty()
  totalPages!: number;
}

export class CatalogPageDto {
  @ApiProperty({ type: [CatalogGameDto] })
  items!: CatalogGameDto[];
  @ApiProperty()
  pagination!: PaginationDto;
}
