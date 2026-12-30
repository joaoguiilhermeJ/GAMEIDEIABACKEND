import {
  ApiProperty,
  ApiPropertyOptional,
  PartialType,
  PickType,
} from '@nestjs/swagger';
import { Type, Transform, TransformFnParams } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Matches,
  ValidateNested,
  ValidateIf,
  ValidateBy,
} from 'class-validator';
import { PostCategory } from '../../generated/prisma/enums';
import { CatalogQueryDto } from '../games/catalog.dto';

const trim = ({ value }: TransformFnParams): unknown =>
  typeof value === 'string' ? value.trim() : value;
export class ExternalGameDto {
  @ApiProperty({ enum: ['RAWG'] }) @IsIn(['RAWG']) source!: 'RAWG';
  @ApiProperty({
    description: 'ID RAWG inteiro positivo em texto.',
    example: '22511',
  })
  @IsString()
  @Matches(/^[1-9]\d{0,15}$/)
  @ValidateBy({
    name: 'isSafeIntegerString',
    validator: {
      validate: (value: unknown) =>
        typeof value === 'string' && Number.isSafeInteger(Number(value)),
    },
  })
  externalId!: string;
}

export class CreatePostDto {
  @ApiProperty({ enum: PostCategory })
  @IsEnum(PostCategory)
  category!: PostCategory;
  @ApiProperty({ minLength: 1, maxLength: 200 })
  @Transform(trim)
  @IsString()
  @Matches(/^[^\p{Cc}\p{Cs}]+$/u)
  @MaxLength(200)
  title!: string;
  @ApiProperty({ minLength: 1, maxLength: 10000 })
  @Transform(trim)
  @IsString()
  @Matches(/^(?:[^\p{Cc}\p{Cs}]|[\n\r\t])+$/u)
  @MaxLength(10000)
  content!: string;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    maxLength: 60,
    description:
      'Obrigatório para IDEA sem jogo. Com jogo, o gênero é derivado do catálogo.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Matches(/^[^\p{Cc}\p{Cs}]+$/u)
  @MaxLength(60)
  genre?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    format: 'uuid',
    description:
      'UUID de jogo interno. null desvincula o jogo no PATCH, se o estado final for válido.',
  })
  @IsOptional()
  @IsUUID('4')
  gameId?: string | null;
  @ApiPropertyOptional({
    type: ExternalGameDto,
    description:
      'Alternativa a gameId. Resolve ou reutiliza um jogo RAWG; não aceita metadados do cliente.',
  })
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => ExternalGameDto)
  externalGame?: ExternalGameDto;
}
export class UpdatePostDto extends PartialType(CreatePostDto, {
  skipNullProperties: false,
}) {}
export class FeedQueryDto extends PickType(CatalogQueryDto, [
  'page',
  'pageSize',
  'genre',
] as const) {
  @ApiPropertyOptional({ enum: PostCategory })
  @IsOptional()
  @IsEnum(PostCategory)
  category?: PostCategory;
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  gameId?: string;
  @ApiPropertyOptional({
    enum: ['recent', 'popular'],
    default: 'recent',
    description:
      'Mais recentes ou mais curtidas, com desempate por data e UUID.',
  })
  @IsIn(['recent', 'popular'])
  sort: 'recent' | 'popular' = 'recent';
}
