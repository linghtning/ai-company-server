import { Injectable, Logger } from '@nestjs/common';
import { MessageRole } from '@prisma/client';
import { ChatStoreService } from '../chat/chat-store.service';
import { isHandoffRequest } from '../demand/demand-extract';
import { DemandService } from '../demand/demand.service';
import { DifyService } from '../dify/dify.service';
import { RedisService } from '../redis/redis.service';
import { WechatClientService } from '../wechat/wechat-client.service';
import { dedupKeyForMessage, WechatIncomingMessage } from '../wechat/wechat-message';

const CONVERSATION_TTL_SECONDS = 7 * 24 * 3600;
const DEDUP_TTL_SECONDS = 24 * 3600;

@Injectable()
export class RelayService {
  private readonly logger = new Logger(RelayService.name);

  constructor(
    private readonly redis: RedisService,
    private readonly dify: DifyService,
    private readonly wechat: WechatClientService,
    private readonly chatStore: ChatStoreService,
    private readonly demand: DemandService,
  ) {}

  conversationKey(openid: string): string {
    return `dify:conv:${openid}`;
  }

  async getConversationId(openid: string): Promise<string | null> {
    return this.redis.client.get(this.conversationKey(openid));
  }

  async acceptIncoming(message: WechatIncomingMessage): Promise<{ duplicate: boolean; accepted: boolean }> {
    const key = dedupKeyForMessage(message);
    const stored = await this.redis.client.set(key, '1', 'EX', DEDUP_TTL_SECONDS, 'NX');
    if (stored !== 'OK') {
      this.logger.log(`Duplicate WeChat message skipped: ${key}`);
      return { duplicate: true, accepted: false };
    }

    if (!this.shouldReply(message)) {
      this.logger.log(`Ignored WeChat payload type=${message.msgType} event=${message.event}`);
      return { duplicate: false, accepted: false };
    }

    void this.processAccepted(message).catch((error: unknown) => {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.error(`Async relay failed: ${detail}`);
    });
    return { duplicate: false, accepted: true };
  }

  private shouldReply(message: WechatIncomingMessage): boolean {
    if (message.msgType === 'text' && message.content.trim()) {
      return true;
    }
    return message.msgType === 'event' && message.event === 'user_enter_tempsession';
  }

  private queryFor(message: WechatIncomingMessage): string {
    if (message.msgType === 'event' && message.event === 'user_enter_tempsession') {
      return '用户进入了客服会话，请用一句话介绍青禾工坊并询问需要什么帮助。';
    }
    return message.content.trim();
  }

  private customerContent(message: WechatIncomingMessage): string {
    if (message.msgType === 'event' && message.event === 'user_enter_tempsession') {
      return '[进入客服会话]';
    }
    return message.content.trim();
  }

  private async processAccepted(message: WechatIncomingMessage): Promise<void> {
    const openid = message.fromUserName;
    const existingConversationId = await this.getConversationId(openid);
    const customerText = this.customerContent(message);
    const session = await this.chatStore.ensureOpenSession(openid, existingConversationId);
    await this.chatStore.appendMessage(session.id, MessageRole.CUSTOMER, customerText, message.msgId);

    try {
      const result = await this.dify.chat({
        query: this.queryFor(message),
        user: openid,
        conversationId: existingConversationId ?? undefined,
      });
      await this.redis.client.set(
        this.conversationKey(openid),
        result.conversationId,
        'EX',
        CONVERSATION_TTL_SECONDS,
      );
      await this.chatStore.setConversationId(session.id, result.conversationId);
      await this.chatStore.appendMessage(session.id, MessageRole.ASSISTANT, result.answer);
      await this.wechat.sendText(openid, result.answer);
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.error(`Failed to answer ${openid}: ${detail}`);
      const fallback = '刚才回复失败了，请稍后再发一次，或留下订单号等待人工处理。';
      await this.chatStore.appendMessage(session.id, MessageRole.ASSISTANT, fallback);
      await this.wechat.sendText(openid, fallback);
    }

    if (isHandoffRequest(customerText)) {
      await this.chatStore.markHandedOff(session.id);
      await this.demand.extractSession(session.id, 'handoff');
    }
  }
}
