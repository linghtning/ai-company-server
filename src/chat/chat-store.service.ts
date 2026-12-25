import { Injectable } from '@nestjs/common';
import { ChatSession, MessageRole, SessionStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RedisService } from '../redis/redis.service';

const LAST_ACTIVE_TTL_SECONDS = 7 * 24 * 3600;

@Injectable()
export class ChatStoreService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  lastActiveKey(sessionId: string): string {
    return `session:last_active:${sessionId}`;
  }

  openSessionKey(openid: string): string {
    return `session:open:${openid}`;
  }

  async ensureOpenSession(openid: string, difyConversationId?: string | null): Promise<ChatSession> {
    const existing = await this.prisma.chatSession.findFirst({
      where: { openid, status: { in: [SessionStatus.ACTIVE, SessionStatus.HANDED_OFF] } },
      orderBy: { createdAt: 'desc' },
    });
    if (existing) {
      if (difyConversationId && existing.difyConversationId !== difyConversationId) {
        return this.prisma.chatSession.update({
          where: { id: existing.id },
          data: { difyConversationId },
        });
      }
      return existing;
    }

    const created = await this.prisma.chatSession.create({
      data: {
        openid,
        difyConversationId: difyConversationId ?? null,
        lastActiveAt: new Date(),
      },
    });
    await this.redis.client.set(this.openSessionKey(openid), created.id, 'EX', LAST_ACTIVE_TTL_SECONDS);
    await this.touchActive(created.id);
    return created;
  }

  async appendMessage(
    sessionId: string,
    role: MessageRole,
    content: string,
    wechatMsgId?: string,
  ): Promise<void> {
    await this.prisma.chatMessage.create({
      data: {
        sessionId,
        role,
        content,
        wechatMsgId: wechatMsgId || null,
      },
    });
    await this.touchActive(sessionId);
  }

  async touchActive(sessionId: string): Promise<void> {
    const now = new Date();
    await this.prisma.chatSession.update({
      where: { id: sessionId },
      data: { lastActiveAt: now },
    });
    await this.redis.client.set(
      this.lastActiveKey(sessionId),
      String(now.getTime()),
      'EX',
      LAST_ACTIVE_TTL_SECONDS,
    );
  }

  async markHandedOff(sessionId: string): Promise<void> {
    await this.prisma.chatSession.update({
      where: { id: sessionId },
      data: { status: SessionStatus.HANDED_OFF, handedOffAt: new Date() },
    });
  }

  async setConversationId(sessionId: string, conversationId: string): Promise<void> {
    await this.prisma.chatSession.update({
      where: { id: sessionId },
      data: { difyConversationId: conversationId },
    });
  }

  async getLastActiveMs(sessionId: string): Promise<number | null> {
    const raw = await this.redis.client.get(this.lastActiveKey(sessionId));
    if (!raw) {
      return null;
    }
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  }

  async findSilentSessions(cutoff: Date): Promise<ChatSession[]> {
    return this.prisma.chatSession.findMany({
      where: {
        status: { in: [SessionStatus.ACTIVE, SessionStatus.HANDED_OFF] },
        lastActiveAt: { lte: cutoff },
        demandTicket: null,
      },
      orderBy: { lastActiveAt: 'asc' },
    });
  }

  async getSessionWithMessages(sessionId: string) {
    return this.prisma.chatSession.findUnique({
      where: { id: sessionId },
      include: { messages: { orderBy: { createdAt: 'asc' } }, demandTicket: true },
    });
  }

  async getLatestSessionByOpenid(openid: string) {
    return this.prisma.chatSession.findFirst({
      where: { openid },
      orderBy: { createdAt: 'desc' },
      include: { messages: { orderBy: { createdAt: 'asc' } }, demandTicket: true },
    });
  }

  async clearOpenSession(openid: string): Promise<void> {
    await this.redis.client.del(this.openSessionKey(openid));
  }
}
