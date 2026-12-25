import { Controller, Delete, Get, Inject, NotFoundException, Param } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { RedisService } from '../redis/redis.service';
import { RelayService } from '../relay/relay.service';

@Controller('dev')
export class DevController {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly redis: RedisService,
    private readonly relay: RelayService,
  ) {}

  private assertEnabled(): void {
    if (!this.config.enableDevEndpoints) {
      throw new NotFoundException();
    }
  }

  @Get('status')
  async status() {
    this.assertEnabled();
    return {
      wechatMode: this.config.wechatMode,
      difyMode: this.config.difyMode,
      redis: await this.redis.ping(),
      note: 'stub 模式只证明本地中转链路，不代表已经接通真实微信或 Dify。',
    };
  }

  @Get('outbox')
  async outbox() {
    this.assertEnabled();
    const rows = await this.redis.client.lrange('stub:wechat:outbox', 0, 49);
    return {
      count: rows.length,
      messages: rows.map((row) => JSON.parse(row) as unknown),
    };
  }

  @Delete('outbox')
  async clearOutbox() {
    this.assertEnabled();
    await this.redis.client.del('stub:wechat:outbox');
    return { cleared: true };
  }

  @Get('conversations/:openid')
  async conversation(@Param('openid') openid: string) {
    this.assertEnabled();
    const conversationId = await this.relay.getConversationId(openid);
    return { openid, conversationId };
  }
}
