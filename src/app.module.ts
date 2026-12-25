import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_CONFIG, loadAppConfig } from './config/app-config';
import { DevController } from './dev/dev.controller';
import { DifyService } from './dify/dify.service';
import { HealthController } from './health.controller';
import { RedisService } from './redis/redis.service';
import { RelayService } from './relay/relay.service';
import { WechatClientService } from './wechat/wechat-client.service';
import { WechatController } from './wechat/wechat.controller';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
  ],
  controllers: [HealthController, WechatController, DevController],
  providers: [
    {
      provide: APP_CONFIG,
      useFactory: () => loadAppConfig(),
    },
    RedisService,
    DifyService,
    WechatClientService,
    RelayService,
  ],
})
export class AppModule {}
