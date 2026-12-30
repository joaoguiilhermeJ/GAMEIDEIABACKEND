import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Transform, TransformFnParams } from 'class-transformer';
import { IsIn, IsString, Matches, MaxLength } from 'class-validator';
import { CatalogQueryDto } from '../games/catalog.dto';

export class CommentsQueryDto extends PickType(CatalogQueryDto, [
  'page',
  'pageSize',
] as const) {
  @ApiPropertyOptional({ enum: ['recent', 'popular'], default: 'recent' })
  @IsIn(['recent', 'popular'])
  sort: 'recent' | 'popular' = 'recent';
}
export class CreateCommentDto {
  @ApiProperty({ minLength: 1, maxLength: 4000 })
  @Transform(({ value }: TransformFnParams): unknown =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Matches(/^(?:[^\p{Cc}\p{Cs}]|[\n\r\t])+$/u)
  @MaxLength(4000)
  content!: string;
}
export class LikeDto {}
