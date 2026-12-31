import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class ReadinessService {
  private pending?: Promise<unknown>;

  constructor(
    @Inject(PrismaService)
    private readonly prisma: Pick<PrismaService, '$queryRaw'>,
  ) {}

  async check(): Promise<{ status: 'ok'; database: 'up' }> {
    // Share an in-flight probe so an unavailable database cannot accumulate
    // one queued query for each incoming health request.
    this.pending ??= Promise.resolve()
      .then(() => this.prisma.$queryRaw`SELECT 1`)
      .finally(() => {
        this.pending = undefined;
      });
    let timer: NodeJS.Timeout | undefined;
    try {
      await Promise.race([
        this.pending,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Probe timeout')), 4000);
        }),
      ]);
      return { status: 'ok', database: 'up' };
    } catch {
      throw new ServiceUnavailableException();
    } finally {
      clearTimeout(timer);
    }
  }
}
