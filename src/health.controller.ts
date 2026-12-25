import { Controller, Get } from '@nestjs/common';
import { PrismaService } from './prisma/prisma.service';
import { RedisService } from './redis/redis.service';

@Controller('health')
export class HealthController {
  constructor(
    private readonly redis: RedisService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  async check() {
    const redis = await this.redis.ping();
    await this.prisma.ping();
    return { ok: true, redis, postgres: 'ok' };
  }
}
