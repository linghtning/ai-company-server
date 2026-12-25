import { extractContactInfo, extractDemandFromChat, isHandoffRequest } from '../src/demand/demand-extract';
import { loadAppConfig } from '../src/config/app-config';

describe('demand extraction stub', () => {
  it('detects handoff keywords', () => {
    expect(isHandoffRequest('请转人工')).toBe(true);
    expect(isHandoffRequest('A5 笔记本多少钱')).toBe(false);
  });

  it('extracts phone and order number', () => {
    expect(extractContactInfo('我的手机 13800138000，订单号 QH-2026')).toContain('13800138000');
    expect(extractContactInfo('我的手机 13800138000，订单号 QH-2026')).toContain('QH-2026');
  });

  it('marks purchase intent as high and summarises demand', () => {
    const result = extractDemandFromChat([
      { role: 'CUSTOMER', content: '想定制 50 本日课笔记本，电话 13900001111' },
      { role: 'ASSISTANT', content: '企业定制目前只做日课笔记本封面烫印，50 本起订。' },
    ]);
    expect(result.intentLevel).toBe('HIGH');
    expect(result.contactInfo).toContain('13900001111');
    expect(result.demandSummary).toContain('定制');
    expect(result.suggestedAction).toContain('回访');
  });

  it('marks price questions as medium intent', () => {
    const result = extractDemandFromChat([{ role: 'CUSTOMER', content: 'A5 笔记本多少钱' }]);
    expect(result.intentLevel).toBe('MEDIUM');
  });
});

describe('phase 2 config defaults', () => {
  it('defaults database to host port 5433 and silence to 5 minutes', () => {
    const config = loadAppConfig({ WECHAT_TOKEN: 'local-dev-token' });
    expect(config.databaseUrl).toContain(':5433/');
    expect(config.sessionSilenceMs).toBe(300000);
  });

  it('allows tests to shorten silence timeout', () => {
    const config = loadAppConfig({
      WECHAT_TOKEN: 'local-dev-token',
      SESSION_SILENCE_MS: '1500',
    });
    expect(config.sessionSilenceMs).toBe(1500);
  });
});
