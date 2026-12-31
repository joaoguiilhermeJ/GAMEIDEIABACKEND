import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpAdapterHost } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import {
  HttpErrorFilter,
  InputValidationException,
} from './common/http-error.filter';
import { Environment } from './config/environment';

export function configureApp(app: INestApplication): void {
  const config = app.get(ConfigService<Environment, true>);
  const development = config.get('NODE_ENV', { infer: true }) === 'development';

  // Trust only explicitly configured proxy networks, never arbitrary forwarded IPs.
  const server = app.getHttpAdapter().getInstance() as {
    set(name: string, value: false | string[]): void;
  };
  const proxies = config.get('TRUST_PROXY_CIDRS', { infer: true });
  server.set('trust proxy', proxies.length ? proxies : false);
  app.setGlobalPrefix('api/v1');
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: { upgradeInsecureRequests: development ? null : [] },
      },
    }),
  );
  app.enableCors({ origin: config.get('CORS_ORIGINS', { infer: true }) });
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      validationError: { target: false, value: false },
      exceptionFactory: (errors) =>
        new InputValidationException(
          Object.fromEntries(
            errors.map((error) => [
              error.property,
              Object.keys(error.constraints ?? { nestedValidation: true }),
            ]),
          ),
        ),
    }),
  );
  app.useGlobalFilters(new HttpErrorFilter(app.get(HttpAdapterHost)));

  if (development) {
    const options = new DocumentBuilder()
      .setTitle('Spaw Ideias API')
      .setVersion('1.0')
      .addBearerAuth()
      .build();
    SwaggerModule.setup('api/v1/docs', app, () =>
      SwaggerModule.createDocument(app, options),
    );
  }
}
