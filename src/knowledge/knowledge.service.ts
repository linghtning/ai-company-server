import { Inject, Injectable, Logger } from '@nestjs/common';
import { mkdir, readdir, stat, writeFile } from 'fs/promises';
import { basename, join } from 'path';
import { APP_CONFIG, AppConfig } from '../config/app-config';

export interface StoredKnowledgeFile {
  filename: string;
  storedPath: string;
  sizeBytes: number;
  uploadedAt: string;
  storage: 'local' | 'dify';
}

@Injectable()
export class KnowledgeService {
  private readonly logger = new Logger(KnowledgeService.name);

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  private uploadDir(): string {
    return this.config.knowledgeUploadDir;
  }

  async saveUpload(file: { originalname: string; buffer: Buffer; mimetype?: string; size: number }): Promise<{
    ok: true;
    storage: 'local' | 'dify';
    file: StoredKnowledgeFile;
    note: string;
  }> {
    const safeName = basename(file.originalname).replace(/[^\w.\u4e00-\u9fff-]+/g, '_') || 'upload.bin';
    const stamped = `${Date.now()}-${safeName}`;
    await mkdir(this.uploadDir(), { recursive: true });
    const storedPath = join(this.uploadDir(), stamped);
    await writeFile(storedPath, file.buffer);

    const stored: StoredKnowledgeFile = {
      filename: safeName,
      storedPath,
      sizeBytes: file.size,
      uploadedAt: new Date().toISOString(),
      storage: 'local',
    };

    if (this.config.difyApiKey && this.config.difyDatasetId) {
      try {
        await this.uploadToDify(file, safeName);
        stored.storage = 'dify';
        return {
          ok: true,
          storage: 'dify',
          file: stored,
          note: '已保存到本地，并尝试同步到 Dify 知识库。',
        };
      } catch (error: unknown) {
        const detail = error instanceof Error ? error.message : String(error);
        this.logger.warn(`Dify knowledge upload failed, kept local copy: ${detail}`);
      }
    }

    return {
      ok: true,
      storage: 'local',
      file: stored,
      note: '当前没有可用的 Dify 知识库密钥，文件已保存到本地并视为上传成功。',
    };
  }

  async listFiles(): Promise<StoredKnowledgeFile[]> {
    await mkdir(this.uploadDir(), { recursive: true });
    const names = await readdir(this.uploadDir());
    const files: StoredKnowledgeFile[] = [];
    for (const name of names) {
      if (name.startsWith('.')) {
        continue;
      }
      const storedPath = join(this.uploadDir(), name);
      const info = await stat(storedPath);
      if (!info.isFile()) {
        continue;
      }
      files.push({
        filename: name.replace(/^\d+-/, ''),
        storedPath,
        sizeBytes: info.size,
        uploadedAt: info.mtime.toISOString(),
        storage: 'local',
      });
    }
    return files.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  }

  private async uploadToDify(
    file: { buffer: Buffer; mimetype?: string },
    filename: string,
  ): Promise<void> {
    const form = new FormData();
    form.append(
      'data',
      JSON.stringify({
        indexing_technique: 'high_quality',
        process_rule: { mode: 'automatic' },
      }),
    );
    form.append(
      'file',
      new Blob([Uint8Array.from(file.buffer)], { type: file.mimetype || 'application/octet-stream' }),
      filename,
    );

    const response = await fetch(
      `${this.config.difyApiBaseUrl}/datasets/${this.config.difyDatasetId}/document/create-by-file`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.config.difyApiKey}` },
        body: form,
      },
    );
    if (!response.ok) {
      const body = await response.text();
      throw new Error(`HTTP ${response.status} ${body}`);
    }
  }
}
