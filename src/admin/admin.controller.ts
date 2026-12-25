import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { FollowUpStatus } from '@prisma/client';
import { readFile } from 'fs/promises';
import { join } from 'path';
import { DemandService } from '../demand/demand.service';
import { KnowledgeService } from '../knowledge/knowledge.service';

const FOLLOW_UP_STATUSES = new Set<string>(Object.values(FollowUpStatus));

@Controller()
export class AdminController {
  constructor(
    private readonly demand: DemandService,
    private readonly knowledge: KnowledgeService,
  ) {}

  @Get(['admin', 'admin/'])
  @Header('Content-Type', 'text/html; charset=utf-8')
  async boardPage(): Promise<string> {
    return readFile(join(process.cwd(), 'public/admin/index.html'), 'utf8');
  }

  @Get(['admin/knowledge', 'admin/knowledge/'])
  @Header('Content-Type', 'text/html; charset=utf-8')
  async knowledgePage(): Promise<string> {
    return readFile(join(process.cwd(), 'public/admin/knowledge.html'), 'utf8');
  }

  @Get('admin/api/tickets')
  async listTickets() {
    return { tickets: await this.demand.listTickets() };
  }

  @Get('admin/api/tickets/:id')
  async ticketDetail(@Param('id') id: string) {
    return this.demand.getTicketDetail(id);
  }

  @Patch('admin/api/tickets/:id')
  async updateTicket(@Param('id') id: string, @Body() body: { followUpStatus?: string }) {
    const status = (body.followUpStatus ?? '').trim();
    if (!FOLLOW_UP_STATUSES.has(status)) {
      return { ok: false, error: '无效的跟进状态' };
    }
    const ticket = await this.demand.updateFollowUpStatus(id, status as FollowUpStatus);
    return { ok: true, ticket };
  }

  @Get('admin/api/knowledge')
  async listKnowledge() {
    return { files: await this.knowledge.listFiles() };
  }

  @Post('admin/api/knowledge')
  @UseInterceptors(FileInterceptor('file'))
  async uploadKnowledge(@UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      return { ok: false, error: '请选择要上传的文件' };
    }
    return this.knowledge.saveUpload(file);
  }
}
