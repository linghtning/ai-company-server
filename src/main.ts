import './load-env';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { json, text } from 'express';
import { join } from 'path';
import { AppModule } from './app.module';
import { loadAppConfig } from './config/app-config';

async function bootstrap(): Promise<void> {
  const appConfig = loadAppConfig();
  if (!process.env.DATABASE_URL) {
    process.env.DATABASE_URL = appConfig.databaseUrl;
  }
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  app.use('/wechat', text({ type: '*/*', limit: '1mb' }));
  app.use(json());
  app.useStaticAssets(join(process.cwd(), 'public'));

  await app.listen(appConfig.port);
  const logger = new Logger('Bootstrap');
  logger.log(
    `Listening on ${appConfig.port}; WeChat=${appConfig.wechatMode}; Dify=${appConfig.difyMode}; silence=${appConfig.sessionSilenceMs}ms`,
  );
}

void bootstrap();
