import './load-env';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { json, text } from 'express';
import { AppModule } from './app.module';
import { loadAppConfig } from './config/app-config';

async function bootstrap(): Promise<void> {
  const appConfig = loadAppConfig();
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  app.use('/wechat', text({ type: '*/*', limit: '1mb' }));
  app.use(json());

  await app.listen(appConfig.port);
  const logger = new Logger('Bootstrap');
  logger.log(
    `Listening on ${appConfig.port}; WeChat=${appConfig.wechatMode}; Dify=${appConfig.difyMode}`,
  );
}

void bootstrap();
