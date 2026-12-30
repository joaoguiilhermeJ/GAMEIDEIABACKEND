import { PickType } from '@nestjs/swagger';
import { CatalogQueryDto } from '../games/catalog.dto';
export class FollowPageDto extends PickType(CatalogQueryDto, [
  'page',
  'pageSize',
] as const) {}
export class FollowInputDto {}
