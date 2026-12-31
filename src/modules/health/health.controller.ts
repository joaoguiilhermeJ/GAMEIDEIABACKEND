import { Controller, Get, Header } from '@nestjs/common';
import { ApiOkResponse, ApiResponse, ApiTags } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { ReadinessService } from './readiness.service';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(private readonly readiness: ReadinessService) {}

  @Get('ready')
  @SkipThrottle()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({
    description: 'Processo e conexão PostgreSQL disponíveis.',
    schema: {
      type: 'object',
      required: ['status', 'database'],
      properties: {
        status: { type: 'string', enum: ['ok'] },
        database: { type: 'string', enum: ['up'] },
      },
    },
  })
  @ApiResponse({
    status: 503,
    description: 'PostgreSQL indisponível ou timeout.',
  })
  getReadiness() {
    return this.readiness.check();
  }

  @Get()
  @ApiOkResponse({
    schema: {
      type: 'object',
      required: ['status'],
      properties: { status: { type: 'string', enum: ['ok'] } },
    },
  })
  getHealth(): { status: 'ok' } {
    return { status: 'ok' };
  }
}
