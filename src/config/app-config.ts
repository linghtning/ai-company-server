export const APP_CONFIG = 'APP_CONFIG';

export type IntegrationMode = 'stub' | 'live';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  wechatMode: IntegrationMode;
  difyMode: IntegrationMode;
  enableDevEndpoints: boolean;
  wechatAppId: string;
  wechatAppSecret: string;
  wechatToken: string;
  wechatEncodingAesKey: string;
  difyApiBaseUrl: string;
  difyApiKey: string;
  difyDatasetId: string;
  redisUrl: string;
  databaseUrl: string;
  sessionSilenceMs: number;
  sessionScanIntervalMs: number;
  knowledgeUploadDir: string;
}

function readMode(value: string | undefined, fallback: IntegrationMode): IntegrationMode {
  const normalized = (value ?? fallback).trim().toLowerCase();
  if (normalized === 'live' || normalized === 'stub') {
    return normalized;
  }
  throw new Error(`Invalid integration mode "${value}". Use stub or live.`);
}

function readBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined || value.trim() === '') {
    return fallback;
  }
  return ['1', 'true', 'yes', 'on'].includes(value.trim().toLowerCase());
}

function readPositiveInt(value: string | undefined, fallback: number): number {
  if (value === undefined || value.trim() === '') {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Invalid positive number "${value}".`);
  }
  return Math.floor(parsed);
}

export function loadAppConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const wechatMode = readMode(env.WECHAT_MODE, 'stub');
  const difyMode = readMode(env.DIFY_MODE, 'stub');
  const wechatToken = (env.WECHAT_TOKEN ?? '').trim();

  if (!wechatToken) {
    throw new Error('WECHAT_TOKEN is required for WeChat signature verification.');
  }

  if (wechatMode === 'live') {
    if (!(env.WECHAT_APP_ID ?? '').trim() || !(env.WECHAT_APP_SECRET ?? '').trim()) {
      throw new Error('WECHAT_MODE=live requires WECHAT_APP_ID and WECHAT_APP_SECRET.');
    }
  }

  if (difyMode === 'live' && !(env.DIFY_API_KEY ?? '').trim()) {
    throw new Error('DIFY_MODE=live requires DIFY_API_KEY.');
  }

  return {
    port: Number(env.PORT ?? 3000),
    nodeEnv: env.NODE_ENV ?? 'development',
    wechatMode,
    difyMode,
    enableDevEndpoints: readBoolean(env.ENABLE_DEV_ENDPOINTS, wechatMode === 'stub' || difyMode === 'stub'),
    wechatAppId: (env.WECHAT_APP_ID ?? '').trim(),
    wechatAppSecret: (env.WECHAT_APP_SECRET ?? '').trim(),
    wechatToken,
    wechatEncodingAesKey: (env.WECHAT_ENCODING_AES_KEY ?? '').trim(),
    difyApiBaseUrl: (env.DIFY_API_BASE_URL ?? 'https://api.dify.ai/v1').replace(/\/$/, ''),
    difyApiKey: (env.DIFY_API_KEY ?? '').trim(),
    difyDatasetId: (env.DIFY_DATASET_ID ?? '').trim(),
    redisUrl: env.REDIS_URL ?? 'redis://127.0.0.1:6379',
    databaseUrl: env.DATABASE_URL ?? 'postgresql://aicompany:aicompany@127.0.0.1:5433/aicompany',
    sessionSilenceMs: readPositiveInt(env.SESSION_SILENCE_MS, 5 * 60 * 1000),
    sessionScanIntervalMs: readPositiveInt(env.SESSION_SCAN_INTERVAL_MS, 5000),
    knowledgeUploadDir: (env.KNOWLEDGE_UPLOAD_DIR ?? 'uploads/knowledge').trim() || 'uploads/knowledge',
  };
}
