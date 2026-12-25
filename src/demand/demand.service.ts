import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { FollowUpStatus, IntentLevel, SessionStatus } from '@prisma/client';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { ChatStoreService } from '../chat/chat-store.service';
import { PrismaService } from '../prisma/prisma.service';
import { extractDemandFromChat } from './demand-extract';

@Injectable()
export class DemandService {
  private readonly logger = new Logger(DemandService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly prisma: PrismaService,
    private readonly chatStore: ChatStoreService,
  ) {}

  async extractSession(sessionId: string, triggerReason: 'silence' | 'handoff' | 'manual') {
    const session = await this.chatStore.getSessionWithMessages(sessionId);
    if (!session) {
      throw new NotFoundException('会话不存在');
    }
    if (session.demandTicket) {
      return session.demandTicket;
    }
    if (session.messages.length === 0) {
      return null;
    }

    const extracted = extractDemandFromChat(
      session.messages.map((message) => ({
        role: message.role,
        content: message.content,
      })),
    );

    const ticket = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.demandTicket.findUnique({ where: { sessionId } });
      if (existing) {
        return existing;
      }
      const created = await tx.demandTicket.create({
        data: {
          sessionId,
          openid: session.openid,
          intentLevel: extracted.intentLevel as IntentLevel,
          demandSummary: extracted.demandSummary,
          contactInfo: extracted.contactInfo,
          suggestedAction: extracted.suggestedAction,
          triggerReason,
        },
      });
      await tx.chatSession.update({
        where: { id: sessionId },
        data: { status: SessionStatus.EXTRACTED, extractedAt: new Date() },
      });
      return created;
    });

    await this.chatStore.clearOpenSession(session.openid);
    this.logger.log(`Extracted demand ticket ${ticket.id} for session ${sessionId} (${triggerReason})`);
    return ticket;
  }

  async extractLatestByOpenid(openid: string, triggerReason: 'silence' | 'handoff' | 'manual') {
    const session = await this.chatStore.getLatestSessionByOpenid(openid);
    if (!session) {
      throw new NotFoundException('会话不存在');
    }
    return this.extractSession(session.id, triggerReason);
  }

  async scanSilentSessions(): Promise<number> {
    const cutoff = new Date(Date.now() - this.config.sessionSilenceMs);
    const candidates = await this.chatStore.findSilentSessions(cutoff);
    let extracted = 0;
    for (const session of candidates) {
      const redisActive = await this.chatStore.getLastActiveMs(session.id);
      if (redisActive && redisActive > cutoff.getTime()) {
        continue;
      }
      const ticket = await this.extractSession(
        session.id,
        session.status === SessionStatus.HANDED_OFF ? 'handoff' : 'silence',
      );
      if (ticket) {
        extracted += 1;
      }
    }
    return extracted;
  }

  async listTickets() {
    return this.prisma.demandTicket.findMany({
      orderBy: [{ intentLevel: 'asc' }, { createdAt: 'desc' }],
      include: {
        session: {
          select: { id: true, lastActiveAt: true, status: true, handedOffAt: true },
        },
      },
    });
  }

  async getTicketDetail(id: string) {
    const ticket = await this.prisma.demandTicket.findUnique({
      where: { id },
      include: {
        session: {
          include: { messages: { orderBy: { createdAt: 'asc' } } },
        },
      },
    });
    if (!ticket) {
      throw new NotFoundException('需求单不存在');
    }
    return ticket;
  }

  async updateFollowUpStatus(id: string, followUpStatus: FollowUpStatus) {
    await this.getTicketDetail(id);
    return this.prisma.demandTicket.update({
      where: { id },
      data: { followUpStatus },
    });
  }
}
