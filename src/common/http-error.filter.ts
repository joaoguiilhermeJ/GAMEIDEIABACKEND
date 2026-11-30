import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { STATUS_CODES } from 'node:http';

@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpErrorFilter.name);

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const { httpAdapter } = this.adapterHost;
    const statusCode =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    if (statusCode >= 500) {
      this.logger.error(`Falha HTTP ${statusCode}`);
    }

    // Only validation details explicitly issued by the global pipe are public.
    const details =
      exception instanceof InputValidationException
        ? exception.details
        : undefined;

    httpAdapter.reply(
      context.getResponse(),
      {
        statusCode,
        message: STATUS_CODES[statusCode] ?? 'HTTP Error',
        ...(details && { details }),
      },
      statusCode,
    );
  }
}

export class InputValidationException extends HttpException {
  constructor(readonly details: Record<string, string[]>) {
    super('Bad Request', HttpStatus.BAD_REQUEST);
  }
}
