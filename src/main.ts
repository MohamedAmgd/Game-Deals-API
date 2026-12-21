import { ConsoleLogger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    logger: new ConsoleLogger({ json: true }),
  });
  app.enableCors({
    exposedHeaders: ['X-Deals-Unavailable', 'X-Deals-Stale', 'Link'],
  });
  await app.listen(process.env.PORT ?? 3000);
}

void bootstrap();
