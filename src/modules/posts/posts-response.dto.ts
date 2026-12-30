import { ApiProperty } from '@nestjs/swagger';
import { PostCategory } from '../../generated/prisma/enums';

class PostAuthorDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;
  @ApiProperty()
  name!: string;
  @ApiProperty({ type: String, nullable: true, format: 'uri' })
  avatarUrl!: string | null;
}

class PostGameDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;
  @ApiProperty()
  name!: string;
  @ApiProperty()
  genre!: string;
  @ApiProperty({ type: String, nullable: true, format: 'uri' })
  imageUrl!: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'uuid' })
  developerId!: string | null;
  @ApiProperty({ type: String, nullable: true })
  externalSource!: string | null;
  @ApiProperty({ type: String, nullable: true })
  externalId!: string | null;
  @ApiProperty({ type: String, nullable: true, format: 'uri' })
  attributionUrl!: string | null;
}

export class PostResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;
  @ApiProperty()
  title!: string;
  @ApiProperty()
  content!: string;
  @ApiProperty({ enum: PostCategory })
  category!: PostCategory;
  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'Gênero efetivo: derivado do jogo ou informado na ideia sem jogo.',
  })
  genre!: string | null;
  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;
  @ApiProperty({ type: String, nullable: true, format: 'uuid' })
  gameId!: string | null;
  @ApiProperty({ type: PostAuthorDto })
  author!: PostAuthorDto;
  @ApiProperty({ type: PostGameDto, nullable: true })
  game!: PostGameDto | null;
  @ApiProperty({ minimum: 0 })
  likes!: number;
  @ApiProperty({ minimum: 0 })
  commentsCount!: number;
}

class FeedPaginationDto {
  @ApiProperty({ minimum: 1 })
  page!: number;
  @ApiProperty({ minimum: 1, maximum: 50 })
  pageSize!: number;
  @ApiProperty({ minimum: 0 })
  totalItems!: number;
  @ApiProperty({ minimum: 0 })
  totalPages!: number;
}

export class PostPageDto {
  @ApiProperty({ type: [PostResponseDto] })
  items!: PostResponseDto[];
  @ApiProperty({ type: FeedPaginationDto })
  pagination!: FeedPaginationDto;
}
