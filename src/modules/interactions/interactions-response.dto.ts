import { ApiProperty } from '@nestjs/swagger';

export class LikeStateDto {
  @ApiProperty({ minimum: 0 })
  likes!: number;
  @ApiProperty({
    description: 'Curtida da conta autenticada; false para visitantes.',
  })
  liked!: boolean;
}

class CommentAuthorDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;
  @ApiProperty()
  name!: string;
  @ApiProperty({ type: String, nullable: true, format: 'uri' })
  avatarUrl!: string | null;
}

export class CommentResponseDto extends LikeStateDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;
  @ApiProperty({ format: 'uuid' })
  postId!: string;
  @ApiProperty()
  content!: string;
  @ApiProperty({ type: String, format: 'date-time' })
  createdAt!: Date;
  @ApiProperty({ type: CommentAuthorDto })
  author!: CommentAuthorDto;
}

class CommentPaginationDto {
  @ApiProperty({ minimum: 1 })
  page!: number;
  @ApiProperty({ minimum: 1, maximum: 50 })
  pageSize!: number;
  @ApiProperty({ minimum: 0 })
  totalItems!: number;
  @ApiProperty({ minimum: 0 })
  totalPages!: number;
}

export class CommentPageDto {
  @ApiProperty({ type: [CommentResponseDto] })
  items!: CommentResponseDto[];
  @ApiProperty({ type: CommentPaginationDto })
  pagination!: CommentPaginationDto;
}
