import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { RedisService } from '../redis/redis.service';
import { answerFromKnowledge, StubConversationState } from './stub-knowledge';

export interface DifyChatRequest {
  query: string;
  user: string;
  conversationId?: string;
}

export interface DifyChatResult {
  answer: string;
  conversationId: string;
  mode: 'stub' | 'live';
}

@Injectable()
export class DifyService {
  private readonly logger = new Logger(DifyService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly redis: RedisService,
  ) {}

  async chat(request: DifyChatRequest): Promise<DifyChatResult> {
    if (this.config.difyMode === 'stub') {
      return this.chatStub(request);
    }
    return this.chatLive(request);
  }

  private async chatStub(request: DifyChatRequest): Promise<DifyChatResult> {
    const conversationId = request.conversationId || randomUUID();
    const stateKey = `stub:dify:conv:${conversationId}`;
    const previousRaw = await this.redis.client.get(stateKey);
    const previous = previousRaw ? (JSON.parse(previousRaw) as StubConversationState) : null;
    const { answer, topic } = answerFromKnowledge(request.query, previous);
    const nextState: StubConversationState = {
      conversationId,
      lastTopic: topic,
      turns: (previous?.turns ?? 0) + 1,
    };
    await this.redis.client.set(stateKey, JSON.stringify(nextState), 'EX', 7 * 24 * 3600);
    this.logger.log(`Stub Dify answered user=${request.user} conversation=${conversationId}`);
    return { answer, conversationId, mode: 'stub' };
  }

  private async chatLive(request: DifyChatRequest): Promise<DifyChatResult> {
    const response = await fetch(`${this.config.difyApiBaseUrl}/chat-messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.config.difyApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        inputs: {},
        query: request.query,
        response_mode: 'blocking',
        user: request.user,
        conversation_id: request.conversationId || undefined,
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Dify chat failed: HTTP ${response.status} ${body}`);
    }

    const payload = (await response.json()) as {
      answer?: string;
      conversation_id?: string;
    };
    if (!payload.answer || !payload.conversation_id) {
      throw new Error('Dify chat response missing answer or conversation_id.');
    }
    return {
      answer: payload.answer,
      conversationId: payload.conversation_id,
      mode: 'live',
    };
  }
}
