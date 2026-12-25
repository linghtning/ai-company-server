import { signWechatRequest, signaturesMatch } from '../src/wechat/wechat-signature';
import { parseWechatPayload, dedupKeyForMessage, isCheckPath } from '../src/wechat/wechat-message';
import { decryptWechatMessage, encryptWechatMessage } from '../src/wechat/wechat-crypto';
import { answerFromKnowledge } from '../src/dify/stub-knowledge';

describe('WeChat signature', () => {
  it('matches the official token/timestamp/nonce example', () => {
    expect(signWechatRequest('AAAAA', '1714036504', '1514711492')).toBe(
      'f464b24fc39322e44b38aa78f5edd27bd1441696',
    );
  });

  it('rejects a different signature', () => {
    expect(signaturesMatch('abc', 'abd')).toBe(false);
  });
});

describe('WeChat payload parser', () => {
  it('parses JSON text messages', () => {
    const parsed = parseWechatPayload(
      JSON.stringify({
        ToUserName: 'gh_demo',
        FromUserName: 'openid_1',
        CreateTime: 1714037059,
        MsgType: 'text',
        Content: 'hello',
        MsgId: 10001,
      }),
    );
    expect(isCheckPath(parsed)).toBe(false);
    if (!isCheckPath(parsed)) {
      expect(parsed.fromUserName).toBe('openid_1');
      expect(parsed.msgId).toBe('10001');
      expect(dedupKeyForMessage(parsed)).toBe('wechat:msgid:10001');
    }
  });

  it('parses XML text messages', () => {
    const parsed = parseWechatPayload(`<xml>
      <ToUserName><![CDATA[gh_demo]]></ToUserName>
      <FromUserName><![CDATA[openid_2]]></FromUserName>
      <CreateTime>1714037059</CreateTime>
      <MsgType><![CDATA[text]]></MsgType>
      <Content><![CDATA[退货]]></Content>
      <MsgId>10002</MsgId>
    </xml>`);
    expect(isCheckPath(parsed)).toBe(false);
    if (!isCheckPath(parsed)) {
      expect(parsed.content).toBe('退货');
      expect(parsed.rawFormat).toBe('xml');
    }
  });
});

describe('WeChat AES helpers', () => {
  it('round-trips encrypted payloads', () => {
    const encodingAesKey = 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG';
    const appId = 'wx1234567890abcdef';
    const plain = JSON.stringify({ MsgType: 'text', Content: 'hi' });
    const encrypt = encryptWechatMessage(encodingAesKey, plain, appId);
    expect(decryptWechatMessage(encodingAesKey, encrypt, appId)).toBe(plain);
  });
});

describe('stub knowledge', () => {
  it('answers price questions from the fictional catalog', () => {
    const result = answerFromKnowledge('A5 笔记本多少钱', null);
    expect(result.answer).toContain('36 元');
  });
});
