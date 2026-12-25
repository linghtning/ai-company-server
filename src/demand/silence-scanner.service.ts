import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { DemandService } from './demand.service';

@Injectable()
export class SilenceScannerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SilenceScannerService.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly demand: DemandService,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(() => {
      void this.tick();
    }, this.config.sessionScanIntervalMs);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async tick(): Promise<void> {
    if (this.running) {
      return;
    }
    this.running = true;
    try {
      const extracted = await this.demand.scanSilentSessions();
      if (extracted > 0) {
        this.logger.log(`Silence scanner extracted ${extracted} demand ticket(s)`);
      }
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.error(`Silence scanner failed: ${detail}`);
    } finally {
      this.running = false;
    }
  }
}
