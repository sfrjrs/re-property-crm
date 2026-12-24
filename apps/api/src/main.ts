import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { resolveCorsOrigins } from './http/cors-origins.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix('api');
  app.enableCors({
    origin: resolveCorsOrigins(),
    credentials: true,
  });
  await app.listen(process.env.PORT ?? 3000);
}

await bootstrap();
