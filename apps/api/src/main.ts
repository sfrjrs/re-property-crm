import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { resolveCorsOrigins } from './http/cors-origins.js';
import { trustProxyEnabled } from './http/client-ip.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  if (trustProxyEnabled()) {
    app.set('trust proxy', 1);
  }
  app.setGlobalPrefix('api');
  app.enableCors({
    origin: resolveCorsOrigins(),
    credentials: true,
  });
  await app.listen(process.env.PORT ?? 3000);
}

await bootstrap();
