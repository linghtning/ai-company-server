import { Controller, Get, Header, HttpCode, Inject, Logger, Post, Query, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { APP_CONFIG, AppConfig } from '../config/app-config';
import { RelayService } from '../relay/relay.service';
import { decryptWechatMessage } from './wechat-crypto';
import { extractEncryptField, isCheckPath, parseWechatPayload } from './wechat-message';
import {
  signWechatEncryptedMessage,
  signWechatRequest,
  signaturesMatch,
} from './wechat-signature';

@Controller('wechat')
export class WechatController {
  private readonly logger = new Logger(WechatController.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly relay: RelayService,
  ) {}

  @Get()
  @Header('Content-Type', 'text/plain; charset=utf-8')
  verify(
    @Query('signature') signature: string,
    @Query('timestamp') timestamp: string,
    @Query('nonce') nonce: string,
    @Query('echostr') echostr: string,
    @Res() res: Response,
  ): void {
    const expected = signWechatRequest(this.config.wechatToken, timestamp ?? '', nonce ?? '');
    if (!signaturesMatch(expected, signature) || !echostr) {
      res.status(403).send('invalid signature');
      return;
    }
    res.status(200).send(echostr);
  }

  @Post()
  @HttpCode(200)
  async receive(
    @Query('signature') signature: string,
    @Query('timestamp') timestamp: string,
    @Query('nonce') nonce: string,
    @Query('msg_signature') msgSignature: string,
    @Query('encrypt_type') encryptType: string,
    @Req() req: Request,
    @Res() res: Response,
  ): Promise<void> {
    const rawBody = typeof req.body === 'string' ? req.body : '';

    try {
      const plaintext = this.readPlaintext({
        rawBody,
        signature,
        timestamp,
        nonce,
        msgSignature,
        encryptType,
      });
      const parsed = parseWechatPayload(plaintext);
      if (isCheckPath(parsed)) {
        res.status(200).send('success');
        return;
      }

      // Dedup is a Redis SET NX and finishes before the HTTP reply.
      // Dify and the WeChat customer-service send run after this response.
      await this.relay.acceptIncoming(parsed);
      res.status(200).type('text/plain').send('success');
    } catch (error: unknown) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Rejected WeChat POST: ${detail}`);
      if (detail.includes('signature') || detail.includes('decrypt')) {
        res.status(403).send('invalid signature');
        return;
      }
      res.status(200).type('text/plain').send('success');
    }
  }

  private readPlaintext(input: {
    rawBody: string;
    signature: string;
    timestamp: string;
    nonce: string;
    msgSignature: string;
    encryptType: string;
  }): string {
    const encrypt = extractEncryptField(input.rawBody);
    const encrypted = input.encryptType === 'aes' || Boolean(encrypt);

    if (encrypted) {
      if (!this.config.wechatEncodingAesKey || !encrypt) {
        throw new Error('decrypt failed: missing EncodingAESKey or Encrypt field');
      }
      const expected = signWechatEncryptedMessage(
        this.config.wechatToken,
        input.timestamp ?? '',
        input.nonce ?? '',
        encrypt,
      );
      if (!signaturesMatch(expected, input.msgSignature)) {
        throw new Error('invalid signature');
      }
      return decryptWechatMessage(
        this.config.wechatEncodingAesKey,
        encrypt,
        this.config.wechatAppId || undefined,
      );
    }

    const expected = signWechatRequest(
      this.config.wechatToken,
      input.timestamp ?? '',
      input.nonce ?? '',
    );
    if (!signaturesMatch(expected, input.signature)) {
      throw new Error('invalid signature');
    }
    return input.rawBody;
  }
}
