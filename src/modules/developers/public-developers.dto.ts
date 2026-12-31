import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { IsIn, IsOptional } from 'class-validator';
import { CatalogQueryDto } from '../games/catalog.dto';

export class PublicDevelopersQueryDto extends PickType(CatalogQueryDto, [
  'q',
  'page',
  'pageSize',
] as const) {
  @ApiPropertyOptional({ enum: ['recent', 'popular'], default: 'popular' })
  @IsOptional()
  @IsIn(['recent', 'popular'])
  sort: 'recent' | 'popular' = 'popular';
}

export class PublicDeveloperDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: String, nullable: true }) avatarUrl!: string | null;
  @ApiProperty({ type: String, nullable: true }) studioLogoUrl!: string | null;
  @ApiProperty({ type: String, nullable: true }) bio!: string | null;
  @ApiProperty({ type: String, nullable: true }) websiteUrl!: string | null;
  @ApiProperty({ minimum: 0 }) followers!: number;
  @ApiProperty({ minimum: 0 }) games!: number;
  @ApiProperty({
    type: String,
    format: 'date-time',
    description: 'Data de criação da conta.',
  })
  createdAt!: Date;
}

class PublicDevelopersPaginationDto {
  @ApiProperty() page!: number;
  @ApiProperty() pageSize!: number;
  @ApiProperty() totalItems!: number;
  @ApiProperty() totalPages!: number;
}

export class PublicDevelopersPageDto {
  @ApiProperty({ type: [PublicDeveloperDto] }) items!: PublicDeveloperDto[];
  @ApiProperty({ type: PublicDevelopersPaginationDto })
  pagination!: PublicDevelopersPaginationDto;
}
