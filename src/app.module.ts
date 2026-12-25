import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AdminController } from './admin/admin.controller';
import { ChatStoreService } from './chat/chat-store.service';
import { APP_CONFIG, loadAppConfig } from './config/app-config';
import { DemandService } from './demand/demand.service';
import { SilenceScannerService } from './demand/silence-scanner.service';
import { DevController } from './dev/dev.controller';
import { DifyService } from './dify/dify.service';
import { HealthController } from './health.controller';
import { KnowledgeService } from './knowledge/knowledge.service';
import { PrismaService } from './prisma/prisma.service';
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
  controllers: [HealthController, WechatController, DevController, AdminController],
  providers: [
    {
      provide: APP_CONFIG,
      useFactory: () => loadAppConfig(),
    },
    PrismaService,
    RedisService,
    DifyService,
    WechatClientService,
    ChatStoreService,
    DemandService,
    SilenceScannerService,
    KnowledgeService,
    RelayService,
  ],
})
export class AppModule {}
