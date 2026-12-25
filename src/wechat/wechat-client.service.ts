import { Inject, Injectable, Logger } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { RedisService } from '../redis/redis.service';

export interface OutboundTextMessage {
  touser: string;
  content: string;
  mode: 'stub' | 'live';
  sentAt: string;
  wechatResponse?: unknown;
}

@Injectable()
export class WechatClientService {
  private readonly logger = new Logger(WechatClientService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly redis: RedisService,
  ) {}

  async sendText(openid: string, content: string): Promise<OutboundTextMessage> {
    const message: OutboundTextMessage = {
      touser: openid,
      content,
      mode: this.config.wechatMode,
      sentAt: new Date().toISOString(),
    };

    if (this.config.wechatMode === 'stub') {
      await this.redis.client.lpush('stub:wechat:outbox', JSON.stringify(message));
      await this.redis.client.ltrim('stub:wechat:outbox', 0, 199);
      this.logger.log(`Stub WeChat text queued for ${openid}`);
      return message;
    }

    const accessToken = await this.getAccessToken();
    const response = await fetch(
      `https://api.weixin.qq.com/cgi-bin/message/custom/send?access_token=${encodeURIComponent(accessToken)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          touser: openid,
          msgtype: 'text',
          text: { content },
        }),
      },
    );
    const payload = (await response.json()) as { errcode?: number; errmsg?: string };
    message.wechatResponse = payload;
    if (!response.ok || (payload.errcode && payload.errcode !== 0)) {
      throw new Error(`WeChat custom send failed: ${JSON.stringify(payload)}`);
    }
    return message;
  }

  private async getAccessToken(): Promise<string> {
    const cached = await this.redis.client.get('wechat:access_token');
    if (cached) {
      return cached;
    }

    const url = new URL('https://api.weixin.qq.com/cgi-bin/token');
    url.searchParams.set('grant_type', 'client_credential');
    url.searchParams.set('appid', this.config.wechatAppId);
    url.searchParams.set('secret', this.config.wechatAppSecret);
    const response = await fetch(url);
    const payload = (await response.json()) as {
      access_token?: string;
      expires_in?: number;
      errcode?: number;
      errmsg?: string;
    };
    if (!payload.access_token) {
      throw new Error(`Failed to fetch WeChat access_token: ${JSON.stringify(payload)}`);
    }
    const ttl = Math.max((payload.expires_in ?? 7200) - 200, 60);
    await this.redis.client.set('wechat:access_token', payload.access_token, 'EX', ttl);
    return payload.access_token;
  }
}
