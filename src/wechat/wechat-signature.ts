import { createHash, timingSafeEqual } from 'crypto';

export function sha1Hex(parts: string[]): string {
  const raw = [...parts].sort().join('');
  return createHash('sha1').update(raw).digest('hex');
}

export function signWechatRequest(token: string, timestamp: string, nonce: string): string {
  return sha1Hex([token, timestamp, nonce]);
}

export function signWechatEncryptedMessage(
  token: string,
  timestamp: string,
  nonce: string,
  encrypt: string,
): string {
  return sha1Hex([token, timestamp, nonce, encrypt]);
}

export function signaturesMatch(expected: string, actual: string | undefined): boolean {
  if (!actual) {
    return false;
  }
  const left = Buffer.from(expected);
  const right = Buffer.from(actual);
  if (left.length !== right.length) {
    return false;
  }
  return timingSafeEqual(left, right);
}
