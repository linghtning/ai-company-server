import { createDecipheriv, createCipheriv, randomBytes } from 'crypto';

function pkcs7Decode(buffer: Buffer): Buffer {
  const pad = buffer[buffer.length - 1];
  if (pad < 1 || pad > 32) {
    return buffer;
  }
  return buffer.subarray(0, buffer.length - pad);
}

function pkcs7Encode(buffer: Buffer): Buffer {
  const blockSize = 32;
  const pad = blockSize - (buffer.length % blockSize);
  return Buffer.concat([buffer, Buffer.alloc(pad, pad)]);
}

export function decodeAesKey(encodingAesKey: string): Buffer {
  const key = Buffer.from(`${encodingAesKey}=`, 'base64');
  if (key.length !== 32) {
    throw new Error('WECHAT_ENCODING_AES_KEY must decode to 32 bytes.');
  }
  return key;
}

export function decryptWechatMessage(
  encodingAesKey: string,
  encrypt: string,
  expectedAppId?: string,
): string {
  const aesKey = decodeAesKey(encodingAesKey);
  const decipher = createDecipheriv('aes-256-cbc', aesKey, aesKey.subarray(0, 16));
  decipher.setAutoPadding(false);
  const decrypted = pkcs7Decode(
    Buffer.concat([decipher.update(Buffer.from(encrypt, 'base64')), decipher.final()]),
  );
  const msgLength = decrypted.readUInt32BE(16);
  const message = decrypted.subarray(20, 20 + msgLength).toString('utf8');
  const appId = decrypted.subarray(20 + msgLength).toString('utf8');
  if (expectedAppId && appId !== expectedAppId) {
    throw new Error('Decrypted WeChat AppID does not match WECHAT_APP_ID.');
  }
  return message;
}

export function encryptWechatMessage(encodingAesKey: string, message: string, appId: string): string {
  const aesKey = decodeAesKey(encodingAesKey);
  const random = randomBytes(16);
  const msg = Buffer.from(message, 'utf8');
  const msgLength = Buffer.alloc(4);
  msgLength.writeUInt32BE(msg.length, 0);
  const full = pkcs7Encode(Buffer.concat([random, msgLength, msg, Buffer.from(appId, 'utf8')]));
  const cipher = createCipheriv('aes-256-cbc', aesKey, aesKey.subarray(0, 16));
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(full), cipher.final()]).toString('base64');
}
