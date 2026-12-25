import { XMLParser } from 'fast-xml-parser';

export interface WechatIncomingMessage {
  toUserName: string;
  fromUserName: string;
  createTime: string;
  msgType: string;
  content: string;
  msgId: string;
  event: string;
  rawFormat: 'json' | 'xml';
}

const xmlParser = new XMLParser({
  ignoreAttributes: true,
  trimValues: true,
  parseTagValue: false,
});

function asString(value: unknown): string {
  if (value === undefined || value === null) {
    return '';
  }
  return String(value);
}

function fromRecord(record: Record<string, unknown>, rawFormat: 'json' | 'xml'): WechatIncomingMessage {
  return {
    toUserName: asString(record.ToUserName),
    fromUserName: asString(record.FromUserName),
    createTime: asString(record.CreateTime),
    msgType: asString(record.MsgType).toLowerCase(),
    content: asString(record.Content),
    msgId: asString(record.MsgId),
    event: asString(record.Event),
    rawFormat,
  };
}

export function parseWechatPayload(rawBody: string): WechatIncomingMessage | { checkPath: true } {
  const trimmed = rawBody.trim();
  if (!trimmed) {
    throw new Error('Empty WeChat payload.');
  }

  if (trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    if (parsed.action === 'CheckContainerPath') {
      return { checkPath: true };
    }
    if (typeof parsed.Encrypt === 'string' && !parsed.MsgType) {
      throw new Error('Encrypted payload must be decrypted before parsing.');
    }
    return fromRecord(parsed, 'json');
  }

  const parsedXml = xmlParser.parse(trimmed) as { xml?: Record<string, unknown> };
  const record = parsedXml.xml ?? {};
  if (record.action === 'CheckContainerPath') {
    return { checkPath: true };
  }
  if (typeof record.Encrypt === 'string' && !record.MsgType) {
    throw new Error('Encrypted payload must be decrypted before parsing.');
  }
  return fromRecord(record, 'xml');
}

export function extractEncryptField(rawBody: string): string | null {
  const trimmed = rawBody.trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.startsWith('{')) {
    const parsed = JSON.parse(trimmed) as { Encrypt?: string };
    return parsed.Encrypt ?? null;
  }
  const parsedXml = xmlParser.parse(trimmed) as { xml?: { Encrypt?: string } };
  return parsedXml.xml?.Encrypt ?? null;
}

export function dedupKeyForMessage(message: WechatIncomingMessage): string {
  if (message.msgId) {
    return `wechat:msgid:${message.msgId}`;
  }
  return `wechat:event:${message.fromUserName}:${message.createTime}:${message.event || message.msgType}`;
}

export function isCheckPath(
  payload: WechatIncomingMessage | { checkPath: true },
): payload is { checkPath: true } {
  return 'checkPath' in payload;
}
